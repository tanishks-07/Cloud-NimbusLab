const VirtualMachine = require('../models/VirtualMachine');
const Tenant = require('../models/Tenant');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { ApiError } = require('../middleware/errorHandler');

function roundCurrency(value) {
  return Number((Number(value) || 0).toFixed(4));
}

function roundHours(ms) {
  return Number((ms / SYSTEM_CONFIG.BILLING.MS_PER_HOUR).toFixed(6));
}

/**
 * Computes exact running milliseconds from non-overlapping runningPeriods within [fromDate, toDate].
 * Stopped periods are never charged; currently running VMs are metered up to `toDate` (default: now).
 */
function calculateRunningMs(runningPeriods = [], fromDate = null, toDate = new Date()) {
  const startBound = fromDate ? new Date(fromDate).getTime() : null;
  const endBound = new Date(toDate).getTime();
  let totalMs = 0;

  for (const period of runningPeriods) {
    if (!period || !period.startedAt) continue;
    const pStart = new Date(period.startedAt).getTime();
    const pEnd = period.endedAt ? new Date(period.endedAt).getTime() : endBound;

    const effStart = startBound !== null ? Math.max(pStart, startBound) : pStart;
    const effEnd = Math.min(pEnd, endBound);

    if (effEnd > effStart) {
      totalMs += effEnd - effStart;
    }
  }

  return totalMs;
}

function calculateVmBill(vm, { fromDate = null, toDate = new Date() } = {}) {
  const runningMs = calculateRunningMs(vm.runningPeriods || [], fromDate, toDate);
  const runningHours = runningMs / SYSTEM_CONFIG.BILLING.MS_PER_HOUR;

  const cpuCost = vm.vcpu * runningHours * SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR;
  const ramCost = vm.ramGB * runningHours * SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR;
  const totalCost = cpuCost + ramCost;

  const periodsCount = (vm.runningPeriods || []).filter((p) => {
    const pStart = new Date(p.startedAt).getTime();
    const pEnd = p.endedAt ? new Date(p.endedAt).getTime() : new Date(toDate).getTime();
    const startBound = fromDate ? new Date(fromDate).getTime() : null;
    const effStart = startBound !== null ? Math.max(pStart, startBound) : pStart;
    const effEnd = Math.min(pEnd, new Date(toDate).getTime());
    return effEnd > effStart;
  }).length;

  return {
    vmObjectId: vm._id,
    vmId: vm.vmId,
    vmName: vm.name,
    status: vm.status,
    vcpu: vm.vcpu,
    ramGB: vm.ramGB,
    osImage: vm.osImage,
    hostId: vm.hostId,
    runningMs,
    runningHours: roundHours(runningMs),
    runningCycles: periodsCount,
    cpuCost: roundCurrency(cpuCost),
    ramCost: roundCurrency(ramCost),
    totalCost: roundCurrency(totalCost),
    runningPeriods: vm.runningPeriods || [],
  };
}

function parseDateFilter({ from, to, period } = {}) {
  const now = new Date();
  let fromDate = from ? new Date(from) : null;
  let toDate = to ? new Date(to) : now;

  if (period && !fromDate) {
    const lower = String(period).toLowerCase();
    if (lower === '24h' || lower === 'day') {
      fromDate = new Date(now.getTime() - 24 * 3600 * 1000);
    } else if (lower === '7d' || lower === 'week') {
      fromDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    } else if (lower === '30d' || lower === 'month') {
      fromDate = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
    }
  }

  if (fromDate && Number.isNaN(fromDate.getTime())) {
    throw new ApiError(400, 'Invalid "from" date filter.');
  }
  if (Number.isNaN(toDate.getTime())) {
    throw new ApiError(400, 'Invalid "to" date filter.');
  }
  return { fromDate, toDate };
}

async function resolveTenant(idOrTenantId) {
  let tenant = null;
  if (/^[0-9a-fA-F]{24}$/.test(String(idOrTenantId))) {
    tenant = await Tenant.findById(idOrTenantId);
  }
  if (!tenant) {
    tenant = await Tenant.findOne({ tenantId: String(idOrTenantId) });
  }
  if (!tenant) {
    throw new ApiError(404, `Tenant not found: ${idOrTenantId}`);
  }
  return tenant;
}

async function calculateTenantBill(tenantIdOrObj, filter = {}) {
  const tenant = tenantIdOrObj && tenantIdOrObj.tenantId ? tenantIdOrObj : await resolveTenant(tenantIdOrObj);
  const { fromDate, toDate } = parseDateFilter(filter);

  const vms = await VirtualMachine.find({ tenant: tenant._id }).sort({ createdAt: -1 });
  const vmBreakdown = vms.map((vm) => calculateVmBill(vm, { fromDate, toDate }));

  const totals = vmBreakdown.reduce(
    (acc, item) => {
      acc.totalRunningMs += item.runningMs;
      acc.cpuCost += item.cpuCost;
      acc.ramCost += item.ramCost;
      acc.totalCost += item.totalCost;
      return acc;
    },
    { totalRunningMs: 0, cpuCost: 0, ramCost: 0, totalCost: 0 }
  );

  return {
    tenant: {
      _id: tenant._id,
      tenantId: tenant.tenantId,
      name: tenant.name,
      department: tenant.department,
      contactEmail: tenant.contactEmail,
    },
    currency: SYSTEM_CONFIG.BILLING.CURRENCY,
    currencySymbol: SYSTEM_CONFIG.BILLING.CURRENCY_SYMBOL,
    rates: {
      cpuPerVcpuHour: SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR,
      ramPerGbHour: SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR,
    },
    period: {
      from: fromDate ? fromDate.toISOString() : null,
      to: toDate.toISOString(),
    },
    totalRunningHours: roundHours(totals.totalRunningMs),
    cpuCost: roundCurrency(totals.cpuCost),
    ramCost: roundCurrency(totals.ramCost),
    totalCost: roundCurrency(totals.totalCost),
    vmCount: vms.length,
    vms: vmBreakdown,
  };
}

async function calculateAllTenantsBillingSummary(filter = {}) {
  const tenants = await Tenant.find().sort({ name: 1 });
  const bills = await Promise.all(tenants.map((t) => calculateTenantBill(t, filter)));

  const grandTotals = bills.reduce(
    (acc, b) => {
      acc.cpuCost += b.cpuCost;
      acc.ramCost += b.ramCost;
      acc.totalCost += b.totalCost;
      acc.totalRunningHours += b.totalRunningHours;
      return acc;
    },
    { cpuCost: 0, ramCost: 0, totalCost: 0, totalRunningHours: 0 }
  );

  return {
    currency: SYSTEM_CONFIG.BILLING.CURRENCY,
    currencySymbol: SYSTEM_CONFIG.BILLING.CURRENCY_SYMBOL,
    rates: {
      cpuPerVcpuHour: SYSTEM_CONFIG.BILLING.CPU_RATE_PER_VCPU_HOUR,
      ramPerGbHour: SYSTEM_CONFIG.BILLING.RAM_RATE_PER_GB_HOUR,
    },
    totals: {
      cpuCost: roundCurrency(grandTotals.cpuCost),
      ramCost: roundCurrency(grandTotals.ramCost),
      totalCost: roundCurrency(grandTotals.totalCost),
      totalRunningHours: Number(grandTotals.totalRunningHours.toFixed(6)),
    },
    tenants: bills,
  };
}

module.exports = {
  calculateRunningMs,
  calculateVmBill,
  calculateTenantBill,
  calculateAllTenantsBillingSummary,
  parseDateFilter,
  resolveTenant,
};
