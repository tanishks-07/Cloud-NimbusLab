import { useCallback, useEffect, useState } from 'react';
import { Users, PlusCircle, Building2, Mail } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../context/ToastContext';
import { StatusBadge, Modal, PageSkeleton } from '../components/UI';
import { formatINR } from '../utils/format';

export default function TenantsPage() {
  const toast = useToast();
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', department: 'CSE', contactEmail: '' });

  const loadTenants = useCallback(async () => {
    try {
      const { data } = await api.get('/api/tenants');
      setTenants(data.tenants || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/tenants', form);
      toast.success(`Tenant "${form.name}" created.`);
      setForm({ name: '', department: 'CSE', contactEmail: '' });
      setShowCreate(false);
      await loadTenants();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Tenants & Workspaces
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Isolated department labs and student project teams sharing the ABES cluster.
          </p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn-primary !py-2">
          <PlusCircle className="w-4 h-4" />
          Add Tenant
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {tenants.map((t) => (
          <div key={t._id} className="arctic-card-interactive p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-blue-950 dark:text-white">{t.name}</h2>
                  <p className="text-xs font-mono text-slate-400">{t.tenantId}</p>
                </div>
              </div>
              <StatusBadge status={t.status} />
            </div>

            <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <p className="flex items-center gap-2"><Building2 className="w-3.5 h-3.5 text-slate-400" /> {t.department}</p>
              <p className="flex items-center gap-2 truncate"><Mail className="w-3.5 h-3.5 text-slate-400" /> {t.contactEmail}</p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
              <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-[11px] text-slate-500">VMs (Run)</p>
                <p className="font-bold text-blue-950 dark:text-white">{t.vmCounts?.running || 0}/{t.vmCounts?.total || 0}</p>
              </div>
              <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                <p className="text-[11px] text-slate-500">Active Spec</p>
                <p className="font-bold text-blue-950 dark:text-white">{t.allocatedVcpu}c/{t.usedRamGB}G</p>
              </div>
              <div className="p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/40">
                <p className="text-[11px] text-blue-600 dark:text-blue-400">Est. Bill</p>
                <p className="font-bold font-mono text-blue-700 dark:text-blue-300">{formatINR(t.estimatedBill)}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create New Tenant">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label-text">Tenant / Lab Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Cybersecurity Lab"
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Department</label>
            <input
              type="text"
              required
              value={form.department}
              onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Contact Email</label>
            <input
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
              placeholder="cyber.lab@abes.ac.in"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Creating...' : 'Create Tenant'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
