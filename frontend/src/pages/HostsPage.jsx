import { useCallback, useEffect, useState } from 'react';
import {
  Server,
  Cpu,
  HardDrive,
  Power,
  Layers,
  Zap,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import api from '../api/client';
import { useToast } from '../context/ToastContext';
import { StatusBadge, ProgressBar, ConfirmModal, PageSkeleton } from '../components/UI';

export default function HostsPage() {
  const toast = useToast();
  const [hosts, setHosts] = useState([]);
  const [cluster, setCluster] = useState(null);
  const [policy, setPolicy] = useState('Best-Fit');
  const [loading, setLoading] = useState(true);
  const [consolidating, setConsolidating] = useState(false);
  const [consolidationReport, setConsolidationReport] = useState(null);
  const [confirmConsolidate, setConfirmConsolidate] = useState(false);
  const [updatingHostId, setUpdatingHostId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [hostsRes, settingsRes] = await Promise.all([
        api.get('/api/hosts'),
        api.get('/api/settings'),
      ]);
      setHosts(hostsRes.data.hosts || []);
      setCluster(hostsRes.data.cluster || null);
      setPolicy(settingsRes.data.placementPolicy || 'Best-Fit');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePolicyChange = async (newPolicy) => {
    try {
      await api.patch('/api/settings/placement-policy', { policy: newPolicy });
      setPolicy(newPolicy);
      toast.success(`Placement policy updated to ${newPolicy}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleTogglePower = async (host) => {
    const nextStatus = host.status === 'Active' ? 'Powered Off' : 'Active';
    setUpdatingHostId(host.hostId);
    try {
      await api.patch(`/api/hosts/${host.hostId}/power`, { status: nextStatus });
      toast.success(`${host.hostId} is now ${nextStatus}.`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUpdatingHostId(null);
    }
  };

  const handleConsolidate = async () => {
    setConsolidating(true);
    setConfirmConsolidate(false);
    try {
      const { data } = await api.post('/api/hosts/consolidate');
      setConsolidationReport(data.result);
      setHosts(data.hosts || []);
      toast.success(
        `Consolidation complete: ${data.result.migrationsCount} migrated, ${data.result.poweredOffHosts.length} host(s) powered off.`
      );
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setConsolidating(false);
    }
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Physical Host Cluster
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {cluster?.hostCount} simulated servers • {cluster?.totalPhysicalCores} physical cores •{' '}
            {cluster?.totalVirtualCpu} vCPU ({cluster?.cpuOvercommitRatio}x overcommit) • {cluster?.totalRamGB} GB RAM (no overcommit)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Placement Policy Switcher */}
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {['Best-Fit', 'First-Fit'].map((p) => (
              <button
                key={p}
                onClick={() => handlePolicyChange(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  policy === p
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-blue-950 dark:hover:text-white'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button onClick={() => loadData()} className="btn-secondary !py-2">
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>

          <button
            onClick={() => setConfirmConsolidate(true)}
            disabled={consolidating}
            className="btn-primary !py-2"
          >
            <Layers className="w-4 h-4" />
            {consolidating ? 'Consolidating...' : 'Consolidate Hosts'}
          </button>
        </div>
      </div>

      {/* Consolidation Summary Banner */}
      {consolidationReport && (
        <div className="arctic-card p-5 border-green-200 dark:border-green-800 bg-green-50/40 dark:bg-green-950/20">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                Host Consolidation Completed
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Migrated <strong>{consolidationReport.migrationsCount}</strong> running VM(s) and powered off{' '}
                <strong>{consolidationReport.poweredOffHosts.length}</strong> empty host(s)
                {consolidationReport.poweredOffHosts.length > 0 && ` (${consolidationReport.poweredOffHosts.join(', ')})`}.
              </p>
              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-green-200 dark:border-green-800 font-semibold text-green-700 dark:text-green-400">
                  <Zap className="w-3.5 h-3.5" />
                  Est. {consolidationReport.energySavingsEstimate?.wattsSavedThisRun} W saved (simulation estimate)
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                  ~{consolidationReport.energySavingsEstimate?.kwhSavedPerDay} kWh/day • ~₹{consolidationReport.energySavingsEstimate?.estimatedMonthlyInrSaved}/month est.
                </span>
              </div>
            </div>
            <button onClick={() => setConsolidationReport(null)} className="text-xs text-slate-500 hover:underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 4 Host Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {hosts.map((host) => (
          <div key={host._id} className="arctic-card-interactive p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    host.status === 'Active'
                      ? 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                  }`}
                >
                  <Server className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold text-blue-950 dark:text-white">{host.hostId}</h2>
                    <StatusBadge status={host.status} />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {host.name} • {host.zone} • {host.rack}
                  </p>
                </div>
              </div>

              <button
                onClick={() => handleTogglePower(host)}
                disabled={updatingHostId === host.hostId}
                className="btn-secondary !px-3 !py-2 text-xs"
                title={host.status === 'Active' ? 'Power off (only when empty)' : 'Power on host'}
              >
                <Power className="w-3.5 h-3.5" />
                {host.status === 'Active' ? 'Power Off' : 'Power On'}
              </button>
            </div>

            {/* CPU & RAM Progress */}
            <div className="space-y-4">
              <ProgressBar
                value={host.cpuUtilisationPct}
                label="Virtual CPU Allocation (1.5x overcommit)"
                rightText={`${host.allocatedVcpu} / ${host.virtualCpuCapacity} vCPU (${host.cpuUtilisationPct}%)`}
                color="auto"
                height="h-2.5"
              />
              <ProgressBar
                value={host.ramUtilisationPct}
                label="Physical RAM Allocation (no overcommit)"
                rightText={`${host.usedRamGB} / ${host.totalRamGB} GB (${host.ramUtilisationPct}%)`}
                color="sky"
                height="h-2.5"
              />
            </div>

            {/* Spec Breakdown Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-slate-500 flex items-center gap-1"><Cpu className="w-3 h-3" /> Phys. Cores</p>
                <p className="font-bold text-blue-950 dark:text-white mt-0.5">{host.physicalCpuCores} Cores</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-slate-500">Free vCPU</p>
                <p className="font-bold text-green-700 dark:text-green-400 mt-0.5">{host.availableVcpu} vCPU</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-slate-500 flex items-center gap-1"><HardDrive className="w-3 h-3" /> Free RAM</p>
                <p className="font-bold text-green-700 dark:text-green-400 mt-0.5">{host.availableRamGB} GB</p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-slate-500">Assigned VMs</p>
                <p className="font-bold text-blue-950 dark:text-white mt-0.5">
                  {host.runningVmCount}R / {host.stoppedVmCount}S
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Est. Power Draw: {host.estimatedPowerWatts} W (simulated estimate)</span>
              <span>Max: {host.virtualCpuCapacity} vCPU / {host.totalRamGB} GB</span>
            </div>
          </div>
        ))}
      </div>

      <ConfirmModal
        open={confirmConsolidate}
        onClose={() => setConfirmConsolidate(false)}
        onConfirm={handleConsolidate}
        title="Run Host Consolidation?"
        message="This will pack running VMs onto fewer active hosts using real atomic live migrations (respecting all CPU and RAM constraints). Only completely empty hosts with zero assigned VMs will be marked Powered Off."
        confirmLabel="Run Consolidation"
        variant="primary"
        loading={consolidating}
      />
    </div>
  );
}
