const crypto = require('crypto');
const VirtualMachine = require('../models/VirtualMachine');
const Tenant = require('../models/Tenant');
const Host = require('../models/Host');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');
const { rankEligibleHosts, getPlacementPolicy } = require('./placementService');
const { allocateHostCapacity, releaseHostCapacity, getHostByIdentifier } = require('./hostService');
const { logEvent } = require('./eventService');
const { calculateVmBill } = require('./billingService');

function generateVmId() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `VM-${stamp}${rand}`;
}

function validateVmSpecs(vcpuRaw, ramRaw, osImageRaw) {
  const vcpu = Number(vcpuRaw);
  const ramGB = Number(ramRaw);

  if (!Number.isInteger(vcpu) || vcpu < SYSTEM_CONFIG.VM.MIN_VCPU) {
    throw new ApiError(400, `vCPU must be an integer >= ${SYSTEM_CONFIG.VM.MIN_VCPU}.`);
  }
  if (!Number.isInteger(ramGB) || ramGB < SYSTEM_CONFIG.VM.MIN_RAM_GB) {
    throw new ApiError(400, `RAM (GB) must be an integer >= ${SYSTEM_CONFIG.VM.MIN_RAM_GB}.`);
  }
  if (vcpu > SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY) {
    throw new ApiError(
      400,
      `No host has sufficient vCPU capacity (${vcpu} vCPU requested; max per host is ${SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY} vCPU).`
    );
  }
  if (ramGB > SYSTEM_CONFIG.HOST.RAM_GB) {
    throw new ApiError(
      400,
      `No host has ${ramGB} GB free RAM (max per host is ${SYSTEM_CONFIG.HOST.RAM_GB} GB, RAM overcommit is disabled).`
    );
  }

  const matchedImage = SYSTEM_CONFIG.VM.OS_IMAGES.find(
    (img) => img.name.toLowerCase() === String(osImageRaw || '').toLowerCase() || img.id === osImageRaw
  );
  if (!matchedImage) {
    const allowed = SYSTEM_CONFIG.VM.OS_IMAGES.map((i) => i.name).join(', ');
    throw new ApiError(400, `Unsupported OS image "${osImageRaw}". Supported images: ${allowed}.`);
  }

  return { vcpu, ramGB, osImage: matchedImage.name, osImageId: matchedImage.id };
}

async function getVmByIdentifier(idOrVmId) {
  let vm = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(idOrVmId))) {
    vm = await VirtualMachine.findById(idOrVmId).populate('tenant host');
  }
  if (!vm) {
    vm = await VirtualMachine.findOne({ vmId: String(idOrVmId).toUpperCase() }).populate('tenant host');
  }
  if (!vm) {
    throw new ApiError(404, `Virtual Machine not found: ${idOrVmId}`);
  }
  return vm;
}

function formatVm(vm) {
  const v = vm.toObject ? vm.toObject() : vm;
  const bill = calculateVmBill(v);
  return {
    _id: v._id,
    vmId: v.vmId,
    name: v.name,
    tenant: v.tenant,
    host: v.host ? (v.host._id ? { _id: v.host._id, hostId: v.host.hostId, name: v.host.name, status: v.host.status } : v.host) : null,
    hostId: v.hostId,
    hostName: v.hostName,
    vcpu: v.vcpu,
    ramGB: v.ramGB,
    osImage: v.osImage,
    osImageId: v.osImageId,
    status: v.status,
    placementPolicyUsed: v.placementPolicyUsed,
    runningPeriods: v.runningPeriods || [],
    autoScalingGroup: v.autoScalingGroup || null,
    terminatedAt: v.terminatedAt,
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    usage: {
      runningHours: bill.runningHours,
      cpuCost: bill.cpuCost,
      ramCost: bill.ramCost,
      totalCost: bill.totalCost,
    },
  };
}

