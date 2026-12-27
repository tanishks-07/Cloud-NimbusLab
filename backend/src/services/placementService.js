const Host = require('../models/Host');
const SystemSetting = require('../models/SystemSetting');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');

const SETTING_KEY = 'cluster_config';

async function getPlacementPolicy() {
  let setting = await SystemSetting.findOne({ key: SETTING_KEY });
  if (!setting) {
    setting = await SystemSetting.findOneAndUpdate(
      { key: SETTING_KEY },
      { $setOnInsert: { key: SETTING_KEY, placementPolicy: SYSTEM_CONFIG.PLACEMENT.DEFAULT_POLICY, updatedBy: 'system' } },
      { upsert: true, new: true }
    );
  }
  return setting.placementPolicy;
}

async function setPlacementPolicy(policy, updatedBy = 'admin') {
  if (!SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES.includes(policy)) {
    throw new ApiError(
      400,
      `Invalid placement policy "${policy}". Supported policies: ${SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES.join(', ')}.`
    );
  }
  const setting = await SystemSetting.findOneAndUpdate(
    { key: SETTING_KEY },
    { $set: { placementPolicy: policy, updatedBy } },
    { upsert: true, new: true }
  );
  return setting.placementPolicy;
}

/**
 * Generates an exact, human-readable rejection reason when no host can accommodate (vcpu, ramGB).
 */
function buildRejectionReason(activeHosts, vcpu, ramGB) {
  if (activeHosts.length === 0) {
    return 'No active host can accommodate this VM.';
  }

  const hostsWithEnoughCpu = activeHosts.filter((h) => h.virtualCpuCapacity - h.allocatedVcpu >= vcpu);
  const hostsWithEnoughRam = activeHosts.filter((h) => h.totalRamGB - h.usedRamGB >= ramGB);

  if (hostsWithEnoughRam.length === 0 && hostsWithEnoughCpu.length > 0) {
    return `No host has ${ramGB} GB free RAM.`;
  }
  if (hostsWithEnoughCpu.length === 0 && hostsWithEnoughRam.length > 0) {
    return `No host has sufficient vCPU capacity (${vcpu} vCPU requested).`;
  }
  if (hostsWithEnoughRam.length === 0 && hostsWithEnoughCpu.length === 0) {
    return `No host has sufficient vCPU capacity (${vcpu} vCPU) or ${ramGB} GB free RAM.`;
  }

  return `No active host can accommodate both ${vcpu} vCPU and ${ramGB} GB RAM simultaneously.`;
}

/**
 * Returns eligible active hosts sorted according to the requested placement policy.
 * - Best-Fit: least remaining suitable capacity after allocation (respecting both CPU and RAM).
 * - First-Fit: first eligible active host ordered deterministically by hostId.
 */
async function rankEligibleHosts(vcpu, ramGB, policyOverride = null, excludeHostIds = []) {
  const policy = policyOverride || (await getPlacementPolicy());
  if (!SYSTEM_CONFIG.PLACEMENT.SUPPORTED_POLICIES.includes(policy)) {
    throw new ApiError(400, `Unsupported placement policy: ${policy}`);
  }

  const excludeSet = new Set(excludeHostIds.map((id) => id.toString()));
  const allActive = await Host.find({ status: 'Active' }).sort({ hostId: 1 });
  const activeHosts = allActive.filter((h) => !excludeSet.has(h._id.toString()));

  const eligible = activeHosts.filter((h) => {
    const availVcpu = h.virtualCpuCapacity - h.allocatedVcpu;
    const availRam = h.totalRamGB - h.usedRamGB;
    return availVcpu >= vcpu && availRam >= ramGB;
  });

  if (eligible.length === 0) {
    return {
      policy,
      candidates: [],
      rejectionReason: buildRejectionReason(activeHosts, vcpu, ramGB),
    };
  }

  let ranked;
  if (policy === 'First-Fit') {
    ranked = eligible.sort((a, b) => a.hostId.localeCompare(b.hostId));
  } else {
    // Best-Fit: minimize normalized remaining capacity after allocation
    ranked = eligible.sort((a, b) => {
      const remVcpuA = a.virtualCpuCapacity - a.allocatedVcpu - vcpu;
      const remRamA = a.totalRamGB - a.usedRamGB - ramGB;
      const remVcpuB = b.virtualCpuCapacity - b.allocatedVcpu - vcpu;
      const remRamB = b.totalRamGB - b.usedRamGB - ramGB;

      const scoreA = remVcpuA / a.virtualCpuCapacity + remRamA / a.totalRamGB;
      const scoreB = remVcpuB / b.virtualCpuCapacity + remRamB / b.totalRamGB;

      if (Math.abs(scoreA - scoreB) > 1e-9) return scoreA - scoreB;
      if (remRamA !== remRamB) return remRamA - remRamB;
      if (remVcpuA !== remVcpuB) return remVcpuA - remVcpuB;
      return a.hostId.localeCompare(b.hostId);
    });
  }

  return { policy, candidates: ranked, rejectionReason: null };
}

module.exports = {
  getPlacementPolicy,
  setPlacementPolicy,
  rankEligibleHosts,
  buildRejectionReason,
};
