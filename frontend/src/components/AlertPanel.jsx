import React, { useState, useEffect, useRef } from 'react';
import {
  Bell,
  Plus,
  Radio,
  ShieldAlert,
  Loader2,
  CheckSquare,
  Square,
  Trash2,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { configureAlert, deleteAlert } from '../api';

const CATEGORY_DOT = {
  delivery_zone: 'bg-blue-500',
  restricted_zone: 'bg-red-500',
  toll_zone: 'bg-orange-500',
  customer_area: 'bg-green-500',
};

const CATEGORY_BADGE = {
  delivery_zone: 'bg-blue-50 text-blue-700 border-blue-200',
  restricted_zone: 'bg-red-50 text-red-700 border-red-200',
  toll_zone: 'bg-orange-50 text-orange-700 border-orange-200',
  customer_area: 'bg-green-50 text-green-700 border-green-200',
};

export default function AlertPanel({
  geofences,
  vehicles,
  alerts,
  wsConnected,
  liveAlerts,
  onClearLiveAlerts,
  onRefreshAlerts,
}) {
  const [selectedGeofenceIds, setSelectedGeofenceIds] = useState([]);
  const [vehicleId, setVehicleId] = useState('');
  const [eventType, setEventType] = useState('both');
  const [submitting, setSubmitting] = useState(false);

  const feedRef = useRef(null);

  useEffect(() => {
    if (selectedGeofenceIds.length === 0 && geofences.length > 0) {
      setSelectedGeofenceIds([geofences[0].id]);
    }
  }, [geofences]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = 0;
    }
  }, [liveAlerts.length]);

  const toggleGeofence = (id) => {
    setSelectedGeofenceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllGeofences = () => {
    setSelectedGeofenceIds(geofences.map((g) => g.id));
  };

  const clearGeofences = () => {
    setSelectedGeofenceIds([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedGeofenceIds.length === 0) {
      toast.error('Please select at least one geofence');
      return;
    }

    setSubmitting(true);
    try {
      const results = await Promise.all(
        selectedGeofenceIds.map((gid) => {
          const payload = {
            geofence_id: gid,
            event_type: eventType,
          };
          if (vehicleId) {
            payload.vehicle_id = vehicleId;
          }
          return configureAlert(payload);
        })
      );
      toast.success(
        results.length === 1
          ? `Alert rule created (${results[0].alert_id})`
          : `Created ${results.length} alert rules`
      );
      await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to configure alert rule(s)');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRule = async (rule) => {
    try {
      await deleteAlert(rule.alert_id);
      toast.success(`Deleted rule ${rule.alert_id}`);
      await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete alert rule');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Configure Alert Rule */}
        <div className="lg:col-span-5 bg-white rounded-xl shadow-sm border border-gray-200/80 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                <Plus className="w-4 h-4" />
              </span>
              Configure Alert Rules
            </h2>
            <span className="text-xs font-medium text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full">
              {selectedGeofenceIds.length} zone{selectedGeofenceIds.length === 1 ? '' : 's'} selected
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col">
            {/* Multi-select Geofences */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-gray-700">
                  Geofences <span className="text-red-500">*</span>
                </label>
                {geofences.length > 0 && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={selectAllGeofences}
                      className="text-indigo-600 hover:text-indigo-800 font-medium"
                    >
                      Select All
                    </button>
                    <span className="text-gray-300">|</span>
                    <button
                      type="button"
                      onClick={clearGeofences}
                      className="text-gray-500 hover:text-gray-700 font-medium"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {geofences.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-xs text-gray-500">
                  No geofences available. Draw a geofence on the Map tab first.
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100 bg-gray-50/40">
                  {geofences.map((g) => {
                    const checked = selectedGeofenceIds.includes(g.id);
                    const handleDeleteRule = async (rule) => {
    try {
      await deleteAlert(rule.alert_id);
      toast.success(`Deleted rule ${rule.alert_id}`);
      await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete alert rule');
    }
  };

  return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => toggleGeofence(g.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                          checked ? 'bg-indigo-50/80 text-indigo-950' : 'hover:bg-gray-50 text-gray-700'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-gray-400 shrink-0" />
                          )}
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              CATEGORY_DOT[g.category] || 'bg-gray-400'
                            }`}
                          />
                          <span className="font-medium truncate">{g.name}</span>
                        </span>
                        <span
                          className={`ml-2 shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            CATEGORY_BADGE[g.category] || 'bg-gray-100 text-gray-700 border-gray-200'
                          }`}
                        >
                          {g.category.replace('_', ' ')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Vehicle (Optional)
              </label>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">All Vehicles</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicle_number} — {v.driver_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Event Type <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['entry', 'exit', 'both'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEventType(type)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border capitalize transition-all ${
                      eventType === type
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1 mt-auto">
              <button
                type="submit"
                disabled={submitting || selectedGeofenceIds.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition-all"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                {submitting
                  ? 'Creating Rules...'
                  : `Create Rule${selectedGeofenceIds.length > 1 ? `s (${selectedGeofenceIds.length})` : ''}`}
              </button>
            </div>
          </form>
        </div>

        {/* Live Alerts Feed */}
        <div className="lg:col-span-7 bg-white rounded-xl shadow-sm border border-gray-200/80 p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                <Radio className="w-4 h-4" />
              </span>
              Live Alerts Feed
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
                {liveAlerts.length}
              </span>
            </h2>
            <div className="flex items-center gap-2">
              {liveAlerts.length > 0 && onClearLiveAlerts && (
                <button
                  type="button"
                  onClick={onClearLiveAlerts}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-gray-600 hover:text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                  wsConnected
                    ? 'bg-green-50 text-green-700 border-green-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'
                  }`}
                />
                {wsConnected ? 'WebSocket Live' : 'Disconnected'}
              </span>
            </div>
          </div>

          <div
            ref={feedRef}
            className="flex-1 max-h-[340px] overflow-y-auto space-y-2.5 pr-1"
          >
            {liveAlerts.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center text-sm text-gray-500 border border-dashed border-gray-200 rounded-xl bg-gray-50/40 px-4">
                <Radio className="w-8 h-8 text-gray-300 mb-2" />
                <p className="font-medium text-gray-600">No live alerts yet</p>
                <p className="text-xs text-gray-400 mt-1">
                  Events will appear here in real time as vehicles enter or exit monitored zones.
                </p>
              </div>
            ) : (
              liveAlerts.map((alert, index) => {
                const isRestricted = alert.geofence?.category === 'restricted_zone';
                const isEntry = alert.event_type === 'entry';
                const handleDeleteRule = async (rule) => {
    try {
      await deleteAlert(rule.alert_id);
      toast.success(`Deleted rule ${rule.alert_id}`);
      await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete alert rule');
    }
  };

  return (
                  <div
                    key={`${alert.event_id}-${index}`}
                    className={`rounded-xl p-3.5 border transition-all ${
                      isRestricted
                        ? 'border-red-300 bg-gradient-to-r from-red-50 to-white shadow-sm'
                        : 'border-gray-200 bg-gray-50/50 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {isRestricted && (
                          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                        )}
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                            isEntry
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {alert.event_type}
                        </span>
                        <span className="font-semibold text-gray-900 text-sm">
                          {alert.vehicle?.vehicle_number}
                        </span>
                        <span className="text-xs text-gray-500">
                          {alert.vehicle?.driver_name}
                        </span>
                      </div>
                      <span className="text-xs text-gray-400 font-mono">
                        {new Date(alert.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-700">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            CATEGORY_DOT[alert.geofence?.category] || 'bg-gray-400'
                          }`}
                        />
                        <strong>{alert.geofence?.geofence_name}</strong>
                        <span className="text-gray-400">
                          ({alert.geofence?.category?.replace('_', ' ')})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-gray-500 bg-white border border-gray-200 rounded-md px-2 py-0.5">
                        <MapPin className="w-3 h-3 text-gray-400" />
                        {alert.location?.latitude?.toFixed(5)},{' '}
                        {alert.location?.longitude?.toFixed(5)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Active Alert Rules Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200/80 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Active Alert Rules ({alerts.length})
          </h2>
        </div>
        {alerts.length === 0 ? (
          <div className="text-center py-8 text-sm text-gray-500 border border-dashed border-gray-200 rounded-xl">
            No alert rules configured yet. Select geofences above to create rules.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50/80">
                <tr>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Alert ID</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Geofence</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Vehicle</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Event Type</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Status</th>
                  <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Created At</th>
                  <th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-600">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {alerts.map((a) => (
                  <tr key={a.alert_id} className="hover:bg-gray-50/80 transition-colors">
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-500">{a.alert_id}</td>
                    <td className="px-3 py-2.5 font-medium text-gray-900">
                      {a.geofence_name || a.geofence_id}
                    </td>
                    <td className="px-3 py-2.5 text-gray-700">
                      {a.vehicle_id ? (
                        <span>
                          {a.vehicle_number || a.vehicle_id}{' '}
                          <span className="text-xs text-gray-400">({a.vehicle_id})</span>
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                          All Vehicles
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 capitalize">
                      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800">
                        {a.event_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                        {a.status || 'active'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-gray-500">
                      {a.created_at ? new Date(a.created_at).toLocaleString() : '-'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(a)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-rose-600 hover:bg-rose-50"
                        title="Delete alert rule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
