const crypto = require('crypto');
const AutoScalingGroup = require('../models/AutoScalingGroup');
const VirtualMachine = require('../models/VirtualMachine');
const Host = require('../models/Host');
const Tenant = require('../models/Tenant');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');
const { createVM } = require('./vmService');
const { logEvent } = require('./eventService');

function generateGroupId() {
  return `ASG-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

async function computeGroupCpuUtilisation(group) {
  const groupVms = await VirtualMachine.find({
    autoScalingGroup: group._id,
    status: SYSTEM_CONFIG.VM.STATES.RUNNING,
    host: { $ne: null },
  });

  let hostIds = [...new Set(groupVms.map((v) => v.host.toString()))];
  let hosts;
  if (hostIds.length > 0) {
    hosts = await Host.find({ _id: { $in: hostIds }, status: 'Active' });
  } else {
    hosts = await Host.find({ status: 'Active' });
  }

  if (hosts.length === 0) return 0;
  const totalPct = hosts.reduce((sum, h) => sum + (h.allocatedVcpu / h.virtualCpuCapacity) * 100, 0);
  return Number((totalPct / hosts.length).toFixed(2));
}

async function createAutoScalingGroup({
  name,
  tenantId,
  template,
  cpuThresholdPct = 70,
  maxVmCount = 4,
  cooldownSeconds = SYSTEM_CONFIG.AUTO_SCALING.DEFAULT_COOLDOWN_SECONDS,
  enabled = true,
}) {
  if (!name || !String(name).trim()) {
    throw new ApiError(400, 'Auto-scaling group name is required.');
  }
  if (!template || !template.namePrefix || !template.vcpu || !template.ramGB || !template.osImage) {
    throw new ApiError(400, 'Template must include namePrefix, vcpu, ramGB, and osImage.');
  }

  let tenant = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(tenantId))) {
    tenant = await Tenant.findById(tenantId);
  } else {
    tenant = await Tenant.findOne({ tenantId: String(tenantId) });
  }
  if (!tenant) {
    throw new ApiError(404, `Tenant not found: ${tenantId}`);
  }

  const group = await AutoScalingGroup.create({
    groupId: generateGroupId(),
    name: String(name).trim(),
    tenant: tenant._id,
    template: {
      namePrefix: String(template.namePrefix).trim(),
      vcpu: Number(template.vcpu),
      ramGB: Number(template.ramGB),
      osImage: String(template.osImage).trim(),
    },
    cpuThresholdPct: Number(cpuThresholdPct),
    maxVmCount: Number(maxVmCount),
    cooldownSeconds: Number(cooldownSeconds),
    enabled: Boolean(enabled),
  });

  return AutoScalingGroup.findById(group._id).populate('tenant');
}

async function evaluateAutoScalingGroup(groupId, { actorEmail = 'autoscaler', simulatedCpuPct = null } = {}) {
  let group = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(groupId))) {
    group = await AutoScalingGroup.findById(groupId).populate('tenant');
  } else {
    group = await AutoScalingGroup.findOne({ groupId: String(groupId).toUpperCase() }).populate('tenant');
  }
  if (!group) {
    throw new ApiError(404, `Auto-scaling group not found: ${groupId}`);
  }

  const now = new Date();
  group.lastEvaluatedAt = now;

  if (!group.enabled) {
    await group.save();
    return { scaled: false, reason: 'Auto-scaling group is paused.', group };
  }

  const observedCpuPct =
    simulatedCpuPct !== null && simulatedCpuPct !== undefined
      ? Number(simulatedCpuPct)
      : await computeGroupCpuUtilisation(group);

  if (Number.isNaN(observedCpuPct) || observedCpuPct < 0 || observedCpuPct > 100) {
    throw new ApiError(400, 'CPU percentage must be between 0 and 100.');
  }

  const activeVmCount = await VirtualMachine.countDocuments({
    autoScalingGroup: group._id,
    status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] },
  });

  if (observedCpuPct <= group.cpuThresholdPct) {
    await group.save();
    return {
      scaled: false,
      observedCpuPct,
      thresholdPct: group.cpuThresholdPct,
      activeVmCount,
      maxVmCount: group.maxVmCount,
      reason: `CPU utilisation (${observedCpuPct}%) is at or below threshold (${group.cpuThresholdPct}%).`,
      group,
    };
  }

  if (activeVmCount >= group.maxVmCount) {
    await group.save();
    await logEvent({
      tenant: group.tenant._id,
      tenantName: group.tenant.name,
      eventType: 'AUTO_SCALE_SKIPPED',
      actorEmail,
      details: `Auto-scaling group "${group.name}" skipped scale-up: already at max VM count (${activeVmCount}/${group.maxVmCount}).`,
    });
    return {
      scaled: false,
      observedCpuPct,
      thresholdPct: group.cpuThresholdPct,
      activeVmCount,
      maxVmCount: group.maxVmCount,
      reason: `Maximum VM count (${group.maxVmCount}) reached.`,
      group,
    };
  }

  // Enforce cooldown window
  if (group.lastScaledAt) {
    const elapsedSeconds = (now.getTime() - new Date(group.lastScaledAt).getTime()) / 1000;
    if (elapsedSeconds < group.cooldownSeconds) {
      const remaining = Math.ceil(group.cooldownSeconds - elapsedSeconds);
      await group.save();
      await logEvent({
        tenant: group.tenant._id,
        tenantName: group.tenant.name,
        eventType: 'AUTO_SCALE_SKIPPED',
        actorEmail,
        details: `Auto-scaling group "${group.name}" in cooldown (${remaining}s remaining of ${group.cooldownSeconds}s). Observed CPU: ${observedCpuPct}%.`,
      });
      return {
        scaled: false,
        inCooldown: true,
        cooldownRemainingSeconds: remaining,
        observedCpuPct,
        thresholdPct: group.cpuThresholdPct,
        activeVmCount,
        maxVmCount: group.maxVmCount,
        reason: `Cooldown active: wait ${remaining}s before next scale-up.`,
        group,
      };
    }
  }

  // Scale up by creating a real VM from template
  const instanceNum = group.totalScaleEvents + 1;
  const newVmName = `${group.template.namePrefix}-${instanceNum}`;
  const vm = await createVM({
    name: newVmName,
    tenantId: group.tenant._id,
    vcpu: group.template.vcpu,
    ramGB: group.template.ramGB,
    osImage: group.template.osImage,
    autoScalingGroup: group._id,
    actorEmail,
  });

  group.lastScaledAt = now;
  group.totalScaleEvents += 1;
  await group.save();

  await logEvent({
    vm: vm._id,
    vmId: vm.vmId,
    vmName: vm.name,
    tenant: group.tenant._id,
    tenantName: group.tenant.name,
    eventType: 'AUTO_SCALE_UP',
    destinationHostId: vm.hostId,
    actorEmail,
    details: `Auto-scaling group "${group.name}" scaled up to ${activeVmCount + 1}/${group.maxVmCount} VMs (CPU ${observedCpuPct}% > ${group.cpuThresholdPct}%). Created ${vm.vmId} on ${vm.hostId}.`,
    metadata: { groupId: group.groupId, observedCpuPct, simulated: simulatedCpuPct !== null },
  });

  return {
    scaled: true,
    observedCpuPct,
    thresholdPct: group.cpuThresholdPct,
    activeVmCount: activeVmCount + 1,
    maxVmCount: group.maxVmCount,
    createdVm: vm,
    group,
  };
}

module.exports = {
  computeGroupCpuUtilisation,
  createAutoScalingGroup,
  evaluateAutoScalingGroup,
};
