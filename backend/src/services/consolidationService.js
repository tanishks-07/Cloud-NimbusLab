const Host = require('../models/Host');
const VirtualMachine = require('../models/VirtualMachine');
const SYSTEM_CONFIG = require('../config/systemConfig');
const { migrateVM } = require('./vmService');
const { logEvent } = require('./eventService');

/**
 * Bonus A — Host Consolidation
 * Packs running VMs onto fewer active hosts using real live migrations,
 * respecting CPU and RAM constraints, then powers off completely empty hosts
 * (zero running AND zero stopped assigned VMs).
 * Energy savings are clearly labelled as simulation estimates.
 */
async function consolidateHosts(actorEmail = 'admin') {
  const activeHosts = await Host.find({ status: 'Active' }).sort({ hostId: 1 });
  const runningVms = await VirtualMachine.find({
    status: SYSTEM_CONFIG.VM.STATES.RUNNING,
    host: { $ne: null },
  });

  // Sort active hosts from least utilized to most utilized (drain least utilized first)
  const hostsByLoadAsc = [...activeHosts].sort((a, b) => {
    const scoreA = a.allocatedVcpu / a.virtualCpuCapacity + a.usedRamGB / a.totalRamGB;
    const scoreB = b.allocatedVcpu / b.virtualCpuCapacity + b.usedRamGB / b.totalRamGB;
    if (Math.abs(scoreA - scoreB) > 1e-9) return scoreA - scoreB;
    return b.hostId.localeCompare(a.hostId); // drain higher hostId first on tie
  });

  const migrations = [];
  const skipped = [];

  for (let i = 0; i < hostsByLoadAsc.length; i += 1) {
    const sourceHost = await Host.findById(hostsByLoadAsc[i]._id);
    if (!sourceHost || sourceHost.status !== 'Active') continue;

    // Candidate target hosts are strictly the remaining hosts positioned later (busier / anchor hosts)
    const targetCandidatesIds = hostsByLoadAsc.slice(i + 1).map((h) => h._id);
    if (targetCandidatesIds.length === 0) break;

    const sourceVms = runningVms
      .filter((v) => v.host && v.host.toString() === sourceHost._id.toString())
      .sort((a, b) => b.ramGB - a.ramGB || b.vcpu - a.vcpu);

    if (sourceVms.length === 0) continue;

    // First verify (dry-run simulation) whether ALL running VMs on sourceHost can fit on target hosts
    // so we avoid pointless partial churn if the host can't be emptied.
    const freshTargets = await Host.find({ _id: { $in: targetCandidatesIds }, status: 'Active' });
    const simCapacity = freshTargets.map((t) => ({
      _id: t._id,
      hostId: t.hostId,
      availVcpu: t.virtualCpuCapacity - t.allocatedVcpu,
      availRam: t.totalRamGB - t.usedRamGB,
    }));

    const plan = [];
    let canDrainAll = true;
    for (const vm of sourceVms) {
      // Best-Fit onto remaining anchor hosts
      const fits = simCapacity
        .filter((t) => t.availVcpu >= vm.vcpu && t.availRam >= vm.ramGB)
        .sort((a, b) => {
          const sa = (a.availVcpu - vm.vcpu) / SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY + (a.availRam - vm.ramGB) / SYSTEM_CONFIG.HOST.RAM_GB;
          const sb = (b.availVcpu - vm.vcpu) / SYSTEM_CONFIG.HOST.VIRTUAL_CPU_CAPACITY + (b.availRam - vm.ramGB) / SYSTEM_CONFIG.HOST.RAM_GB;
          return sa - sb;
        });

      if (fits.length === 0) {
        canDrainAll = false;
        break;
      }

      const chosen = fits[0];
      chosen.availVcpu -= vm.vcpu;
      chosen.availRam -= vm.ramGB;
      plan.push({ vm, targetHostId: chosen.hostId });
    }

    if (!canDrainAll) {
      skipped.push({ hostId: sourceHost.hostId, reason: 'Remaining active hosts lack combined capacity to drain all running VMs safely.' });
      continue;
    }

    // Execute real atomic migrations
    for (const step of plan) {
      try {
        const moved = await migrateVM(step.vm._id.toString(), step.targetHostId, actorEmail, {
          reason: 'HOST_CONSOLIDATION',
        });
        migrations.push({
          vmId: moved.vmId,
          vmName: moved.name,
          fromHostId: sourceHost.hostId,
          toHostId: step.targetHostId,
        });
      } catch (err) {
        skipped.push({
          hostId: sourceHost.hostId,
          vmId: step.vm.vmId,
          reason: err.message,
        });
      }
    }
  }

  // Power off ONLY completely empty hosts (zero Running AND zero Stopped assigned VMs)
  const poweredOffHosts = [];
  const refreshedActiveHosts = await Host.find({ status: 'Active' }).sort({ hostId: 1 });
  for (const host of refreshedActiveHosts) {
    const assignedCount = await VirtualMachine.countDocuments({
      host: host._id,
      status: { $in: [SYSTEM_CONFIG.VM.STATES.RUNNING, SYSTEM_CONFIG.VM.STATES.STOPPED] },
    });

    if (assignedCount === 0 && host.allocatedVcpu === 0 && host.usedRamGB === 0) {
      host.status = 'Powered Off';
      host.lastUpdatedAt = new Date();
      await host.save();
      poweredOffHosts.push(host.hostId);

      await logEvent({
        eventType: 'HOST_POWERED_OFF',
        sourceHostId: host.hostId,
        actorEmail,
        details: `Host ${host.hostId} (${host.name}) powered off by consolidation (0 assigned VMs).`,
      });
    }
  }

  const totalPoweredOffCount = await Host.countDocuments({ status: 'Powered Off' });
  const estimatedWattsSaved = poweredOffHosts.length * SYSTEM_CONFIG.HOST.ESTIMATED_IDLE_WATTS;
  const estimatedKwhSavedPerDay = Number(((estimatedWattsSaved * 24) / 1000).toFixed(2));
  const estimatedMonthlyInrSaved = Number(
    (estimatedKwhSavedPerDay * 30 * SYSTEM_CONFIG.HOST.ELECTRICITY_RATE_INR_PER_KWH).toFixed(2)
  );

  await logEvent({
    eventType: 'CONSOLIDATION_RUN',
    actorEmail,
    details: `Consolidation completed: ${migrations.length} VM(s) migrated, ${poweredOffHosts.length} empty host(s) powered off (${poweredOffHosts.join(', ') || 'none'}). Estimated power saved: ${estimatedWattsSaved} W (simulation estimate).`,
    metadata: {
      migrationsCount: migrations.length,
      poweredOffHosts,
      estimatedWattsSaved,
      estimatedKwhSavedPerDay,
    },
  });

  return {
    migrationsCount: migrations.length,
    migrations,
    poweredOffHosts,
    totalPoweredOffHosts: totalPoweredOffCount,
    skipped,
    energySavingsEstimate: {
      isEstimate: true,
      label: 'Simulation estimate based on 180W idle host draw and ₹8.50/kWh.',
      wattsSavedThisRun: estimatedWattsSaved,
      kwhSavedPerDay: estimatedKwhSavedPerDay,
      estimatedMonthlyInrSaved,
      totalIdleWattsSavedAllOffHosts: totalPoweredOffCount * SYSTEM_CONFIG.HOST.ESTIMATED_IDLE_WATTS,
    },
  };
}

module.exports = { consolidateHosts };
