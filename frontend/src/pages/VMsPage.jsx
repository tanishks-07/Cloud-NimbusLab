import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Monitor,
  Play,
  Square,
  Trash2,
  ArrowLeftRight,
  Search,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatusBadge, Modal, ConfirmModal, PageSkeleton, EmptyState } from '../components/UI';
import { formatINR, formatHours } from '../utils/format';

export default function VMsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [vms, setVms] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [busyId, setBusyId] = useState(null);

  const [terminateTarget, setTerminateTarget] = useState(null);
  const [migrateTarget, setMigrateTarget] = useState(null);
  const [destHostId, setDestHostId] = useState('');
  const [migrating, setMigrating] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const vmReq = api.get('/api/vms');
      const hostReq = isAdmin ? api.get('/api/hosts') : Promise.resolve({ data: { hosts: [] } });
      const [vmRes, hostRes] = await Promise.all([vmReq, hostReq]);
      setVms(vmRes.data.vms || []);
      setHosts(hostRes.data.hosts || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLifecycle = async (vm, action) => {
    setBusyId(vm._id);
    try {
      await api.patch(`/api/vms/${vm._id}`, { action });
      const pastTense = action === 'start' ? 'started' : action === 'stop' ? 'stopped' : 'terminated';
      toast.success(`VM "${vm.name}" ${pastTense} successfully.`);
      setTerminateTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openMigrateModal = (vm) => {
    setMigrateTarget(vm);
    const eligible = hosts.filter((h) => h.hostId !== vm.hostId && h.status === 'Active');
    setDestHostId(eligible[0]?.hostId || '');
  };

  const handleMigrate = async (e) => {
    e.preventDefault();
    if (!migrateTarget || !destHostId) return;
    setMigrating(true);
    try {
      await api.post(`/api/vms/${migrateTarget._id}/migrate`, { destinationHostId: destHostId });
      toast.success(`Live-migrated "${migrateTarget.name}" to ${destHostId}.`);
      setMigrateTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setMigrating(false);
    }
  };

  const filteredVms = vms.filter((vm) => {
    const matchesStatus = statusFilter === 'ALL' || vm.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      vm.name.toLowerCase().includes(q) ||
      vm.vmId.toLowerCase().includes(q) ||
      vm.osImage.toLowerCase().includes(q) ||
      (vm.hostId || '').toLowerCase().includes(q) ||
      (vm.tenant?.name || '').toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Virtual Machines
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isAdmin ? 'Manage lifecycle and live migrations across all tenants.' : 'Start, stop, and terminate your isolated virtual machines.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button onClick={loadData} className="btn-secondary !py-2">
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          <button onClick={() => navigate('/provision')} className="btn-primary !py-2">
            <PlusCircle className="w-4 h-4" />
            Provision VM
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="arctic-card p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by VM name, ID, OS, host, or tenant..."
            className="input-field !pl-10"
          />
        </div>
        <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-x-auto">
          {['ALL', 'Running', 'Stopped', 'Terminated'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-blue-950'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filteredVms.length === 0 ? (
        <EmptyState
          icon={Monitor}
          title="No virtual machines match your view"
          description="Provision a new simulated VM to get started with cloud placement and usage metering."
          action={
            <button onClick={() => navigate('/provision')} className="btn-primary">
              <PlusCircle className="w-4 h-4" />
              Provision VM
            </button>
          }
        />
      ) : (
        <div className="arctic-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Instance</th>
                  {isAdmin && <th className="py-3.5 px-4">Tenant</th>}
                  <th className="py-3.5 px-4">Resources</th>
                  <th className="py-3.5 px-4">OS Image</th>
                  <th className="py-3.5 px-4">Host</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Metered Cost</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVms.map((vm) => (
                  <tr key={vm._id} className="hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-blue-950 dark:text-white">{vm.name}</p>
                      <p className="text-xs font-mono text-slate-400">{vm.vmId}</p>
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-700 dark:text-slate-200">{vm.tenant?.name || '—'}</p>
                        <p className="text-[11px] text-slate-400">{vm.tenant?.department || ''}</p>
                      </td>
                    )}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-semibold text-blue-950 dark:text-white">{vm.vcpu} vCPU</span>
                      <span className="text-slate-400 mx-1.5">•</span>
                      <span className="text-slate-600 dark:text-slate-300">{vm.ramGB} GB</span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">{vm.osImage}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs font-semibold px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                        {vm.hostId || 'Unassigned'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={vm.status} />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-mono font-bold text-blue-950 dark:text-white">{formatINR(vm.usage?.totalCost)}</p>
                      <p className="text-[11px] text-slate-400">{formatHours(vm.usage?.runningHours)}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {vm.status !== 'Terminated' ? (
                        <div className="inline-flex items-center gap-1.5">
                          {vm.status === 'Stopped' && (
                            <button
                              onClick={() => handleLifecycle(vm, 'start')}
                              disabled={busyId === vm._id}
                              className="p-2 rounded-lg text-green-600 hover:bg-green-50 dark:hover:bg-green-950/50 border border-transparent hover:border-green-200 transition-colors"
                              title="Start VM"
                            >
                              <Play className="w-4 h-4" />
                            </button>
                          )}
                          {vm.status === 'Running' && (
                            <button
                              onClick={() => handleLifecycle(vm, 'stop')}
                              disabled={busyId === vm._id}
                              className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 border border-transparent hover:border-amber-200 transition-colors"
                              title="Stop VM"
                            >
                              <Square className="w-4 h-4" />
                            </button>
                          )}
                          {isAdmin && vm.status === 'Running' && (
                            <button
                              onClick={() => openMigrateModal(vm)}
                              disabled={busyId === vm._id}
                              className="p-2 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-transparent hover:border-blue-200 transition-colors"
                              title="Live Migrate VM"
                            >
                              <ArrowLeftRight className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => setTerminateTarget(vm)}
                            disabled={busyId === vm._id}
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 border border-transparent hover:border-red-200 transition-colors"
                            title="Terminate VM"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Archived</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirm Termination Modal */}
      <ConfirmModal
        open={Boolean(terminateTarget)}
        onClose={() => setTerminateTarget(null)}
        onConfirm={() => terminateTarget && handleLifecycle(terminateTarget, 'terminate')}
        title="Terminate Virtual Machine?"
        message={`Are you sure you want to permanently terminate "${terminateTarget?.name}" (${terminateTarget?.vmId})? Its CPU and RAM will be released immediately, while billing history and event logs remain preserved.`}
        confirmLabel="Terminate VM"
        loading={busyId === terminateTarget?._id}
      />

      {/* Live Migration Modal */}
      <Modal
        open={Boolean(migrateTarget)}
        onClose={() => setMigrateTarget(null)}
        title={`Live Migrate — ${migrateTarget?.name || ''}`}
      >
        {migrateTarget && (
          <form onSubmit={handleMigrate} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900 text-xs space-y-1">
              <p className="font-bold text-blue-950 dark:text-white">
                VM Requirements: {migrateTarget.vcpu} vCPU • {migrateTarget.ramGB} GB RAM
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                Current Host: <strong className="font-mono">{migrateTarget.hostId}</strong> ({migrateTarget.hostName})
              </p>
            </div>

            <div>
              <label className="label-text">Select Destination Host</label>
              <div className="space-y-2 mt-2">
                {hosts
                  .filter((h) => h.hostId !== migrateTarget.hostId)
                  .map((h) => {
                    const fits =
                      h.status === 'Active' &&
                      h.availableVcpu >= migrateTarget.vcpu &&
                      h.availableRamGB >= migrateTarget.ramGB;
                    return (
                      <label
                        key={h.hostId}
                        className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-all ${
                          destHostId === h.hostId
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        } ${!fits ? 'opacity-65' : ''}`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="destHost"
                            value={h.hostId}
                            checked={destHostId === h.hostId}
                            onChange={(e) => setDestHostId(e.target.value)}
                            className="accent-blue-600"
                          />
                          <div>
                            <p className="text-sm font-bold font-mono text-blue-950 dark:text-white">{h.hostId}</p>
                            <p className="text-xs text-slate-500">
                              Free: {h.availableVcpu} vCPU • {h.availableRamGB} GB RAM
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            h.status !== 'Active'
                              ? 'bg-red-50 text-red-600'
                              : fits
                              ? 'bg-green-50 text-green-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {h.status !== 'Active' ? h.status : fits ? 'Eligible' : 'Insufficient'}
                        </span>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setMigrateTarget(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={migrating || !destHostId} className="btn-primary">
                <ArrowLeftRight className="w-4 h-4" />
                {migrating ? 'Migrating...' : 'Migrate Live'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
