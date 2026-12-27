import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cpu, HardDrive, Server, Rocket, Info, CheckCircle2 } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageSkeleton } from '../components/UI';
import { formatINR } from '../utils/format';

export default function ProvisionVMPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [settings, setSettings] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    tenantId: '',
    vcpu: 2,
    ramGB: 4,
    osImage: 'Ubuntu 24.04 LTS',
    placementPolicy: '',
  });

  useEffect(() => {
    async function load() {
      try {
        const reqs = [api.get('/api/settings')];
        if (isAdmin) {
          reqs.push(api.get('/api/tenants'));
          reqs.push(api.get('/api/hosts'));
        }
        const [setRes, tenRes, hostRes] = await Promise.all(reqs);
        setSettings(setRes.data);
        setForm((prev) => ({
          ...prev,
          placementPolicy: setRes.data.placementPolicy || 'Best-Fit',
          osImage: setRes.data.systemConfig?.osImages?.[0]?.name || 'Ubuntu 24.04 LTS',
          tenantId: tenRes?.data?.tenants?.[0]?._id || '',
        }));
        if (tenRes) setTenants(tenRes.data.tenants || []);
        if (hostRes) setHosts(hostRes.data.hosts || []);
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isAdmin, toast]);

  if (loading) return <PageSkeleton />;

  const sysCfg = settings?.systemConfig;
  const maxVcpu = sysCfg?.host?.virtualCpuCapacity || 24;
  const maxRam = sysCfg?.host?.ramGB || 32;
  const cpuRate = sysCfg?.billing?.cpuRatePerVcpuHour || 3;
  const ramRate = sysCfg?.billing?.ramRatePerGbHour || 0.5;
  const images = sysCfg?.osImages || [];

  const hourlyEstimate = Number(form.vcpu) * cpuRate + Number(form.ramGB) * ramRate;
  const dailyEstimate = hourlyEstimate * 24;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name: form.name,
        vcpu: Number(form.vcpu),
        ramGB: Number(form.ramGB),
        osImage: form.osImage,
        ...(isAdmin ? { tenantId: form.tenantId, placementPolicy: form.placementPolicy } : {}),
      };
      const { data } = await api.post('/api/vms', payload);
      toast.success(`VM "${data.vm.name}" placed on ${data.vm.hostId} using ${data.vm.placementPolicyUsed}!`);
      navigate('/vms');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
          Provision Virtual Machine
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Configure compute specs, choose an OS image, and let the scheduler place your VM automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <form onSubmit={handleSubmit} className="arctic-card p-6 lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label-text" htmlFor="vmName">VM Name</label>
              <input
                id="vmName"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. ml-notebook-01"
                className="input-field"
              />
            </div>

            {isAdmin && (
              <div>
                <label className="label-text" htmlFor="tenantSelect">Target Tenant</label>
                <select
                  id="tenantSelect"
                  required
                  value={form.tenantId}
                  onChange={(e) => setForm((p) => ({ ...p, tenantId: e.target.value }))}
                  className="input-field"
                >
                  {tenants.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* vCPU & RAM sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-slate-800/50 border border-blue-100 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-blue-950 dark:text-white flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-blue-600" /> Virtual CPU
                </label>
                <span className="text-lg font-extrabold text-blue-600 dark:text-blue-400">{form.vcpu} vCPU</span>
              </div>
              <input
                type="range"
                min={1}
                max={maxVcpu}
                step={1}
                value={form.vcpu}
                onChange={(e) => setForm((p) => ({ ...p, vcpu: Number(e.target.value) }))}
                className="w-full accent-blue-600"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>1 vCPU</span>
                <span>Host max: {maxVcpu} vCPU</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-sky-50/50 dark:bg-slate-800/50 border border-sky-100 dark:border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-blue-950 dark:text-white flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-sky-600" /> Memory (RAM)
                </label>
                <span className="text-lg font-extrabold text-sky-600 dark:text-sky-400">{form.ramGB} GB</span>
              </div>
              <input
                type="range"
                min={1}
                max={maxRam}
                step={1}
                value={form.ramGB}
                onChange={(e) => setForm((p) => ({ ...p, ramGB: Number(e.target.value) }))}
                className="w-full accent-sky-500"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>1 GB</span>
                <span>Host max: {maxRam} GB (no overcommit)</span>
              </div>
            </div>
          </div>

          {/* OS Image Cards */}
          <div>
            <label className="label-text mb-2.5">Operating System Image</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {images.map((img) => {
                const selected = form.osImage === img.name;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, osImage: img.name }))}
                    className={`p-4 rounded-xl border text-left transition-all relative ${
                      selected
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/50 ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 absolute top-3.5 right-3.5" />
                    )}
                    <p className="text-sm font-bold text-blue-950 dark:text-white pr-6">{img.name}</p>
                    <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5">
                      {img.vendor} • {img.family} • {img.architecture}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                      {img.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Admin placement override */}
          {isAdmin && (
            <div>
              <label className="label-text">Placement Algorithm</label>
              <div className="grid grid-cols-2 gap-3 mt-1.5">
                {['Best-Fit', 'First-Fit'].map((pol) => (
                  <button
                    key={pol}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, placementPolicy: pol }))}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      form.placementPolicy === pol
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <p className="text-sm font-bold text-blue-950 dark:text-white">{pol}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {pol === 'Best-Fit'
                        ? 'Tightest remaining capacity after placement.'
                        : 'First eligible active host in order.'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => navigate('/vms')} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              <Rocket className="w-4 h-4" />
              {submitting ? 'Provisioning...' : 'Deploy Virtual Machine'}
            </button>
          </div>
        </form>

        {/* Right Summary Column */}
        <div className="space-y-4">
          <div className="arctic-card p-5 space-y-4">
            <h3 className="text-base font-bold text-blue-950 dark:text-white">Cost Estimate</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">CPU ({form.vcpu} × ₹{cpuRate}/hr)</span>
                <span className="font-mono font-semibold">{formatINR(form.vcpu * cpuRate)}/hr</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">RAM ({form.ramGB} × ₹{ramRate}/hr)</span>
                <span className="font-mono font-semibold">{formatINR(form.ramGB * ramRate)}/hr</span>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 flex justify-between items-baseline">
                <span className="font-bold text-blue-950 dark:text-white">Hourly Rate</span>
                <span className="text-xl font-extrabold font-mono text-blue-600 dark:text-blue-400">
                  {formatINR(hourlyEstimate)}/hr
                </span>
              </div>
              <p className="text-xs text-slate-400 text-right">
                ~{formatINR(dailyEstimate)} per 24 running hours
              </p>
            </div>
            <div className="flex items-start gap-2 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 text-xs text-blue-800 dark:text-blue-300">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Metering runs only while the VM is in the Running state. Stopped periods are never billed.</span>
            </div>
          </div>

          {isAdmin && hosts.length > 0 && (
            <div className="arctic-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-blue-950 dark:text-white flex items-center gap-2">
                <Server className="w-4 h-4 text-blue-600" />
                Live Host Availability
              </h3>
              <div className="space-y-2">
                {hosts.map((h) => {
                  const fits = h.status === 'Active' && h.availableVcpu >= form.vcpu && h.availableRamGB >= form.ramGB;
                  return (
                    <div
                      key={h.hostId}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800"
                    >
                      <div>
                        <p className="font-bold font-mono text-blue-950 dark:text-white">{h.hostId}</p>
                        <p className="text-slate-500">{h.availableVcpu} vCPU • {h.availableRamGB} GB free</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          h.status !== 'Active'
                            ? 'bg-red-50 text-red-600'
                            : fits
                            ? 'bg-green-50 text-green-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {h.status !== 'Active' ? 'Off' : fits ? 'Fits' : 'Full'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