async function createVM({
  name,
  tenantId,
  vcpu: vcpuRaw,
  ramGB: ramRaw,
  osImage: osImageRaw,
  placementPolicy = null,
  autoScalingGroup = null,
  actorEmail = 'system',
}) {
  if (!name || !String(name).trim()) {
    throw new ApiError(400, 'VM name is required.');
  }
  const cleanName = String(name).trim();
  const { vcpu, ramGB, osImage, osImageId } = validateVmSpecs(vcpuRaw, ramRaw, osImageRaw);

  let tenant = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(tenantId))) {
    tenant = await Tenant.findById(tenantId);
  } else {
    tenant = await Tenant.findOne({ tenantId: String(tenantId) });
  }
  if (!tenant) {
    throw new ApiError(404, `Tenant not found: ${tenantId}`);
  }

  const { policy, candidates, rejectionReason } = await rankEligibleHosts(vcpu, ramGB, placementPolicy);

  if (candidates.length === 0) {
    await logEvent({
      vmName: cleanName,
      tenant: tenant._id,
      tenantName: tenant.name,
      eventType: 'PLACEMENT_FAILED',
      actorEmail,
      details: `Failed to place VM "${cleanName}" (${vcpu} vCPU, ${ramGB} GB RAM) using ${policy}: ${rejectionReason}`,
      metadata: { vcpu, ramGB, osImage, policy },
    });
    throw new ApiError(409, rejectionReason);
  }

  // Try each ranked candidate atomically so concurrent provisioning never exceeds host limits
  let allocatedHost = null;
  for (const candidate of candidates) {
    const reserved = await allocateHostCapacity(candidate._id, vcpu, ramGB);
    if (reserved) {
      allocatedHost = reserved;
      break;
    }
  }

  if (!allocatedHost) {
    const reason = `Concurrent capacity contention prevented placement for ${vcpu} vCPU and ${ramGB} GB RAM. Please retry.`;
    await logEvent({
      vmName: cleanName,
      tenant: tenant._id,
      tenantName: tenant.name,
      eventType: 'PLACEMENT_FAILED',
      actorEmail,
      details: reason,
      metadata: { vcpu, ramGB, osImage, policy },
    });
    throw new ApiError(409, reason);
  }

  const now = new Date();
  let vm;
  try {
    vm = await VirtualMachine.create({
      vmId: generateVmId(),
      name: cleanName,
      tenant: tenant._id,
      host: allocatedHost._id,
      hostId: allocatedHost.hostId,
      hostName: allocatedHost.name,
      vcpu,
      ramGB,
      osImage,
      osImageId,
      status: SYSTEM_CONFIG.VM.STATES.RUNNING,
      placementPolicyUsed: policy,
      runningPeriods: [{ startedAt: now, endedAt: null }],
      autoScalingGroup,
    });
  } catch (err) {
    // Roll back host reservation on write failure
    await releaseHostCapacity(allocatedHost._id, vcpu, ramGB);
    throw err;
  }

  await logEvent({
    vm,
    tenant: tenant._id,
    tenantName: tenant.name,
    eventType: 'VM_CREATED',
    destinationHostId: allocatedHost.hostId,
    actorEmail,
    details: `Created VM "${vm.name}" (${vm.vmId}) with ${vcpu} vCPU, ${ramGB} GB RAM, ${osImage} on ${allocatedHost.hostId} using ${policy}.`,
    metadata: { vcpu, ramGB, osImage, policy },
  });

  const populated = await VirtualMachine.findById(vm._id).populate('tenant host');
  return formatVm(populated);
}

