const BASE_URL = import.meta.env.VITE_API_URL || '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export function getWsUrl(path = '/ws/alerts') {
  if (path === '/ws/alerts' && import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  if (BASE_URL) {
    const url = new URL(BASE_URL);
    const proto = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${url.host}${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function createGeofence(data) {
  return request('/geofences', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function updateGeofence(geofenceId, data) {
  return request(`/geofences/${encodeURIComponent(geofenceId)}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export function deleteGeofence(geofenceId) {
  return request(`/geofences/${encodeURIComponent(geofenceId)}`, {
    method: 'DELETE',
  });
}

export function getGeofences(category = '') {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  const qs = params.toString();
  return request(`/geofences${qs ? `?${qs}` : ''}`);
}

export function createVehicle(data) {
  return request('/vehicles', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function getVehicles() {
  return request('/vehicles');
}

export function updateVehicleLocation(data) {
  return request('/vehicles/location', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function getVehicleLocation(vehicleId) {
  return request(`/vehicles/location/${encodeURIComponent(vehicleId)}`);
}

export function configureAlert(data) {
  return request('/alerts/configure', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export function deleteAlert(alertId) {
  return request(`/alerts/${encodeURIComponent(alertId)}`, {
    method: 'DELETE',
  });
}

export function getAlerts(params = {}) {
  const sp = new URLSearchParams();
  if (params.geofence_id) sp.set('geofence_id', params.geofence_id);
  if (params.vehicle_id) sp.set('vehicle_id', params.vehicle_id);
  const qs = sp.toString();
  return request(`/alerts${qs ? `?${qs}` : ''}`);
}

export function getViolationHistory(params = {}) {
  const sp = new URLSearchParams();
  if (params.vehicle_id) sp.set('vehicle_id', params.vehicle_id);
  if (params.geofence_id) sp.set('geofence_id', params.geofence_id);
  if (params.start_date) sp.set('start_date', params.start_date);
  if (params.end_date) sp.set('end_date', params.end_date);
  if (params.event_type) sp.set('event_type', params.event_type);
  if (params.category) sp.set('category', params.category);
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.offset !== undefined && params.offset !== null) {
    sp.set('offset', String(params.offset));
  }
  const qs = sp.toString();
  return request(`/violations/history${qs ? `?${qs}` : ''}`);
}

export function getSimulationStatus() {
  return request('/simulation');
}

export function setSimulationStatus(enabled) {
  return request('/simulation', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}
