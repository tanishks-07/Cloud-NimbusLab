import { useCallback, useEffect, useState } from 'react';
import { Zap, PlusCircle, Play, Trash2, Clock, Pause } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../context/ToastContext';
import { Modal, ProgressBar, PageSkeleton, EmptyState } from '../components/UI';
import { formatTimeAgo } from '../utils/format';

export default function AutoScalingPage() {
  const toast = useToast();
  const [groups, setGroups] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState(null);
  const [simCpuMap, setSimCpuMap] = useState({});

  const [form, setForm] = useState({
    name: '',
    tenantId: '',
    namePrefix: 'autoscale-node',
    vcpu: 2,
    ramGB: 4,
    osImage: 'Ubuntu 24.04 LTS',
    cpuThresholdPct: 70,
    maxVmCount: 4,
    cooldownSeconds: 60,
  });

  const loadData = useCallback(async () => {
    try {
      const [asgRes, tenRes, setRes] = await Promise.all([
        api.get('/api/autoscaling'),
        api.get('/api/tenants'),
        api.get('/api/settings'),
      ]);
      setGroups(asgRes.data.groups || []);
      setTenants(tenRes.data.tenants || []);
      setImages(setRes.data.systemConfig?.osImages || []);
      setForm((prev) => ({
        ...prev,
        tenantId: prev.tenantId || tenRes.data.tenants?.[0]?._id || '',
        osImage: prev.osImage || setRes.data.systemConfig?.osImages?.[0]?.name || 'Ubuntu 24.04 LTS',
      }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/autoscaling', {
        name: form.name,
        tenantId: form.tenantId,
        template: {
          namePrefix: form.namePrefix,
          vcpu: Number(form.vcpu),
          ramGB: Number(form.ramGB),
          osImage: form.osImage,
        },
        cpuThresholdPct: Number(form.cpuThresholdPct),
        maxVmCount: Number(form.maxVmCount),
        cooldownSeconds: Number(form.cooldownSeconds),
      });
      toast.success(`Auto-scaling group "${form.name}" created.`);
      setShowCreate(false);
      setForm((p) => ({ ...p, name: '' }));
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleEvaluate = async (group) => {
    setEvaluatingId(group._id);
    try {
      const simVal = simCpuMap[group._id];
      const payload = simVal !== undefined && simVal !== '' ? { simulatedCpuPct: Number(simVal) } : {};
      const { data } = await api.post(`/api/autoscaling/${group._id}/evaluate`, payload);
      if (data.scaled) {
        toast.success(`Scaled UP! Provisioned ${data.createdVm.vmId} on ${data.createdVm.hostId}.`);
      } else {
        toast.info(data.reason || 'No scaling action required.');
      }
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleToggleEnabled = async (group) => {
    try {
      await api.patch(`/api/autoscaling/${group._id}`, { enabled: !group.enabled });
      toast.success(`Group "${group.name}" ${group.enabled ? 'paused' : 'enabled'}.`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (group) => {
    try {
      await api.delete(`/api/autoscaling/${group._id}`);
      toast.success(`Deleted group "${group.name}".`);
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Auto-Scaling Groups
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Automatically provision VMs from templates when CPU exceeds threshold, protected by max count & cooldown.
          </p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary !py-2">
          <PlusCircle className="w-4 h-4" />
          New Scaling Group
        </button>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          icon={Zap}
          title="No auto-scaling groups configured"
          description="Create a group with a VM template, CPU threshold, max count, and cooldown window."
          action={<button onClick={() => setShowCreate(true)} className="btn-primary">Create Group</button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {groups.map((g) => (
            <div key={g._id} className="arctic-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-blue-950 dark:text-white">{g.name}</h2>
                    <p className="text-xs text-slate-500 font-mono">{g.groupId} • {g.tenant?.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleToggleEnabled(g)}
                    className="btn-secondary !p-2"
                    title={g.enabled ? 'Pause group' : 'Enable group'}
                  >
                    {g.enabled ? <Pause className="w-4 h-4 text-amber-600" /> : <Play className="w-4 h-4 text-green-600" />}
                  </button>
                  <button onClick={() => handleDelete(g)} className="btn-secondary !p-2" title="Delete group">
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-slate-500">Threshold</p>
                  <p className="font-bold text-blue-950 dark:text-white mt-0.5">&gt; {g.cpuThresholdPct}% CPU</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-slate-500">Instances</p>
                  <p className="font-bold text-blue-950 dark:text-white mt-0.5">{g.activeVmCount} / {g.maxVmCount}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-slate-500">Cooldown</p>
                  <p className="font-bold text-blue-950 dark:text-white mt-0.5">{g.cooldownSeconds}s</p>
                </div>
              </div>

              <ProgressBar
                value={g.currentCpuPct}
                label="Observed Avg Host CPU"
                rightText={`${g.currentCpuPct}% (trigger: ${g.cpuThresholdPct}%)`}
                color="auto"
              />

              <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 text-xs text-slate-600 dark:text-slate-300">
                <strong>Template:</strong> {g.template.namePrefix}-* • {g.template.vcpu} vCPU • {g.template.ramGB} GB RAM • {g.template.osImage}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="Optional test CPU %"
                  value={simCpuMap[g._id] ?? ''}
                  onChange={(e) => setSimCpuMap((p) => ({ ...p, [g._id]: e.target.value }))}
                  className="input-field !py-2 sm:w-44 text-xs"
                />
                <button
                  onClick={() => handleEvaluate(g)}
                  disabled={evaluatingId === g._id}
                  className="btn-primary !py-2 text-xs flex-1"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {evaluatingId === g._id ? 'Evaluating...' : 'Evaluate & Scale'}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {g.cooldownRemainingSeconds > 0
                    ? `Cooldown active: ${g.cooldownRemainingSeconds}s left`
                    : `Last scaled: ${g.lastScaledAt ? formatTimeAgo(g.lastScaledAt) : 'Never'}`}
                </span>
                <span>Total scale-ups: {g.totalScaleEvents}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Auto-Scaling Group">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Group Name</label>
              <input type="text" required value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="AI Worker Pool" className="input-field" />
            </div>
            <div>
              <label className="label-text">Tenant</label>
              <select value={form.tenantId} onChange={(e) => setForm((p) => ({ ...p, tenantId: e.target.value }))} className="input-field">
                {tenants.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">VM Name Prefix</label>
              <input type="text" required value={form.namePrefix} onChange={(e) => setForm((p) => ({ ...p, namePrefix: e.target.value }))} className="input-field" />
            </div>
            <div>
              <label className="label-text">OS Image</label>
              <select value={form.osImage} onChange={(e) => setForm((p) => ({ ...p, osImage: e.target.value }))} className="input-field">
                {images.map((img) => <option key={img.id} value={img.name}>{img.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Template vCPU</label>
              <input type="number" min={1} max={24} value={form.vcpu} onChange={(e) => setForm((p) => ({ ...p, vcpu: e.target.value }))} className="input-field" />
            </div>
            <div>
              <label className="label-text">Template RAM (GB)</label>
              <input type="number" min={1} max={32} value={form.ramGB} onChange={(e) => setForm((p) => ({ ...p, ramGB: e.target.value }))} className="input-field" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-text">CPU Threshold %</label>
              <input type="number" min={10} max={100} value={form.cpuThresholdPct} onChange={(e) => setForm((p) => ({ ...p, cpuThresholdPct: e.target.value }))} className="input-field" />
            </div>
            <div>
              <label className="label-text">Max VMs</label>
              <input type="number" min={1} max={20} value={form.maxVmCount} onChange={(e) => setForm((p) => ({ ...p, maxVmCount: e.target.value }))} className="input-field" />
            </div>
            <div>
              <label className="label-text">Cooldown (s)</label>
              <input type="number" min={10} max={3600} value={form.cooldownSeconds} onChange={(e) => setForm((p) => ({ ...p, cooldownSeconds: e.target.value }))} className="input-field" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Group</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
