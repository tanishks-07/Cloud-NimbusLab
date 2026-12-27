const express = require('express');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, requireRole } = require('../middleware/auth');
const { getAllHostsFormatted, getHostByIdentifier, formatHost, setHostStatus } = require('../services/hostService');
const { consolidateHosts } = require('../services/consolidationService');
const { captureUtilisationSnapshots } = require('../services/snapshotService');

const router = express.Router();

router.use(authenticate);

// GET /api/hosts — List all physical hosts with live utilization metrics
router.get('/', async (req, res, next) => {
  try {
    const hosts = await getAllHostsFormatted();
    const totalVcpu = hosts.reduce((s, h) => s + h.virtualCpuCapacity, 0);
    const allocatedVcpu = hosts.reduce((s, h) => s + h.allocatedVcpu, 0);
    const totalRamGB = hosts.reduce((s, h) => s + h.totalRamGB, 0);
    const usedRamGB = hosts.reduce((s, h) => s + h.usedRamGB, 0);

    res.json({
      success: true,
      cluster: {
        hostCount: hosts.length,
        activeHosts: hosts.filter((h) => h.status === 'Active').length,
        poweredOffHosts: hosts.filter((h) => h.status === 'Powered Off').length,
        totalPhysicalCores: SYSTEM_CONFIG.CLUSTER.TOTAL_PHYSICAL_CORES,
        totalVirtualCpu: totalVcpu,
        allocatedVcpu,
        availableVcpu: totalVcpu - allocatedVcpu,
        totalRamGB,
        usedRamGB,
        availableRamGB: totalRamGB - usedRamGB,
        cpuOvercommitRatio: SYSTEM_CONFIG.HOST.CPU_OVERCOMMIT_RATIO,
        ramOvercommitEnabled: SYSTEM_CONFIG.HOST.RAM_OVERCOMMIT_ENABLED,
      },
      hosts,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/hosts/consolidate — Bonus A: Admin host consolidation
router.post('/consolidate', requireRole('admin'), async (req, res, next) => {
  try {
    const result = await consolidateHosts(req.user.email);
    await captureUtilisationSnapshots().catch(() => {});
    const hosts = await getAllHostsFormatted();
    res.json({
      success: true,
      result,
      hosts,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/hosts/:id
router.get('/:id', async (req, res, next) => {
  try {
    const host = await getHostByIdentifier(req.params.id);
    res.json({
      success: true,
      host: formatHost(host),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/hosts/:id/power — Admin toggle Active / Powered Off / Maintenance
router.patch('/:id/power', requireRole('admin'), async (req, res, next) => {
  try {
    const { status } = req.body;
    const updated = await setHostStatus(req.params.id, status, req.user.email);
    await captureUtilisationSnapshots().catch(() => {});
    res.json({
      success: true,
      host: updated,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
