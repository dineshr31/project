import React, { useState } from 'react';
import { Truck, Plus, MapPin, Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { createVehicle, getVehicleLocation } from '../api';

const VEHICLE_TYPES = ['truck', 'car', 'van', 'motorcycle', 'bus'];

export default function VehiclePanel({
  vehicles,
  vehicleLocations,
  onRefreshVehicles,
  onRefreshVehicleLocation,
  onFocusOnMap,
}) {
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [vehicleType, setVehicleType] = useState('truck');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [selectedDetails, setSelectedDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vehicleNumber.trim() || !driverName.trim() || !phone.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createVehicle({
        vehicle_number: vehicleNumber.trim(),
        driver_name: driverName.trim(),
        vehicle_type: vehicleType,
        phone: phone.trim(),
      });
      toast.success(`Vehicle "${res.vehicle_number}" registered (${res.id})`);
      setVehicleNumber('');
      setDriverName('');
      setVehicleType('truck');
      setPhone('');
      await onRefreshVehicles();
    } catch (err) {
      toast.error(err.message || 'Failed to register vehicle');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectVehicle = async (vehId) => {
    setLoadingDetails(true);
    try {
      const data = await getVehicleLocation(vehId);
      setSelectedDetails(data);
      onRefreshVehicleLocation(vehId, data);
    } catch (err) {
      toast.error(err.message || 'Failed to load vehicle location');
    } finally {
      setLoadingDetails(false);
    }
  };

  const trackedCount = vehicles.filter((v) => vehicleLocations[v.id]?.current_location).length;
  const insideZoneCount = vehicles.filter(
    (v) => (vehicleLocations[v.id]?.current_geofences?.length || 0) > 0
  ).length;

  const filteredVehicles = vehicles.filter((v) => {
    const matchesType = !typeFilter || v.vehicle_type === typeFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      v.vehicle_number.toLowerCase().includes(q) ||
      v.driver_name.toLowerCase().includes(q) ||
      v.id.toLowerCase().includes(q);
    return matchesType && matchesQuery;
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Fleet KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200/80 p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Total Fleet</p>
            <p className="text-2xl font-bold text-gray-900 mt-0.5">{vehicles.length}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200/80 p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Active GPS Tracked</p>
            <p className="text-2xl font-bold text-gray-900 mt-0.5">{trackedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200/80 p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-gray-500">Currently Inside Zones</p>
            <p className="text-2xl font-bold text-gray-900 mt-0.5">{insideZoneCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Registration Form */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200/80 p-5">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2 mb-4">
            <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Plus className="w-4 h-4" />
            </span>
            Register New Vehicle
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Vehicle Number <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="e.g., KA-01-AB-1234"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Driver Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="e.g., John Doe"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Vehicle Type <span className="text-red-500">*</span>
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 capitalize"
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Phone <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., +1234567890"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition-colors"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
              {submitting ? 'Registering...' : 'Register Vehicle'}
            </button>
          </form>
        </div>

        {/* Vehicles Table */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200/80 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-indigo-600" />
              Registered Vehicles ({filteredVehicles.length})
            </h2>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vehicle or driver..."
                  className="pl-8 pr-3 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 capitalize"
              >
                <option value="">All Types</option>
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onRefreshVehicles}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {filteredVehicles.length === 0 ? (
            <div className="text-center py-10 text-sm text-gray-500 border border-dashed border-gray-200 rounded-xl">
              No matching vehicles found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50/80">
                  <tr>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">ID</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Number</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Driver</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Type</th>
                    <th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-600">Geofence Status</th>
                    <th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-600">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {filteredVehicles.map((v) => {
                    const locInfo = vehicleLocations[v.id];
                    const insideCount = locInfo?.current_geofences?.length || 0;
                    return (
                      <tr
                        key={v.id}
                        onClick={() => handleInspectVehicle(v.id)}
                        className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-2.5 font-mono text-xs text-gray-500">{v.id}</td>
                        <td className="px-3 py-2.5 font-semibold text-gray-900">{v.vehicle_number}</td>
                        <td className="px-3 py-2.5 text-gray-700">
                          <div>{v.driver_name}</div>
                          <div className="text-xs text-gray-400">{v.phone}</div>
                        </td>
                        <td className="px-3 py-2.5 capitalize text-gray-700">
                          <span className="inline-flex px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
                            {v.vehicle_type}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {locInfo?.current_location ? (
                            insideCount > 0 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">
                                Inside {insideCount} zone{insideCount > 1 ? 's' : ''}
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                                Outside zones
                              </span>
                            )
                          ) : (
                            <span className="text-xs text-gray-400 italic">No location</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocusOnMap(v.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            Map
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Selected Vehicle Details */}
          {(loadingDetails || selectedDetails) && (
            <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              {loadingDetails ? (
                <div className="flex items-center gap-2 text-sm text-indigo-700">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading vehicle location details...
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-gray-900">
                      {selectedDetails.vehicle_number} ({selectedDetails.vehicle_id})
                    </h3>
                    <button
                      type="button"
                      onClick={() => onFocusOnMap(selectedDetails.vehicle_id)}
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      Track on Map →
                    </button>
                  </div>
                  {selectedDetails.current_location ? (
                    <div className="text-xs text-gray-700 space-y-1">
                      <div>
                        <span className="font-medium">Coordinates:</span>{' '}
                        <span className="font-mono">
                          {selectedDetails.current_location.latitude.toFixed(6)},{' '}
                          {selectedDetails.current_location.longitude.toFixed(6)}
                        </span>
                      </div>
                      <div>
                        <span className="font-medium">Last Updated:</span>{' '}
                        {new Date(selectedDetails.current_location.timestamp).toLocaleString()}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 italic">
                      No location updates recorded for this vehicle yet.
                    </div>
                  )}
                  <div className="pt-1">
                    <span className="text-xs font-medium text-gray-700">Current Geofences: </span>
                    {selectedDetails.current_geofences?.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {selectedDetails.current_geofences.map((cg) => (
                          <span
                            key={cg.geofence_id}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-white border border-indigo-200 text-indigo-800"
                          >
                            {cg.geofence_name} ({cg.category})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-gray-500">None</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
