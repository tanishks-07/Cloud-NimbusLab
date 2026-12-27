import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Server,
  Monitor,
  PlayCircle,
  PauseCircle,
  Cpu,
  HardDrive,
  ReceiptIndianRupee,
  RefreshCw,
  ArrowUpRight,
  Users,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  Legend,
} from 'recharts';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { KpiCard, StatusBadge, ProgressBar, PageSkeleton } from '../components/UI';
import { formatINR, formatTimeAgo } from '../utils/format';

export default function DashboardPage() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await api.get('/api/dashboard/summary');
      setData(res.data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(() => loadDashboard(false), 30000);
    return () => clearInterval(timer);
  }, [loadDashboard]);

  if (loading) return <PageSkeleton />;
  if (!data) return null;

  const { kpis, vmStatusDistribution, recentEvents, recentVms, placementPolicy } = data;
  const hostChartData = (data.hosts || []).map((h) => ({
    name: h.hostId,
    CPU: h.cpuUtilisationPct,
    RAM: h.ramUtilisationPct,
    allocatedVcpu: h.allocatedVcpu,
    usedRamGB: h.usedRamGB,
  }));

  const pieData = (vmStatusDistribution || []).filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            {isAdmin ? 'Infrastructure Command Center' : `${user?.tenant?.name || 'Tenant'} Dashboard`}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isAdmin
              ? `Live cluster telemetry across ${kpis.totalHosts} physical hosts • Active placement: ${placementPolicy}`
              : `Your isolated cloud workspace • Placement policy: ${placementPolicy}`}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => loadDashboard(true)}
            disabled={refreshing}
            className="btn-secondary !py-2"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button onClick={() => navigate('/provision')} className="btn-primary !py-2">
            Provision VM
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      {isAdmin ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          <KpiCard
            title="Physical Hosts"
            value={kpis.totalHosts}
            subtitle={`${kpis.activeHosts} Active • ${kpis.poweredOffHosts} Off`}
            icon={Server}
            accent="blue"
            onClick={() => navigate('/hosts')}
          />
          <KpiCard
            title="Virtual Machines"
            value={kpis.totalVms}
            subtitle={`${kpis.runningVms} Run • ${kpis.stoppedVms} Stop • ${kpis.terminatedVms} Term`}
            icon={Monitor}
            accent="sky"
            onClick={() => navigate('/vms')}
          />
          <KpiCard
            title="Running VMs"
            value={kpis.runningVms}
            subtitle="Actively metered"
            icon={PlayCircle}
            accent="green"
            onClick={() => navigate('/vms')}
          />
          <KpiCard
            title="Stopped VMs"
            value={kpis.stoppedVms}
            subtitle="Billing paused"
            icon={PauseCircle}
            accent="amber"
            onClick={() => navigate('/vms')}
          />
          <KpiCard
            title="Est. Total Billing"
            value={formatINR(kpis.estimatedTotalBilling)}
            subtitle={`CPU ${formatINR(kpis.cpuCharges)} • RAM ${formatINR(kpis.ramCharges)}`}
            icon={ReceiptIndianRupee}
            accent="blue"
            onClick={() => navigate('/billing')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard title="My VMs" value={kpis.totalVms} subtitle={`${kpis.terminatedVms} terminated`} icon={Monitor} accent="blue" onClick={() => navigate('/vms')} />
          <KpiCard title="Running VMs" value={kpis.runningVms} subtitle="Actively billed" icon={PlayCircle} accent="green" onClick={() => navigate('/vms')} />
          <KpiCard title="Allocated Resources" value={`${kpis.allocatedVcpu} vCPU`} subtitle={`${kpis.usedRamGB} GB RAM in use`} icon={Cpu} accent="sky" />
          <KpiCard title="Estimated Bill" value={formatINR(kpis.estimatedTotalBilling)} subtitle={`CPU ${formatINR(kpis.cpuCharges)} • RAM ${formatINR(kpis.ramCharges)}`} icon={ReceiptIndianRupee} accent="amber" onClick={() => navigate('/billing')} />
        </div>
      )}

      {/* Admin Cluster Resource Bars */}
      {isAdmin && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="arctic-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 flex items-center justify-center">
                  <Cpu className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-blue-950 dark:text-white">Overall CPU Utilisation</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {kpis.allocatedVcpu} / {kpis.totalVcpu} vCPU (1.5x overcommit enabled)
                  </p>
                </div>
              </div>
              <span className="text-xl font-extrabold text-blue-600 dark:text-blue-400">{kpis.overallCpuPct}%</span>
            </div>
            <ProgressBar value={kpis.overallCpuPct} color="auto" height="h-3" />
          </div>

          <div className="arctic-card p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950 text-sky-600 flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-blue-950 dark:text-white">Overall RAM Utilisation</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {kpis.usedRamGB} / {kpis.totalRamGB} GB RAM (no overcommit)
                  </p>
                </div>
              </div>
              <span className="text-xl font-extrabold text-sky-600 dark:text-sky-400">{kpis.overallRamPct}%</span>
            </div>
            <ProgressBar value={kpis.overallRamPct} color="sky" height="h-3" />
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {isAdmin ? (
          <div className="arctic-card p-5 lg:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-blue-950 dark:text-white">Host-Wise Resource Allocation (%)</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Live vCPU & RAM utilisation per physical server</p>
              </div>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hostChartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    formatter={(value, name) => [`${value}%`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="CPU" name="CPU Utilisation %" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  <Bar dataKey="RAM" name="RAM Utilisation %" fill="#0EA5E9" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="arctic-card p-5 lg:col-span-2">
            <h3 className="text-base font-bold text-blue-950 dark:text-white mb-1">Recent Virtual Machines</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Quick glance at your latest instances</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 pr-4">VM Name</th>
                    <th className="py-2.5 pr-4">Specs</th>
                    <th className="py-2.5 pr-4">OS Image</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Usage Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentVms.map((vm) => (
                    <tr key={vm._id} className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4 font-semibold text-blue-950 dark:text-white">{vm.name}</td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{vm.vcpu} vCPU • {vm.ramGB} GB</td>
                      <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{vm.osImage}</td>
                      <td className="py-3 pr-4"><StatusBadge status={vm.status} /></td>
                      <td className="py-3 text-right font-mono font-semibold">{formatINR(vm.usage?.totalCost)}</td>
                    </tr>
                  ))}
                  {recentVms.length === 0 && (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-400">No VMs provisioned yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VM Status Distribution Pie */}
        <div className="arctic-card p-5">
          <h3 className="text-base font-bold text-blue-950 dark:text-white">VM Status Distribution</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">Breakdown across lifecycle states</p>
          <div className="h-52">
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">No VMs yet</div>
            )}
          </div>
        </div>
      </div>

      {/* Historical Chart + Host Health (Admin only) */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="arctic-card p-5 lg:col-span-2">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-blue-950 dark:text-white">Historical Cluster Utilisation</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Persisted snapshots from MongoDB</p>
              </div>
              <button onClick={() => navigate('/utilisation')} className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1">
                Heatmap <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.historicalUtilisation || []}>
                  <defs>
                    <linearGradient id="cpuFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="ramFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="cpuPct" name="CPU %" stroke="#2563EB" strokeWidth={2} fill="url(#cpuFill)" />
                  <Area type="monotone" dataKey="ramPct" name="RAM %" stroke="#0EA5E9" strokeWidth={2} fill="url(#ramFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="arctic-card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-blue-950 dark:text-white">Host Health Overview</h3>
              <button onClick={() => navigate('/hosts')} className="text-xs font-semibold text-blue-600 hover:underline">Manage</button>
            </div>
            <div className="space-y-4">
              {(data.hosts || []).map((h) => (
                <div key={h._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold font-mono text-blue-950 dark:text-white">{h.hostId}</span>
                    <StatusBadge status={h.status} />
                  </div>
                  <ProgressBar value={h.cpuUtilisationPct} label="CPU" rightText={`${h.allocatedVcpu}/${h.virtualCpuCapacity} vCPU`} color="auto" height="h-1.5" />
                  <ProgressBar value={h.ramUtilisationPct} label="RAM" rightText={`${h.usedRamGB}/${h.totalRamGB} GB`} color="sky" height="h-1.5" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Recent Events & Tenant Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="arctic-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-bold text-blue-950 dark:text-white">Recent Infrastructure Events</h3>
            </div>
            <button onClick={() => navigate('/events')} className="text-xs font-semibold text-blue-600 hover:underline">View all</button>
          </div>
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {(recentEvents || []).map((evt) => (
              <div key={evt._id} className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-100/70 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                    {evt.eventType}
                  </span>
                  <span className="text-[11px] text-slate-400">{formatTimeAgo(evt.timestamp)}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{evt.details}</p>
              </div>
            ))}
            {(!recentEvents || recentEvents.length === 0) && (
              <p className="text-sm text-slate-400 text-center py-8">No events recorded yet.</p>
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="arctic-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-600" />
                <h3 className="text-base font-bold text-blue-950 dark:text-white">Tenant Overview</h3>
              </div>
              <button onClick={() => navigate('/tenants')} className="text-xs font-semibold text-blue-600 hover:underline">View all</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2 pr-3">Tenant</th>
                    <th className="py-2 pr-3">Dept</th>
                    <th className="py-2 pr-3">VMs</th>
                    <th className="py-2 text-right">Est. Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data.tenants || []).map((t) => (
                    <tr key={t._id} className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-blue-950 dark:text-white">{t.name}</p>
                        <p className="text-[11px] font-mono text-slate-400">{t.tenantId}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{t.department}</td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{t.runningVms} / {t.totalVms}</td>
                      <td className="py-2.5 text-right font-mono font-semibold text-blue-700 dark:text-blue-400">
                        {formatINR(t.totalCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
