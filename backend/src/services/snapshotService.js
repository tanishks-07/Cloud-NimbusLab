const Host = require('../models/Host');
const VirtualMachine = require('../models/VirtualMachine');
const UtilisationSnapshot = require('../models/UtilisationSnapshot');
const SYSTEM_CONFIG = require('../config/systemConfig');

async function captureUtilisationSnapshots() {
  const [hosts, runningAgg] = await Promise.all([
    Host.find().sort({ hostId: 1 }),
    VirtualMachine.aggregate([
      { $match: { status: SYSTEM_CONFIG.VM.STATES.RUNNING, host: { $ne: null } } },
      { $group: { _id: '$host', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = {};
  for (const row of runningAgg) {
    countMap[row._id.toString()] = row.count;
  }

  const now = new Date();
  const docs = hosts.map((h) => ({
    host: h._id,
    hostId: h.hostId,
    hostName: h.name,
    allocatedVcpu: h.allocatedVcpu,
    virtualCpuCapacity: h.virtualCpuCapacity,
    usedRamGB: h.usedRamGB,
    totalRamGB: h.totalRamGB,
    cpuUtilisationPct: h.virtualCpuCapacity
      ? Number(((h.allocatedVcpu / h.virtualCpuCapacity) * 100).toFixed(2))
      : 0,
    ramUtilisationPct: h.totalRamGB
      ? Number(((h.usedRamGB / h.totalRamGB) * 100).toFixed(2))
      : 0,
    hostStatus: h.status,
    runningVmCount: countMap[h._id.toString()] || 0,
    timestamp: now,
  }));

  if (docs.length > 0) {
    await UtilisationSnapshot.insertMany(docs);
  }

  // Keep collection bounded on free-tier MongoDB Atlas M0
  const total = await UtilisationSnapshot.countDocuments();
  if (total > SYSTEM_CONFIG.SNAPSHOT.MAX_RETENTION_COUNT) {
    const excess = total - SYSTEM_CONFIG.SNAPSHOT.MAX_RETENTION_COUNT;
    const oldest = await UtilisationSnapshot.find().sort({ timestamp: 1 }).limit(excess).select('_id');
    if (oldest.length > 0) {
      await UtilisationSnapshot.deleteMany({ _id: { $in: oldest.map((d) => d._id) } });
    }
  }

  return docs;
}

module.exports = { captureUtilisationSnapshots };