async function stopVM(vmOrId, actorEmail = 'system') {
  const vm = vmOrId && vmOrId.vmId ? vmOrId : await getVmByIdentifier(vmOrId);

  if (vm.status === SYSTEM_CONFIG.VM.STATES.TERMINATED) {
    throw new ApiError(400, `Cannot stop terminated VM "${vm.name}".`);
  }
  if (vm.status === SYSTEM_CONFIG.VM.STATES.STOPPED) {
    throw new ApiError(400, `VM "${vm.name}" is already stopped.`);
  }

  const now = new Date();
  // Atomic transition Running -> Stopped so concurrent stop requests never double-release resources
  const updated = await VirtualMachine.findOneAndUpdate(
    { _id: vm._id, status: SYSTEM_CONFIG.VM.STATES.RUNNING },
    { $set: { status: SYSTEM_CONFIG.VM.STATES.STOPPED } },
    { new: true }
  );
  if (!updated) {
    throw new ApiError(409, `VM "${vm.name}" is no longer running.`);
  }

  // Close open running period deterministically
  const periods = updated.runningPeriods || [];
  for (let i = periods.length - 1; i >= 0; i -= 1) {
    if (!periods[i].endedAt) {
      periods[i].endedAt = now;
      break;
    }
  }
  updated.runningPeriods = periods;
  await updated.save();

  if (updated.host) {
    await releaseHostCapacity(updated.host, updated.vcpu, updated.ramGB);
  }

  const tenantDoc = await Tenant.findById(updated.tenant);
  await logEvent({
    vm: updated,
    tenant: updated.tenant,
    tenantName: tenantDoc ? tenantDoc.name : null,
    eventType: 'VM_STOPPED',
    sourceHostId: updated.hostId,
    actorEmail,
    details: `Stopped VM "${updated.name}" (${updated.vmId}). Released ${updated.vcpu} vCPU and ${updated.ramGB} GB RAM from ${updated.hostId}. Billing paused.`,
  });

  const populated = await VirtualMachine.findById(updated._id).populate('tenant host');
  return formatVm(populated);
}

async function startVM(vmOrId, actorEmail = 'system') {
  const vm = vmOrId && vmOrId.vmId ? vmOrId : await getVmByIdentifier(vmOrId);

  if (vm.status === SYSTEM_CONFIG.VM.STATES.TERMINATED) {
    throw new ApiError(400, `Cannot start terminated VM "${vm.name}".`);
  }
  if (vm.status === SYSTEM_CONFIG.VM.STATES.RUNNING) {
    throw new ApiError(400, `VM "${vm.name}" is already running.`);
  }

  const tenantDoc = await Tenant.findById(vm.tenant);
  const policy = await getPlacementPolicy();
  const previousHostId = vm.host ? (vm.host._id || vm.host) : null;
  const previousHostLabel = vm.hostId;
  let targetHost = null;
  let rePlaced = false;

  // 1. Prefer previously assigned host
  if (previousHostId) {
    targetHost = await allocateHostCapacity(previousHostId, vm.vcpu, vm.ramGB);
  }

  // 2. Otherwise attempt automatic placement on another eligible active host
  if (!targetHost) {
    const excludeIds = previousHostId ? [previousHostId] : [];
    const { candidates, rejectionReason } = await rankEligibleHosts(vm.vcpu, vm.ramGB, policy, excludeIds);

    for (const candidate of candidates) {
      const reserved = await allocateHostCapacity(candidate._id, vm.vcpu, vm.ramGB);
      if (reserved) {
        targetHost = reserved;
        rePlaced = true;
        break;
      }
    }

    if (!targetHost) {
      await logEvent({
        vm,
        tenant: vm.tenant,
        tenantName: tenantDoc ? tenantDoc.name : null,
        eventType: 'START_FAILED',
        sourceHostId: previousHostLabel,
        actorEmail,
        details: `Failed to restart VM "${vm.name}" (${vm.vcpu} vCPU, ${vm.ramGB} GB RAM): ${rejectionReason}`,
      });
      throw new ApiError(409, `Cannot restart VM "${vm.name}": ${rejectionReason}`);
    }
  }

  const now = new Date();
  const updated = await VirtualMachine.findOneAndUpdate(
    { _id: vm._id, status: SYSTEM_CONFIG.VM.STATES.STOPPED },
    {
      $set: {
        status: SYSTEM_CONFIG.VM.STATES.RUNNING,
        host: targetHost._id,
        hostId: targetHost.hostId,
        hostName: targetHost.name,
        placementPolicyUsed: rePlaced ? policy : vm.placementPolicyUsed,
      },
      $push: {
        runningPeriods: { startedAt: now, endedAt: null },
      },
    },
    { new: true }
  );

  if (!updated) {
    // Roll back reservation if state changed concurrently
    await releaseHostCapacity(targetHost._id, vm.vcpu, vm.ramGB);
    throw new ApiError(409, `VM "${vm.name}" state changed concurrently. Please retry.`);
  }

  await logEvent({
    vm: updated,
    tenant: updated.tenant,
    tenantName: tenantDoc ? tenantDoc.name : null,
    eventType: 'VM_STARTED',
    sourceHostId: rePlaced ? previousHostLabel : targetHost.hostId,
    destinationHostId: targetHost.hostId,
    actorEmail,
    details: rePlaced
      ? `Restarted VM "${updated.name}" (${updated.vmId}) on alternate host ${targetHost.hostId} (previous host ${previousHostLabel} lacked capacity) using ${policy}. Billing resumed.`
      : `Restarted VM "${updated.name}" (${updated.vmId}) on previous host ${targetHost.hostId}. Billing resumed.`,
  });

  const populated = await VirtualMachine.findById(updated._id).populate('tenant host');
  return formatVm(populated);
}

