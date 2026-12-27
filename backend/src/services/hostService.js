const Host = require('../models/Host');
const VirtualMachine = require('../models/VirtualMachine');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');
const { logEvent } = require('./eventService');

function formatHost(host, vmCounts = {}) {
  const h = host.toObject ? host.toObject({ virtuals: true }) : host;
  const allocatedVcpu = h.allocatedVcpu || 0;
  const usedRamGB = h.usedRamGB || 0;
  const virtualCpuCapacity = h.virtualCpuCapacity || SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY;
  const totalRamGB = h.totalRamGB || SYSTEM_CONFIG.HOST.RAM_GB;
  const cpuUtilisationPct = virtualCpuCapacity
    ? Number(((allocatedVcpu / virtualCpuCapacity) * 100).toFixed(2))
    : 0;
  const ramUtilisationPct = totalRamGB
    ? Number(((usedRamGB / totalRamGB) * 100).toFixed(2))
    : 0;

  // Simulated power draw based on host status and utilisation (clearly an estimate)
  const loadFactor = Math.max(cpuUtilisationPct, ramUtilisationPct) / 100;
  const estimatedWatts =
    h.status === 'Active'
      ? Math.round(
          SYSTEM_CONFIG.HOST.ESTIMATED_IDLE_WATTS +
            (SYSTEM_CONFIG.HOST.ESTIMATED_MAX_WATTS - SYSTEM_CONFIG.HOST.ESTIMATED_IDLE_WATTS) * loadFactor
        )
      : 0;

  const counts = vmCounts[h._id.toString()] || { running: 0, stopped: 0 };

  return {
    _id: h._id,
    hostId: h.hostId,
    name: h.name,
    zone: h.zone,
    rack: h.rack,
    physicalCpuCores: h.physicalCpuCores,
    cpuOvercommitRatio: h.cpuOvercommitRatio,
    virtualCpuCapacity,
    allocatedVcpu,
    availableVcpu: Math.max(0, virtualCpuCapacity - allocatedVcpu),
    totalRamGB,
    usedRamGB,
    availableRamGB: Math.max(0, totalRamGB - usedRamGB),
    cpuUtilisationPct,
    ramUtilisationPct,
    status: h.status,
    runningVmCount: counts.running,
    stoppedVmCount: counts.stopped,
    estimatedPowerWatts: estimatedWatts,
    lastUpdatedAt: h.lastUpdatedAt,
  };
}

async function getAllHostsFormatted() {
  const [hosts, vmAgg] = await Promise.all([
    Host.find().sort({ hostId: 1 }),
    VirtualMachine.aggregate([
      { $match: { status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] }, host: { $ne: null } } },
      {
        $group: {
          _id: { host: '$host', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const vmCounts = {};
  for (const row of vmAgg) {
    const key = row._id.host.toString();
    if (!vmCounts[key]) vmCounts[key] = { running: 0, stopped: 0 };
    if (row._id.status === SYSTEM_CONFIG.VM.STATES.RUNNING) vmCounts[key].running = row.count;
    if (row._id.status === SYSTEM_CONFIG.VM.STATES.STOPPED) vmCounts[key].stopped = row.count;
  }

  return hosts.map((h) => formatHost(h, vmCounts));
}

async function getHostByIdentifier(idOrHostId) {
  let host = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(idOrHostId))) {
    host = await Host.findById(idOrHostId);
  }
  if (!host) {
    host = await Host.findOne({ hostId: String(idOrHostId).toUpperCase() });
  }
  if (!host) {
    throw new ApiError(404, `Host not found: ${idOrHostId}`);
  }
  return host;
}

/**
 * Atomically reserves vCPU and RAM on an Active host without exceeding capacity.
 * Uses conditional findOneAndUpdate so it is race-safe on both MongoDB Atlas and standalone MongoDB.
 */
async function allocateHostCapacity(hostObjectId, vcpu, ramGB) {
  const maxVcpu = SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY;
  const maxRam = SYSTEM_CONFIG.HOST.RAM_GB;

  return Host.findOneAndUpdate(
    {
      _id: hostObjectId,
      status: 'Active',
      allocatedVcpu: { $lte: maxVcpu - vcpu },
      usedRamGB: { $lte: maxRam - ramGB },
    },
    {
      $inc: { allocatedVcpu: vcpu, usedRamGB: ramGB },
      $set: { lastUpdatedAt: new Date() },
    },
    { new: true }
  );
}

/**
 * Atomically releases vCPU and RAM from a host (clamped safely so values never go negative).
 */
async function releaseHostCapacity(hostObjectId, vcpu, ramGB) {
  const updated = await Host.findOneAndUpdate(
    {
      _id: hostObjectId,
      allocatedVcpu: { $gte: vcpu },
      usedRamGB: { $gte: ramGB },
    },
    {
      $inc: { allocatedVcpu: -vcpu, usedRamGB: -ramGB },
      $set: { lastUpdatedAt: new Date() },
    },
    { new: true }
  );

  if (updated) return updated;

  // Fallback safeguard in case of manual drift — clamp to 0 cleanly
  const host = await Host.findById(hostObjectId);
  if (!host) return null;
  host.allocatedVcpu = Math.max(0, host.allocatedVcpu - vcpu);
  host.usedRamGB = Math.max(0, host.usedRamGB - ramGB);
  host.lastUpdatedAt = new Date();
  await host.save();
  return host;
}

async function setHostStatus(idOrHostId, newStatus, actorEmail = 'admin') {
  if (!['Active', 'Powered Off', 'Maintenance'].includes(newStatus)) {
    throw new ApiError(400, 'Invalid host status. Allowed: Active, Powered Off, Maintenance.');
  }

  const host = await getHostByIdentifier(idOrHostId);
  if (host.status === newStatus) {
    return formatHost(host);
  }

  if (newStatus === 'Powered Off' || newStatus === 'Maintenance') {
    const assignedVmCount = await VirtualMachine.countDocuments({
      host: host._id,
      status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] },
    });
    if (assignedVmCount > 0) {
      throw new ApiError(
        409,
        `Cannot set ${host.hostId} to ${newStatus} while ${assignedVmCount} assigned VM(s) remain on this host. Migrate or terminate them first.`
      );
    }
    if (host.allocatedVcpu > 0 || host.usedRamGB > 0) {
      throw new ApiError(409, `Cannot power off ${host.hostId} while resources remain allocated.`);
    }
  }

  host.status = newStatus;
  host.lastUpdatedAt = new Date();
  await host.save();

  await logEvent({
    eventType: newStatus === 'Active' ? 'HOST_POWERED_ON' : 'HOST_POWERED_OFF',
    sourceHostId: host.hostId,
    actorEmail,
    details: `Host ${host.hostId} (${host.name}) status changed to ${newStatus}.`,
  });

  return formatHost(host);
}

module.exports = {
  formatHost,
  getAllHostsFormatted,
  getHostByIdentifier,
  allocateHostCapacity,
  releaseHostCapacity,
  setHostStatus,
};
