import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search, RefreshCw } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../context/ToastContext';
import { PageSkeleton, EmptyState } from '../components/UI';
import { formatDateTime } from '../utils/format';

const EVENT_TYPES = [
  'ALL',
  'VM_CREATED',
  'VM_STARTED',
  'VM_STOPPED',
  'VM_TERMINATED',
  'VM_MIGRATED',
  'PLACEMENT_FAILED',
  'MIGRATION_FAILED',
  'START_FAILED',
  'CONSOLIDATION_RUN',
  'HOST_POWERED_OFF',
  'HOST_POWERED_ON',
  'AUTO_SCALE_UP',
  'AUTO_SCALE_SKIPPED',
  'POLICY_CHANGED',
];

function badgeStyle(type) {
  if (type.includes('FAILED')) return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-800';
  if (type.includes('MIGRATED') || type.includes('CONSOLIDATION') || type.includes('AUTO_SCALE_UP')) {
    return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-400 dark:border-sky-800';
  }
  if (type.includes('STOPPED') || type.includes('POWERED_OFF') || type.includes('SKIPPED')) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-400 dark:border-amber-800';
  }
  if (type.includes('CREATED') || type.includes('STARTED') || type.includes('POWERED_ON')) {
    return 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-800';
  }
  return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
}

export default function EventsPage() {
  const toast = useToast();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('ALL');

  const loadEvents = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (eventType !== 'ALL') params.set('eventType', eventType);
      if (search.trim()) params.set('search', search.trim());
      const { data } = await api.get(`/api/events?${params.toString()}`);
      setEvents(data.events || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [eventType, search, toast]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-blue-950 dark:text-white">
            Infrastructure Event Logs
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Immutable audit trail of provisioning, lifecycle, migration, consolidation, and auto-scaling events.
          </p>
        </div>
        <button onClick={loadEvents} className="btn-secondary !py-2">
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      <div className="arctic-card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search event ID, VM, or details..."
            className="input-field !pl-10"
          />
        </div>
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="input-field sm:w-64"
        >
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === 'ALL' ? 'All Event Types' : t}
            </option>
          ))}
        </select>
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No matching events"
          description="Try clearing your search or selecting a different event filter."
        />
      ) : (
        <div className="arctic-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <tr className="text-left text-xs uppercase text-slate-500">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Event ID</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">VM</th>
                  <th className="py-3 px-4">Hosts</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {events.map((e) => (
                  <tr key={e._id} className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-500">
                      {formatDateTime(e.timestamp)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-400">
                      {e.eventId}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold border ${badgeStyle(e.eventType)}`}>
                        {e.eventType}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      {e.vmId ? (
                        <div>
                          <p className="font-semibold text-blue-950 dark:text-white">{e.vmName || e.vmId}</p>
                          <p className="font-mono text-slate-400">{e.vmId}</p>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-blue-700 dark:text-blue-400">
                      {e.sourceHostId && e.destinationHostId
                        ? `${e.sourceHostId} → ${e.destinationHostId}`
                        : e.destinationHostId || e.sourceHostId || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-md">
                      {e.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
