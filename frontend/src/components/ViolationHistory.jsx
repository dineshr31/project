import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  History,
  Filter,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Download,
  Activity,
  RotateCcw,
  BarChart3,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getViolationHistory } from '../api';

const PAGE_SIZE = 50;

const PRESETS = [
  { id: '1h', label: 'Last 1h', hours: 1 },
  { id: '24h', label: 'Last 24h', hours: 24 },
  { id: '7d', label: 'Last 7d', hours: 24 * 7 },
  { id: 'all', label: 'All Time', hours: null },
];

function toLocalDateTimeInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function ViolationHistory({ vehicles, geofences }) {
  const [vehicleId, setVehicleId] = useState('');
  const [geofenceId, setGeofenceId] = useState('');
  const [eventType, setEventType] = useState('');
  const [category, setCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activePreset, setActivePreset] = useState('all');
  const [page, setPage] = useState(0);

  const [violations, setViolations] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [queryTimeNs, setQueryTimeNs] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchHistory = useCallback(
    async (targetPage = page) => {
      setLoading(true);
      try {
        const params = {
          limit: PAGE_SIZE,
          offset: targetPage * PAGE_SIZE,
        };
        if (vehicleId) params.vehicle_id = vehicleId;
        if (geofenceId) params.geofence_id = geofenceId;
        if (eventType) params.event_type = eventType;
        if (category) params.category = category;
        if (startDate) params.start_date = new Date(startDate).toISOString();
        if (endDate) params.end_date = new Date(endDate).toISOString();

        const data = await getViolationHistory(params);
        setViolations(data.violations || []);
        setTotalCount(data.total_count || 0);
        if (data.time_ns) setQueryTimeNs(data.time_ns);
      } catch (err) {
        toast.error(err.message || 'Failed to load violation history');
      } finally {
        setLoading(false);
      }
    },
    [vehicleId, geofenceId, eventType, category, startDate, endDate, page]
  );

  useEffect(() => {
    fetchHistory(page);
  }, [fetchHistory, page]);

  const handlePreset = (preset) => {
    setActivePreset(preset.id);
    if (preset.hours === null) {
      setStartDate('');
      setEndDate('');
    } else {
      const now = new Date();
      const from = new Date(now.getTime() - preset.hours * 3600 * 1000);
      setStartDate(toLocalDateTimeInput(from));
      setEndDate(toLocalDateTimeInput(now));
    }
    setPage(0);
  };

  const handleReset = () => {
    setVehicleId('');
    setGeofenceId('');
    setEventType('');
    setCategory('');
    setStartDate('');
    setEndDate('');
    setActivePreset('all');
    setPage(0);
  };

  const handleApplyFilters = (e) => {
    e.preventDefault();
    if (page === 0) {
      fetchHistory(0);
    } else {
      setPage(0);
    }
  };

  const handleExportCsv = () => {
    if (violations.length === 0) return;
    const headers = [
      'id',
      'vehicle_id',
      'vehicle_number',
      'geofence_id',
      'geofence_name',
      'event_type',
      'latitude',
      'longitude',
      'timestamp',
    ];
    const rows = violations.map((v) => headers.map((h) => JSON.stringify(v[h] ?? '')).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geofence-violations-page-${page + 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const entryCount = violations.filter((v) => v.event_type === 'entry').length;
  const exitCount = violations.filter((v) => v.event_type === 'exit').length;
  const entryPct = violations.length > 0 ? Math.round((entryCount / violations.length) * 100) : 0;

  // Group events into 8 chronological buckets for pure-SVG mini bar chart
  const chartBuckets = useMemo(() => {
    if (violations.length === 0) return [];
    const buckets = Array.from({ length: 8 }, () => ({ entry: 0, exit: 0 }));
    const sorted = [...violations].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    const minT = new Date(sorted[0].timestamp).getTime();
    const maxT = new Date(sorted[sorted.length - 1].timestamp).getTime();
    const span = Math.max(1, maxT - minT);

    sorted.forEach((v) => {
      const idx = Math.min(7, Math.floor(((new Date(v.timestamp).getTime() - minT) / span) * 8));
      if (v.event_type === 'entry') buckets[idx].entry += 1;
      else buckets[idx].exit += 1;
    });
    const maxVal = Math.max(1, ...buckets.map((b) => b.entry + b.exit));
    return buckets.map((b) => ({ ...b, maxVal }));
  }, [violations]);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Pure-SVG Analytical Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200/80 p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Entry / Exit Split (Page)
            </span>
            <span className="text-xs font-mono text-gray-500">{violations.length} events</span>
          </div>
          <div className="my-3">
            <div className="h-3 w-full rounded-full bg-rose-100 overflow-hidden flex">
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${entryPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs mt-2">
              <span className="font-semibold text-emerald-700">
                Entries: {entryCount} ({entryPct}%)
              </span>
              <span className="font-semibold text-rose-700">
                Exits: {exitCount} ({violations.length > 0 ? 100 - entryPct : 0}%)
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200/80 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-indigo-600" />
              Event Activity Timeline (Current Page)
            </span>
            <span className="text-xs text-gray-400">
              Total Matching: <strong className="text-gray-700">{totalCount}</strong>
            </span>
          </div>
          {chartBuckets.length === 0 ? (
            <div className="h-16 flex items-center justify-center text-xs text-gray-400">
              No events to visualize
            </div>
          ) : (
            <svg viewBox="0 0 320 56" className="w-full h-16 overflow-visible">
              {chartBuckets.map((b, i) => {
                const barW = 28;
                const x = i * 40 + 6;
                const totalH = Math.round(((b.entry + b.exit) / b.maxVal) * 44);
                const entryH =
                  b.entry + b.exit > 0 ? Math.round((b.entry / (b.entry + b.exit)) * totalH) : 0;
                const exitH = totalH - entryH;
                return (
                  <g key={i}>
                    <rect
                      x={x}
                      y={50 - totalH}
                      width={barW}
                      height={exitH}
                      rx={3}
                      fill="#F43F5E"
                      opacity="0.85"
                    />
                    <rect
                      x={x}
                      y={50 - entryH}
                      width={barW}
                      height={entryH}
                      rx={3}
                      fill="#10B981"
                      opacity="0.9"
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Analytical Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Filter className="w-4 h-4" />
            </span>
            Analytical Filters
          </h2>

          {/* Quick Time Range Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePreset(p)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePreset === p.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-100"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        <form
          onSubmit={handleApplyFilters}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Vehicle</label>
            <select
              value={vehicleId}
              onChange={(e) => {
                setVehicleId(e.target.value);
                setPage(0);
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.vehicle_number}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Geofence</label>
            <select
              value={geofenceId}
              onChange={(e) => {
                setGeofenceId(e.target.value);
                setPage(0);
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Geofences</option>
              {geofences.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Event Type</label>
            <select
              value={eventType}
              onChange={(e) => {
                setEventType(e.target.value);
                setPage(0);
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Events</option>
              <option value="entry">Entry Only</option>
              <option value="exit">Exit Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Zone Category</label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(0);
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Categories</option>
              <option value="restricted_zone">Restricted Zone</option>
              <option value="delivery_zone">Delivery Zone</option>
              <option value="toll_zone">Toll Zone</option>
              <option value="customer_area">Customer Area</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Start Date</label>
            <input
              type="datetime-local"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActivePreset('');
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">End Date</label>
            <input
              type="datetime-local"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActivePreset('');
              }}
              className="w-full border border-gray-300 rounded-lg px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Apply
          </button>
        </form>
      </div>

      {/* History Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600" />
            Geofence Events ({totalCount} total)
          </h2>

          <div className="flex items-center gap-2">
            {queryTimeNs && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-mono bg-gray-100 text-gray-600">
                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                {(Number(queryTimeNs) / 1_000_000).toFixed(2)} ms
              </span>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={violations.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-gray-500 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            Loading history...
          </div>
        ) : violations.length === 0 ? (
          <div className="text-center py-12 text-sm text-gray-500 border border-dashed border-gray-200 rounded-xl">
            No geofence entry/exit events found for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50/80">
                <tr>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">ID</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Vehicle</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Geofence</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Event Type</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Location</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {violations.map((v) => (
                  <tr key={v.id} className="hover:bg-gray-50/80 transition-colors">
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-500">{v.id}</td>
                    <td className="px-3 py-2.5 font-medium text-gray-900">
                      {v.vehicle_number || v.vehicle_id}{' '}
                      <span className="text-xs font-normal text-gray-400">({v.vehicle_id})</span>
                    </td>
                    <td className="px-3 py-2.5 text-gray-800">
                      {v.geofence_name || v.geofence_id}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase ${
                          v.event_type === 'entry'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {v.event_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-600">
                      {v.latitude.toFixed(5)}, {v.longitude.toFixed(5)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-gray-600">
                      {new Date(v.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between pt-3 border-t border-gray-200">
          <div className="text-xs text-gray-500">
            Page <strong>{page + 1}</strong> of <strong>{totalPages}</strong> • Total: {totalCount}{' '}
            record{totalCount === 1 ? '' : 's'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
