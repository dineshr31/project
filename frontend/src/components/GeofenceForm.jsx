import React, { useState } from 'react';
import { X, MapPin, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { createGeofence, updateGeofence } from '../api';

const CATEGORIES = [
  { value: 'delivery_zone', label: 'Delivery Zone' },
  { value: 'restricted_zone', label: 'Restricted Zone' },
  { value: 'toll_zone', label: 'Toll Zone' },
  { value: 'customer_area', label: 'Customer Area' },
];

export default function GeofenceForm({ points, initialGeofence = null, onClose, onSaved }) {
  const isEditing = Boolean(initialGeofence);
  const [name, setName] = useState(initialGeofence?.name || '');
  const [description, setDescription] = useState(initialGeofence?.description || '');
  const [category, setCategory] = useState(initialGeofence?.category || 'delivery_zone');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Geofence name is required.');
      return;
    }

    const hasNewPoints = points && points.length > 0;
    if (!isEditing && (!points || points.length < 3)) {
      setError('At least 3 points are required to form a polygon.');
      return;
    }
    if (isEditing && hasNewPoints && points.length < 3) {
      setError('At least 3 points are required to form a polygon.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (isEditing) {
        const payload = {
          name: name.trim(),
          description: description.trim(),
          category,
        };
        if (hasNewPoints) {
          payload.coordinates = [...points, points[0]];
        }
        const res = await updateGeofence(initialGeofence.id, payload);
        toast.success(`Geofence "${res.name}" updated`);
      } else {
        const closedCoords = [...points, points[0]];
        const res = await createGeofence({
          name: name.trim(),
          description: description.trim(),
          coordinates: closedCoords,
          category,
        });
        toast.success(`Geofence "${res.name}" created (${res.id})`);
      }
      onSaved();
    } catch (err) {
      setError(err.message || 'Failed to save geofence');
      toast.error(err.message || 'Failed to save geofence');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl border border-gray-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-semibold text-gray-900">
              {isEditing ? `Edit Geofence (${initialGeofence.id})` : 'Save Geofence'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 rounded-lg p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Downtown Delivery Zone"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Category <span className="text-red-500">*</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Optional description of this zone..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2 text-xs text-indigo-800">
            {points && points.length > 0 ? (
              <>
                Polygon has <strong>{points.length}</strong> vertices (will be auto-closed to{' '}
                <strong>{points.length + 1}</strong> coordinates).
              </>
            ) : (
              <>Keeping existing polygon boundary ({initialGeofence?.coordinates?.length || 0} coordinates).</>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Saving...' : isEditing ? 'Update Geofence' : 'Save Geofence'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
