import { useCallback, useEffect, useState } from 'react';
import { Activity, Camera, RefreshCw } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import api from '../api/client';
import { useToast } from '../context/ToastContext';
import { PageSkeleton } from '../components/UI';

function heatColor(pct) {
  if (pct === 0) return 'bg-slate-100 dark:bg-slate-800 text-slate-400';
  if (pct < 25) return 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300';
  if (pct < 50) return 'bg-sky-200 text-sky-900 dark:bg-sky-900/70 dark:text-sky-200';
  if (pct < 75) return 'bg-blue-500 text-white';
  if (pct < 90) return 'bg-amber-500 text-white';
  return 'bg-red-500 text-white';
}

export default function UtilisationPage() {
  const toast = useToast();
  const [snapshots, setSnapshots] = useState([]);
  const [metric, setMetric] = useState('cpu');
  const [hostFilter, setHostFilter] = useState('ALL');
  const [range, setRange] = useState('24h');
  const [loading, setLoading] = useState(true);
  const [capturing, setCapturing] = useState(false);

  const loadSnapshots = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/utilisation?hostId=${hostFilter}&range=${range}`);
      setSnapshots(data.snapshots || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [hostFilter, range, toast]);

  useEffect(() => {
    loadSnapshots();
  }, [loadSnapshots]);

  const handleCapture = async () => {
    setCapturing(true);
    try {
      await api.post('/api/utilisation/snapshot');
      toast.success('Fresh host utilisation snapshot captured.');
      await loadSnapshots();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCapturing(false);
    }
  };

  if (loading) return <PageSkeleton />;

  // Build heatmap rows grouped by hostId
  const hostIds = ['HOST-01', 'HOST-02', 'HOST-03', 'HOST-04'].filter(
    (id) => hostFilter === 'ALL' || id === hostFilter
  );

  const heatmapByHost = {};
  for (const id of hostIds) {
    heatmapByHost[id] = snapshots.filter((s) => s.hostId === id).slice(-16);
  }

  // Build trend line chart data keyed by minute timestamp
  const lineMap = new Map();
  for (const s of snapshots) {
    const key = new Date(s.timestamp).toISOString().slice(0, 16);
    if (!lineMap.has(key)) {
      lineMap.set(key, {
        time: new Date(s.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      });
    }
    const row = lineMap.get(key);
    row[s.hostId] = metric === 'cpu' ? s.cpuUtilisationPct : s.ramUtilisationPct;
  }
  const lineData = [...lineMap.values()].slice(-24);

  const lineColors = {
    'HOST-01': '#2563EB',
    'HOST-02': '#0EA5E9',
    'HOST-03': '#16A34A',
    'HOST-04': '#D97706',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Utilisation Heatmap & History
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Real persisted CPU & RAM snapshots across all 4 physical hosts from MongoDB.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {['cpu', 'ram'].map((m) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase ${
                  metric === m ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs' : 'text-slate-500'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <select value={hostFilter} onChange={(e) => setHostFilter(e.target.value)} className="input-field !py-2 w-auto text-xs">
            <option value="ALL">All Hosts</option>
            <option value="HOST-01">HOST-01</option>
            <option value="HOST-02">HOST-02</option>
            <option value="HOST-03">HOST-03</option>
            <option value="HOST-04">HOST-04</option>
          </select>
          <select value={range} onChange={(e) => setRange(e.target.value)} className="input-field !py-2 w-auto text-xs">
            <option value="1h">Last 1h</option>
            <option value="6h">Last 6h</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
          </select>
          <button onClick={loadSnapshots} className="btn-secondary !py-2">
            <RefreshCw className="w-4 h-4" />
          </button>
          <button onClick={handleCapture} disabled={capturing} className="btn-primary !py-2">
            <Camera className="w-4 h-4" />
            {capturing ? 'Saving...' : 'Capture Snapshot'}
          </button>
        </div>
      </div>

      {/* Heatmap Matrix */}
      <div className="arctic-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-bold text-blue-950 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            {metric.toUpperCase()} Utilisation Intensity Matrix (Latest 16 Snapshots)
          </h3>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>0%</span>
            <span className="w-4 h-3 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200" />
            <span className="w-4 h-3 rounded bg-blue-100" />
            <span className="w-4 h-3 rounded bg-sky-200" />
            <span className="w-4 h-3 rounded bg-blue-500" />
            <span className="w-4 h-3 rounded bg-amber-500" />
            <span className="w-4 h-3 rounded bg-red-500" />
            <span>100%</span>
          </div>
        </div>

        <div className="space-y-3 overflow-x-auto pb-2">
          {hostIds.map((id) => {
            const cells = heatmapByHost[id] || [];
            return (
              <div key={id} className="flex items-center gap-3 min-w-[600px]">
                <span className="w-20 text-xs font-mono font-bold text-blue-950 dark:text-white shrink-0">{id}</span>
                <div className="flex-1 grid grid-cols-16 gap-1.5" style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}>
                  {cells.map((s) => {
                    const pct = metric === 'cpu' ? s.cpuUtilisationPct : s.ramUtilisationPct;
                    const ts = new Date(s.timestamp).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' });
                    return (
                      <div
                        key={s._id}
                        title={`${id} @ ${ts} — CPU: ${s.cpuUtilisationPct}% | RAM: ${s.ramUtilisationPct}% | Status: ${s.hostStatus}`}
                        className={`h-10 rounded-lg flex items-center justify-center text-[10px] font-bold transition-transform hover:scale-105 cursor-default ${heatColor(pct)}`}
                      >
                        {Math.round(pct)}%
                      </div>
                    );
                  })}
                  {cells.length === 0 && (
                    <span className="col-span-16 text-xs text-slate-400 italic py-2">No snapshots yet for this range.</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Host Trend Chart */}
      <div className="arctic-card p-6">
        <h3 className="text-base font-bold text-blue-950 dark:text-white mb-1">
          Historical {metric.toUpperCase()} Trend by Host (%)
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Showing up to 24 most recent snapshot buckets</p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={lineData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              {hostIds.map((id) => (
                <Line
                  key={id}
                  type="monotone"
                  dataKey={id}
                  stroke={lineColors[id]}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
