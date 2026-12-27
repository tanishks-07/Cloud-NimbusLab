import { useCallback, useEffect, useState } from 'react';
import { ReceiptIndianRupee, Cpu, HardDrive, Clock, Download, RefreshCw } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { KpiCard, StatusBadge, PageSkeleton } from '../components/UI';
import { formatINR, formatHours, formatDateTime, exportToCsv } from '../utils/format';

export default function BillingPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [period, setPeriod] = useState('all');
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadBilling = useCallback(async () => {
    try {
      const qs = period === 'all' ? '' : `?period=${period}`;
      const [sumRes, histRes] = await Promise.all([
        api.get(`/api/billing/summary${qs}`),
        api.get('/api/billing/history'),
      ]);
      setSummary(sumRes.data);
      setHistory(histRes.data.events || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [period, toast]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  if (loading) return <PageSkeleton />;
  if (!summary) return null;

  const allVms = (summary.tenants || []).flatMap((t) =>
    (t.vms || []).map((v) => ({ ...v, tenantName: t.tenant.name, tenantId: t.tenant.tenantId }))
  );

  const tenantChart = (summary.tenants || []).map((t) => ({
    name: t.tenant.name.length > 16 ? `${t.tenant.name.slice(0, 14)}…` : t.tenant.name,
    CPU: Number(t.cpuCost.toFixed(2)),
    RAM: Number(t.ramCost.toFixed(2)),
  }));

  const handleExport = () => {
    const rows = allVms.map((v) => ({
      Tenant: v.tenantName,
      VM_ID: v.vmId,
      VM_Name: v.vmName,
      Status: v.status,
      vCPU: v.vcpu,
      RAM_GB: v.ramGB,
      Running_Hours: v.runningHours,
      CPU_Cost_INR: v.cpuCost,
      RAM_Cost_INR: v.ramCost,
      Total_Cost_INR: v.totalCost,
    }));
    exportToCsv(`nimbuslab-billing-${period}.csv`, rows);
    toast.success('Billing breakdown exported to CSV.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Usage-Based Billing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Rates: ₹{summary.rates.cpuPerVcpuHour}/vCPU-hr • ₹{summary.rates.ramPerGbHour}/GB-hr • Simulated billing only
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {[
              { id: 'all', label: 'All Time' },
              { id: '24h', label: '24h' },
              { id: '7d', label: '7d' },
              { id: '30d', label: '30d' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  period === p.id
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button onClick={loadBilling} className="btn-secondary !py-2">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button onClick={handleExport} className="btn-secondary !py-2" disabled={allVms.length === 0}>
            <Download className="w-4 h-4" />
            CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Estimated Charges"
          value={formatINR(summary.totals.totalCost)}
          subtitle="Billed strictly for Running intervals"
          icon={ReceiptIndianRupee}
          accent="blue"
        />
        <KpiCard
          title="CPU Charges"
          value={formatINR(summary.totals.cpuCost)}
          subtitle={`₹${summary.rates.cpuPerVcpuHour} per vCPU-hour`}
          icon={Cpu}
          accent="sky"
        />
        <KpiCard
          title="RAM Charges"
          value={formatINR(summary.totals.ramCost)}
          subtitle={`₹${summary.rates.ramPerGbHour} per GB-hour`}
          icon={HardDrive}
          accent="green"
        />
        <KpiCard
          title="Metered Runtime"
          value={formatHours(summary.totals.totalRunningHours)}
          subtitle="Stopped periods excluded"
          icon={Clock}
          accent="amber"
        />
      </div>

      {/* Tenant-wise Chart (Admin) */}
      {isAdmin && tenantChart.length > 0 && (
        <div className="arctic-card p-5">
          <h3 className="text-base font-bold text-blue-950 dark:text-white mb-1">Tenant-Wise Cost Breakdown (INR)</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">CPU vs RAM charges per tenant</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tenantChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip formatter={(val) => formatINR(val)} contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="CPU" stackId="a" fill="#2563EB" radius={[0, 0, 0, 0]} maxBarSize={48} />
                <Bar dataKey="RAM" stackId="a" fill="#0EA5E9" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* VM-Wise Usage Table */}
      <div className="arctic-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-blue-950 dark:text-white">VM-Wise Usage Breakdown</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Formula: (vCPU × Running Hours × ₹{summary.rates.cpuPerVcpuHour}) + (RAM GB × Running Hours × ₹{summary.rates.ramPerGbHour})
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
              <tr className="text-left text-xs uppercase text-slate-500">
                <th className="py-3 px-4">VM</th>
                {isAdmin && <th className="py-3 px-4">Tenant</th>}
                <th className="py-3 px-4">Specs</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Cycles</th>
                <th className="py-3 px-4">Running Time</th>
                <th className="py-3 px-4 text-right">CPU Cost</th>
                <th className="py-3 px-4 text-right">RAM Cost</th>
                <th className="py-3 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {allVms.map((v) => (
                <tr key={v.vmObjectId} className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <p className="font-bold text-blue-950 dark:text-white">{v.vmName}</p>
                    <p className="text-[11px] font-mono text-slate-400">{v.vmId}</p>
                  </td>
                  {isAdmin && <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{v.tenantName}</td>}
                  <td className="py-3 px-4 whitespace-nowrap">{v.vcpu} vCPU • {v.ramGB} GB</td>
                  <td className="py-3 px-4"><StatusBadge status={v.status} /></td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{v.runningCycles}</td>
                  <td className="py-3 px-4 whitespace-nowrap">{formatHours(v.runningHours)}</td>
                  <td className="py-3 px-4 text-right font-mono">{formatINR(v.cpuCost)}</td>
                  <td className="py-3 px-4 text-right font-mono">{formatINR(v.ramCost)}</td>
                  <td className="py-3 px-4 text-right font-mono font-bold text-blue-700 dark:text-blue-400">{formatINR(v.totalCost)}</td>
                </tr>
              ))}
              {allVms.length === 0 && (
                <tr><td colSpan={9} className="py-8 text-center text-slate-400">No metered VM usage yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Billing History */}
      <div className="arctic-card p-5">
        <h3 className="text-base font-bold text-blue-950 dark:text-white mb-3">Metering Event History</h3>
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {history.map((e) => (
            <div key={e._id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <span className="font-bold text-blue-700 dark:text-blue-400 mr-2">{e.eventType}</span>
                <span className="text-slate-700 dark:text-slate-300">{e.details}</span>
              </div>
              <span className="text-slate-400 whitespace-nowrap">{formatDateTime(e.timestamp)}</span>
            </div>
          ))}
          {history.length === 0 && <p className="text-sm text-slate-400 py-4 text-center">No metering events recorded yet.</p>}
        </div>
      </div>
    </div>
  );
}