async function terminateVM(vmOrId, actorEmail = 'system') {
  const vm = vmOrId && vmOrId.vmId ? vmOrId : await getVmByIdentifier(vmOrId);

  if (vm.status === SYSTEM_CONFIG.VM.STATES.TERMINATED) {
    throw new ApiError(400, `VM "${vm.name}" is already terminated.`);
  }

  const now = new Date();
  const previousStatus = vm.status;
  const previousHost = vm.host ? (vm.host._id || vm.host) : null;
  const previousHostLabel = vm.hostId;

  const updated = await VirtualMachine.findOneAndUpdate(
    { _id: vm._id, status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] } },
    { $set: { status: SYSTEM_CONFIG.VM.STATES.TERMINATED, terminatedAt: now } },
    { new: true }
  );

  if (!updated) {
    throw new ApiError(409, `VM "${vm.name}" was already terminated.`);
  }

  // Close open running period if it was running
  if (previousStatus === SYSTEM_CONFIG.VM.STATES.RUNNING) {
    const periods = updated.runningPeriods || [];
    for (let i = periods.length - 1; i >= 0; i -= 1) {
      if (!periods[i].endedAt) {
        periods[i].endedAt = now;
        break;
      }
    }
    updated.runningPeriods = periods;
    await updated.save();

    if (previousHost) {
      await releaseHostCapacity(previousHost, updated.vcpu, updated.ramGB);
    }
  }

  const tenantDoc = await Tenant.findById(updated.tenant);
  await logEvent({
    vm: updated,
    tenant: updated.tenant,
    tenantName: tenantDoc ? tenantDoc.name : null,
    eventType: 'VM_TERMINATED',
    sourceHostId: previousHostLabel,
    actorEmail,
    details:
      previousStatus === SYSTEM_CONFIG.VM.STATES.RUNNING
        ? `Terminated running VM "${updated.name}" (${updated.vmId}). Released ${updated.vcpu} vCPU and ${updated.ramGB} GB RAM from ${previousHostLabel}. Billing history retained.`
        : `Terminated stopped VM "${updated.name}" (${updated.vmId}). Billing history retained.`,
  });

  const populated = await VirtualMachine.findById(updated._id).populate('tenant host');
  return formatVm(populated);
}

