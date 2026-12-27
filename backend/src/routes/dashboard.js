const express = require('express');
const VirtualMachine = require('../models/VirtualMachine');
const Tenant = require('../models/Tenant');
const VMEvent = require('../models/VMEvent');
const UtilisationSnapshot = require('../models/UtilisationSnapshot');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { authenticate, isAdmin } = require('../middleware/auth');
const { getAllHostsFormatted } = require('../services/hostService');
const { getPlacementPolicy } = require('../services/placementService');
const { calculateAllTenantsBillingSummary, calculateTenantBill } = require('../services/billingService');
const { formatVm } = require('../services/vmService');

const router = express.Router();

router.use(authenticate);

// GET /api/dashboard/summary — Role-aware dashboard overview
router.get('/summary', async (req, res, next) => {
  try {
    const admin = isAdmin(req.user);

    if (admin) {
      const [hosts, vms, tenants, recentEvents, placementPolicy, billingSummary, snapshots] = await Promise.all([
        getAllHostsFormatted(),
        VirtualMachine.find().populate('tenant host').sort({ createdAt: -1 }),
        Tenant.find().sort({ name: 1 }),
        VMEvent.find().sort({ timestamp: -1 }).limit(12),
        getPlacementPolicy(),
        calculateAllTenantsBillingSummary(),
        UtilisationSnapshot.find().sort({ timestamp: -1 }).limit(48),
      ]);

      const runningVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING);
      const stoppedVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.STOPPED);
      const terminatedVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.TERMINATED);

      const allocatedVcpu = hosts.reduce((s, h) => s + h.allocatedVcpu, 0);
      const totalVcpu = hosts.reduce((s, h) => s + h.virtualCpuCapacity, 0);
      const usedRamGB = hosts.reduce((s, h) => s + h.usedRamGB, 0);
      const totalRamGB = hosts.reduce((s, h) => s + h.totalRamGB, 0);

      // Group historical snapshots by timestamp for cluster-wide chart
      const bucketMap = new Map();
      for (const snap of [...snapshots].reverse()) {
        const key = new Date(snap.timestamp).toISOString().slice(0, 16);
        if (!bucketMap.has(key)) {
          bucketMap.set(key, {
            time: new Date(snap.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
            timestamp: snap.timestamp,
            allocatedVcpu: 0,
            totalVcpu: 0,
            usedRamGB: 0,
            totalRamGB: 0,
          });
        }
        const b = bucketMap.get(key);
        b.allocatedVcpu += snap.allocatedVcpu;
        b.totalVcpu += snap.virtualCpuCapacity;
        b.usedRamGB += snap.usedRamGB;
        b.totalRamGB += snap.totalRamGB;
      }

      const historicalUtilisation = [...bucketMap.values()].slice(-12).map((b) => ({
        time: b.time,
        timestamp: b.timestamp,
        cpuPct: b.totalVcpu ? Number(((b.allocatedVcpu / b.totalVcpu) * 100).toFixed(1)) : 0,
        ramPct: b.totalRamGB ? Number(((b.usedRamGB / b.totalRamGB) * 100).toFixed(1)) : 0,
      }));

      // Tenant summary with VM counts and billing
      const tenantSummaries = billingSummary.tenants.map((tb) => {
        const tVms = vms.filter((v) => v.tenant && v.tenant._id.toString() === tb.tenant._id.toString());
        return {
          ...tb.tenant,
          totalVms: tVms.length,
          runningVms: tVms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING).length,
          stoppedVms: tVms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.STOPPED).length,
          totalCost: tb.totalCost,
        };
      });

      return res.json({
        success: true,
        role: 'admin',
        config: {
          hostCount: SYSTEM_CONFIG.HOST.COUNT,
          physicalCoresPerHost: SYSTEM_CONFIG.HOST.PHYSICAL_CPU_CORES,
          virtualCpuPerHost: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
          ramPerHostGB: SYSTEM_CONFIG.HOST.RAM_GB,
          cpuOvercommitRatio: SYSTEM_CONFIG.HOST.CPU_OVERCOMMIT_RATIO,
          ramOvercommitEnabled: SYSTEM_CONFIG.HOST.RAM_OVERCOMMIT_ENABLED,
          cpuRate: SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR,
          ramRate: SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR,
          currencySymbol: SYSTEM_CONFIG.BILLING.CURRENCY_SYMBOL,
        },
        placementPolicy,
        kpis: {
          totalHosts: hosts.length,
          activeHosts: hosts.filter((h) => h.status === 'Active').length,
          poweredOffHosts: hosts.filter((h) => h.status === 'Powered Off').length,
          totalVms: vms.length,
          runningVms: runningVms.length,
          stoppedVms: stoppedVms.length,
          terminatedVms: terminatedVms.length,
          allocatedVcpu,
          totalVcpu,
          usedRamGB,
          totalRamGB,
          overallCpuPct: totalVcpu ? Number(((allocatedVcpu / totalVcpu) * 100).toFixed(1)) : 0,
          overallRamPct: totalRamGB ? Number(((usedRamGB / totalRamGB) * 100).toFixed(1)) : 0,
          estimatedTotalBilling: billingSummary.totals.totalCost,
          cpuCharges: billingSummary.totals.cpuCost,
          ramCharges: billingSummary.totals.ramCost,
          totalTenants: tenants.length,
        },
        hosts,
        vmStatusDistribution: [
          { name: 'Running', value: runningVms.length, color: '#16A34A' },
          { name: 'Stopped', value: stoppedVms.length, color: '#D97706' },
          { name: 'Terminated', value: terminatedVms.length, color: '#94A3B8' },
        ],
        historicalUtilisation,
        recentEvents,
        recentVms: vms.slice(0, 6).map(formatVm),
        tenants: tenantSummaries,
      });
    }

    // Tenant scoped dashboard
    const tenantId = req.user.tenant._id;
    const [vms, bill, recentEvents, placementPolicy] = await Promise.all([
      VirtualMachine.find({ tenant: tenantId }).populate('tenant host').sort({ createdAt: -1 }),
      calculateTenantBill(tenantId),
      VMEvent.find({ tenant: tenantId }).sort({ timestamp: -1 }).limit(10),
      getPlacementPolicy(),
    ]);

    const runningVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.RUNNING);
    const stoppedVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.STOPPED);
    const terminatedVms = vms.filter((v) => v.status === SYSTEM_CONFIG.VM.STATES.TERMINATED);

    return res.json({
      success: true,
      role: 'tenant',
      placementPolicy,
      config: {
        cpuRate: SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR,
        ramRate: SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR,
        currencySymbol: SYSTEM_CONFIG.BILLING.CURRENCY_SYMBOL,
        virtualCpuPerHost: SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY,
        ramPerHostGB: SYSTEM_CONFIG.HOST.RAM_GB,
      },
      kpis: {
        totalVms: vms.length,
        runningVms: runningVms.length,
        stoppedVms: stoppedVms.length,
        terminatedVms: terminatedVms.length,
        allocatedVcpu: runningVms.reduce((s, v) => s + v.vcpu, 0),
        usedRamGB: runningVms.reduce((s, v) => s + v.ramGB, 0),
        estimatedTotalBilling: bill.totalCost,
        cpuCharges: bill.cpuCost,
        ramCharges: bill.ramCost,
        totalRunningHours: bill.totalRunningHours,
      },
      vmStatusDistribution: [
        { name: 'Running', value: runningVms.length, color: '#16A34A' },
        { name: 'Stopped', value: stoppedVms.length, color: '#D97706' },
        { name: 'Terminated', value: terminatedVms.length, color: '#94A3B8' },
      ],
      recentEvents,
      recentVms: vms.slice(0, 6).map(formatVm),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