async function migrateVM(vmOrId, destinationHostIdentifier, actorEmail = 'admin', metadata = {}) {
  const vm = vmOrId && vmOrId.vmId ? vmOrId : await getVmByIdentifier(vmOrId);
  const tenantDoc = await Tenant.findById(vm.tenant);

  if (vm.status !== SYSTEM_CONFIG.VM.STATES.RUNNING) {
    throw new ApiError(
      400,
      `Stopped or terminated VMs cannot be live-migrated. VM "${vm.name}" is currently ${vm.status}.`
    );
  }

  const destHost = await getHostByIdentifier(destinationHostIdentifier);
  const sourceHostIdObj = vm.host ? (vm.host._id || vm.host) : null;
  const sourceHostLabel = vm.hostId;

  if (sourceHostIdObj && destHost._id.toString() === sourceHostIdObj.toString()) {
    throw new ApiError(400, `VM "${vm.name}" is already running on ${destHost.hostId}.`);
  }

  if (destHost.status !== 'Active') {
    const reason = `Destination host ${destHost.hostId} is ${destHost.status} and cannot accept live migrations.`;
    await logEvent({
      vm,
      tenant: vm.tenant,
      tenantName: tenantDoc ? tenantDoc.name : null,
      eventType: 'MIGRATION_FAILED',
      sourceHostId: sourceHostLabel,
      destinationHostId: destHost.hostId,
      actorEmail,
      details: reason,
    });
    throw new ApiError(409, reason);
  }

  // Step 1: Atomically reserve destination capacity
  const reservedDest = await allocateHostCapacity(destHost._id, vm.vcpu, vm.ramGB);
  if (!reservedDest) {
    const availCpu = destHost.virtualCpuCapacity - destHost.allocatedVcpu;
    const availRam = destHost.totalRamGB - destHost.usedRamGB;
    let reason;
    if (availRam < vm.ramGB) {
      reason = `Destination host ${destHost.hostId} only has ${availRam} GB free RAM (${vm.ramGB} GB required).`;
    } else if (availCpu < vm.vcpu) {
      reason = `Destination host ${destHost.hostId} only has ${availCpu} vCPU free (${vm.vcpu} vCPU required).`;
    } else {
      reason = `Destination host ${destHost.hostId} does not have sufficient capacity.`;
    }

    await logEvent({
      vm,
      tenant: vm.tenant,
      tenantName: tenantDoc ? tenantDoc.name : null,
      eventType: 'MIGRATION_FAILED',
      sourceHostId: sourceHostLabel,
      destinationHostId: destHost.hostId,
      actorEmail,
      details: `Live migration of VM "${vm.name}" failed: ${reason}`,
    });
    throw new ApiError(409, reason);
  }

  // Step 2: Atomically reassign VM host while verifying it is still Running on source host
  const updated = await VirtualMachine.findOneAndUpdate(
    {
      _id: vm._id,
      status: SYSTEM_CONFIG.VM.STATES.RUNNING,
      host: sourceHostIdObj,
    },
    {
      $set: {
        host: reservedDest._id,
        hostId: reservedDest.hostId,
        hostName: reservedDest.name,
      },
    },
    { new: true }
  );

  if (!updated) {
    // Rollback destination reservation
    await releaseHostCapacity(reservedDest._id, vm.vcpu, vm.ramGB);
    throw new ApiError(409, `Migration aborted: VM "${vm.name}" state or host changed concurrently.`);
  }

  // Step 3: Release source host resources
  if (sourceHostIdObj) {
    await releaseHostCapacity(sourceHostIdObj, vm.vcpu, vm.ramGB);
  }

  await logEvent({
    vm: updated,
    tenant: updated.tenant,
    tenantName: tenantDoc ? tenantDoc.name : null,
    eventType: 'VM_MIGRATED',
    sourceHostId: sourceHostLabel,
    destinationHostId: reservedDest.hostId,
    actorEmail,
    details: `Live-migrated VM "${updated.name}" (${updated.vmId}) from ${sourceHostLabel} to ${reservedDest.hostId} (${updated.vcpu} vCPU, ${updated.ramGB} GB RAM).`,
    metadata,
  });

  const populated = await VirtualMachine.findById(updated._id).populate('tenant host');
  return formatVm(populated);
}

module.exports = {
  validateVmSpecs,
  getVmByIdentifier,
  formatVm,
  createVM,
  stopVM,
  startVM,
  terminateVM,
  migrateVM,
};
