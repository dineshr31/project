import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import {
  MapContainer,
  TileLayer,
  Polygon,
  Polyline,
  Marker,
  CircleMarker,
  Popup,
  Tooltip,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import {
  Pencil,
  Undo2,
  Trash2,
  Save,
  Navigation,
  Filter,
  Truck,
  MapPin,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Play,
  Hand,
  Layers,
  ShieldAlert,
  Activity,
  Phone,
  BellPlus,
  X,
  Clock,
  Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { updateVehicleLocation, configureAlert, deleteGeofence } from '../api';
import GeofenceForm from './GeofenceForm';

const CATEGORY_COLORS = {
  delivery_zone: { color: '#3B82F6', label: 'Delivery Zone' },
  restricted_zone: { color: '#EF4444', label: 'Restricted Zone' },
  toll_zone: { color: '#F97316', label: 'Toll Zone' },
  customer_area: { color: '#22C55E', label: 'Customer Area' },
};

const MAP_STYLES = {
  street: {
    label: 'Street',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  dark: {
    label: 'Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
};

function computeBearingDeg(p1, p2) {
  if (!p1 || !p2 || (p1[0] === p2[0] && p1[1] === p2[1])) return 0;
  const toRad = (d) => (d * Math.PI) / 180;
  const lat1 = toRad(p1[0]);
  const lat2 = toRad(p2[0]);
  const dLng = toRad(p2[1] - p1[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function haversineKm(trail) {
  if (!trail || trail.length < 2) return 0;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < trail.length - 1; i++) {
    const [lat1, lng1] = trail[i];
    const [lat2, lng2] = trail[i + 1];
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    total += 2 * R * Math.asin(Math.sqrt(a));
  }
  return total;
}

function createVehicleDivIcon({ isSelected, isRestricted, isInside, heading }) {
  const ringBg = isRestricted
    ? '#EF4444'
    : isSelected
    ? '#7C3AED'
    : isInside
    ? '#10B981'
    : '#3B82F6';
  const pulseHtml = isRestricted
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:rgba(239,68,68,0.45);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : '';
  const size = isSelected ? 34 : 28;
  const html = `
    <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      ${pulseHtml}
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${ringBg};border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;transform:rotate(${heading}deg);">
        <svg width="${isSelected ? 17 : 14}" height="${isSelected ? 17 : 14}" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="12 2 19 21 12 17 5 21 12 2"></polygon>
        </svg>
      </div>
    </div>
  `;
  return L.divIcon({
    html,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function formatRelativeAge(isoStr) {
  if (!isoStr) return '-';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

function MapClickHandler({ drawMode, selectedVehicleId, onAddPoint, onMoveVehicle }) {
  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      if (drawMode) {
        onAddPoint([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
      } else if (selectedVehicleId) {
        onMoveVehicle(selectedVehicleId, Number(lat.toFixed(6)), Number(lng.toFixed(6)));
      }
    },
  });
  return null;
}

function MapFocusController({ focusTarget, boundsTarget }) {
  const map = useMap();
  useEffect(() => {
    if (focusTarget && focusTarget.lat !== undefined && focusTarget.lng !== undefined) {
      map.flyTo([focusTarget.lat, focusTarget.lng], Math.max(map.getZoom(), 14), {
        duration: 0.6,
      });
    }
  }, [focusTarget, map]);

  useEffect(() => {
    if (boundsTarget && boundsTarget.bounds && boundsTarget.bounds.length > 0) {
      map.fitBounds(boundsTarget.bounds, {
        padding: [60, 60],
        maxZoom: 16,
        animate: true,
      });
    }
  }, [boundsTarget, map]);
  return null;
}

export default function MapView({
  geofences,
  vehicles,
  vehicleLocations,
  vehicleTrails = {},
  alerts = [],
  liveAlerts = [],
  selectedVehicleId,
  onSelectVehicle,
  onRefreshGeofences,
  onRefreshVehicleLocation,
  onRefreshAlerts,
  simulationEnabled,
  onToggleSimulation,
}) {
  const [drawMode, setDrawMode] = useState(false);
  const [drawnPoints, setDrawnPoints] = useState([]);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [updatingLocation, setUpdatingLocation] = useState(false);
  const [lastLatencyNs, setLastLatencyNs] = useState(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [focusTarget, setFocusTarget] = useState(null);
  const [boundsTarget, setBoundsTarget] = useState(null);
  const [mapStyle, setMapStyle] = useState('street');
  const [inspectedGeofence, setInspectedGeofence] = useState(null);
  const [editingGeofence, setEditingGeofence] = useState(null);
  const [deletingGeofence, setDeletingGeofence] = useState(false);
  const [creatingQuickAlert, setCreatingQuickAlert] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingArea, setSearchingArea] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const hasAutoFittedRef = useRef(false);

  const [categoryFilters, setCategoryFilters] = useState({
    delivery_zone: true,
    restricted_zone: true,
    toll_zone: true,
    customer_area: true,
  });

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) || null;
  const selectedLocInfo = selectedVehicleId ? vehicleLocations[selectedVehicleId] : null;
  const lastFocusedVehicleRef = useRef('');

  useEffect(() => {
    if (selectedLocInfo?.current_location) {
      setManualLat(String(selectedLocInfo.current_location.latitude));
      setManualLng(String(selectedLocInfo.current_location.longitude));
      if (lastFocusedVehicleRef.current !== selectedVehicleId) {
        lastFocusedVehicleRef.current = selectedVehicleId;
        setFocusTarget({
          lat: selectedLocInfo.current_location.latitude,
          lng: selectedLocInfo.current_location.longitude,
          ts: Date.now(),
        });
      }
    } else {
      lastFocusedVehicleRef.current = '';
      setManualLat('');
      setManualLng('');
    }
  }, [selectedVehicleId, selectedLocInfo?.current_location?.latitude, selectedLocInfo?.current_location?.longitude]);

  const toggleCategory = (cat) => {
    setCategoryFilters((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleToggleDrawMode = () => {
    const next = !drawMode;
    setDrawMode(next);
    if (next) {
      onSelectVehicle('');
      setInspectedGeofence(null);
    }
  };

  const handleMoveVehicle = async (vehId, lat, lng) => {
    setUpdatingLocation(true);
    try {
      const res = await updateVehicleLocation({
        vehicle_id: vehId,
        latitude: lat,
        longitude: lng,
        timestamp: new Date().toISOString(),
      });
      if (res.time_ns) setLastLatencyNs(res.time_ns);
      await onRefreshVehicleLocation(vehId);
      const insideNames = (res.current_geofences || []).map((g) => g.geofence_name);
      if (insideNames.length > 0) {
        toast.success(`Inside: ${insideNames.join(', ')}`);
      } else {
        toast.success('Updated — Outside all geofences');
      }
    } catch (err) {
      toast.error(err.message || 'Failed to update vehicle location');
    } finally {
      setUpdatingLocation(false);
    }
  };

  const handleManualUpdate = (e) => {
    e.preventDefault();
    if (!selectedVehicleId) {
      toast.error('Please select a vehicle first');
      return;
    }
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      toast.error('Latitude must be between -90 and 90');
      return;
    }
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      toast.error('Longitude must be between -180 and 180');
      return;
    }
    handleMoveVehicle(selectedVehicleId, lat, lng);
  };

  const handleQuickCreateAlert = async (gf) => {
    setCreatingQuickAlert(true);
    try {
      const res = await configureAlert({
        geofence_id: gf.id,
        event_type: 'both',
      });
      toast.success(`Alert rule ${res.alert_id} created for "${gf.name}"`);
      if (onRefreshAlerts) await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to create alert rule');
    } finally {
      setCreatingQuickAlert(false);
    }
  };

  const handleDeleteGeofence = async (gf) => {
    if (!window.confirm(`Delete geofence "${gf.name}" and its alert rules?`)) {
      return;
    }
    setDeletingGeofence(true);
    try {
      await deleteGeofence(gf.id);
      toast.success(`Geofence "${gf.name}" deleted`);
      setInspectedGeofence(null);
      await onRefreshGeofences();
      if (onRefreshAlerts) await onRefreshAlerts();
    } catch (err) {
      toast.error(err.message || 'Failed to delete geofence');
    } finally {
      setDeletingGeofence(false);
    }
  };

  const handleStartRedraw = (gf) => {
    setEditingGeofence(gf);
    setInspectedGeofence(null);
    setDrawnPoints([]);
    setDrawMode(true);
    onSelectVehicle('');
    toast(`Click on the map to redraw "${gf.name}", then click Save`, { icon: '✏️' });
  };

  const handleAreaSearch = async (e) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearchingArea(true);
    setShowSearchDropdown(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`
      );
      if (!resp.ok) throw new Error('Search service unavailable');
      const data = await resp.json();
      setSearchResults(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Failed to search area');
      setSearchResults([]);
    } finally {
      setSearchingArea(false);
    }
  };

  const handleSelectPlace = (place) => {
    setShowSearchDropdown(false);
    if (place.boundingbox && place.boundingbox.length === 4) {
      const [south, north, west, east] = place.boundingbox.map(Number);
      setBoundsTarget({
        bounds: [
          [south, west],
          [north, east],
        ],
        ts: Date.now(),
      });
    } else {
      setFocusTarget({
        lat: parseFloat(place.lat),
        lng: parseFloat(place.lon),
        ts: Date.now(),
      });
    }
  };

  const matchingZones = searchQuery.trim()
    ? geofences.filter((g) =>
        g.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : [];

  const filteredGeofences = geofences.filter((g) => categoryFilters[g.category]);

  const fitGeofences = (list) => {
    const allCoords = list.flatMap((g) => g.coordinates || []);
    if (allCoords.length > 0) {
      setBoundsTarget({ bounds: allCoords, ts: Date.now() });
    }
  };

  useEffect(() => {
    if (!hasAutoFittedRef.current && geofences.length > 0 && !selectedVehicleId) {
      hasAutoFittedRef.current = true;
      fitGeofences(geofences);
    }
  }, [geofences, selectedVehicleId]);

  const activeTile = MAP_STYLES[mapStyle] || MAP_STYLES.street;
  const recentAlerts = liveAlerts.slice(0, 3);

  // Inspected geofence live counts
  const inspectedVehiclesInside = inspectedGeofence
    ? vehicles.filter((v) =>
        (vehicleLocations[v.id]?.current_geofences || []).some(
          (cg) => cg.geofence_id === inspectedGeofence.id
        )
      )
    : [];
  const inspectedAlertCount = inspectedGeofence
    ? alerts.filter((a) => a.geofence_id === inspectedGeofence.id).length
    : 0;

  return (
    <div className="relative h-[calc(100vh-64px)] w-full overflow-hidden">
      {/* Full-Bleed Map */}
      <MapContainer center={[20.5937, 78.9629]} zoom={5} className="h-full w-full">
        <TileLayer attribution={activeTile.attribution} url={activeTile.url} />

        <MapClickHandler
          drawMode={drawMode}
          selectedVehicleId={selectedVehicleId}
          onAddPoint={(pt) => setDrawnPoints((prev) => [...prev, pt])}
          onMoveVehicle={handleMoveVehicle}
        />
        <MapFocusController focusTarget={focusTarget} boundsTarget={boundsTarget} />

        {/* Saved Geofence Polygons */}
        {filteredGeofences.map((gf) => {
          if (!gf.coordinates || gf.coordinates.length < 3) return null;
          const meta = CATEGORY_COLORS[gf.category] || CATEGORY_COLORS.delivery_zone;
          const isInspected = inspectedGeofence?.id === gf.id;
          return (
            <Polygon
              key={gf.id}
              positions={gf.coordinates}
              pathOptions={{
                color: meta.color,
                fillColor: meta.color,
                fillOpacity: isInspected ? 0.36 : 0.2,
                weight: isInspected ? 3.5 : 2,
              }}
              eventHandlers={{
                click: (e) => {
                  if (!drawMode && !selectedVehicleId) {
                    L.DomEvent.stopPropagation(e);
                    setInspectedGeofence(gf);
                  }
                },
              }}
            >
              <Tooltip sticky>
                <div className="text-xs">
                  <div className="font-semibold">{gf.name}</div>
                  <div className="text-gray-600">{meta.label}</div>
                </div>
              </Tooltip>
            </Polygon>
          );
        })}

        {/* Drawing Preview */}
        {drawnPoints.length > 0 && (
          <>
            <Polyline
              positions={drawnPoints.length >= 3 ? [...drawnPoints, drawnPoints[0]] : drawnPoints}
              pathOptions={{ color: '#4F46E5', weight: 2.5, dashArray: '6, 6' }}
            />
            {drawnPoints.map((pt, idx) => (
              <CircleMarker
                key={idx}
                center={pt}
                radius={5}
                pathOptions={{
                  color: '#4F46E5',
                  fillColor: '#FFFFFF',
                  fillOpacity: 1,
                  weight: 2,
                }}
              />
            ))}
          </>
        )}

        {/* Vehicle Movement Trails */}
        {vehicles.map((veh) => {
          const trail = vehicleTrails[veh.id];
          if (!trail || trail.length < 2) return null;
          const isSelected = veh.id === selectedVehicleId;
          return (
            <Polyline
              key={`trail-${veh.id}`}
              positions={trail}
              pathOptions={{
                color: isSelected ? '#A855F7' : '#60A5FA',
                weight: isSelected ? 3 : 2,
                opacity: 0.7,
                dashArray: '4, 6',
              }}
            />
          );
        })}

        {/* Custom Directional Vehicle Markers */}
        {vehicles.map((veh) => {
          const locData = vehicleLocations[veh.id];
          const loc = locData?.current_location;
          if (!loc || loc.latitude === undefined || loc.longitude === undefined) {
            return null;
          }
          const isSelected = veh.id === selectedVehicleId;
          const currentZones = locData?.current_geofences || [];
          const isInside = currentZones.length > 0;
          const isRestricted = currentZones.some((cg) => cg.category === 'restricted_zone');
          const trail = vehicleTrails[veh.id] || [];
          const heading =
            trail.length >= 2
              ? computeBearingDeg(trail[trail.length - 2], trail[trail.length - 1])
              : 0;

          const icon = createVehicleDivIcon({
            isSelected,
            isRestricted,
            isInside,
            heading,
          });

          return (
            <Marker
              key={veh.id}
              position={[loc.latitude, loc.longitude]}
              icon={icon}
              eventHandlers={{
                click: () => {
                  if (!drawMode) {
                    onSelectVehicle(veh.id);
                    setInspectedGeofence(null);
                  }
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -14]} permanent={isSelected}>
                <span className="text-[11px] font-semibold">{veh.vehicle_number}</span>
              </Tooltip>
              <Popup>
                <div className="text-xs space-y-1 min-w-[175px]">
                  <div className="font-semibold text-gray-900">{veh.vehicle_number}</div>
                  <div className="text-gray-600">
                    {veh.driver_name} ({veh.vehicle_type})
                  </div>
                  <div className="font-mono text-[11px] text-gray-500">
                    {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                  </div>
                  {currentZones.length > 0 ? (
                    <div className="pt-1">
                      <span className="font-medium text-gray-700">Inside: </span>
                      {currentZones.map((g) => g.geofence_name).join(', ')}
                    </div>
                  ) : (
                    <div className="text-gray-400 italic">Outside all geofences</div>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {/* Floating Left Glassmorphic Control Dock */}
      <div className="absolute top-3 left-3 bottom-3 z-[400] flex items-start pointer-events-none">
        {dockOpen ? (
          <aside className="pointer-events-auto w-80 max-h-full bg-white/90 backdrop-blur-md border border-white/60 shadow-2xl rounded-2xl overflow-y-auto p-3.5 space-y-3.5">
            <div className="flex items-center justify-between pb-1 border-b border-gray-200/70">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Control Dock
              </span>
              <button
                type="button"
                onClick={() => setDockOpen(false)}
                className="p-1 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                title="Collapse dock"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Tracking Mode Toggle */}
            <div className="rounded-xl border border-gray-200/80 p-3 space-y-2 bg-slate-50/80">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  Tracking Mode
                </h2>
                {simulationEnabled && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-gray-200/80 rounded-lg">
                <button
                  type="button"
                  onClick={() => onToggleSimulation(false)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    !simulationEnabled
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSimulation(true)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    simulationEnabled
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" />
                  Auto Sim
                </button>
              </div>
            </div>

            {/* Draw Geofence */}
            <div className="rounded-xl border border-gray-200/80 p-3 space-y-2 bg-white/70">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                  <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                  Draw Geofence
                </h2>
                <button
                  type="button"
                  onClick={handleToggleDrawMode}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                    drawMode
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {drawMode ? 'Drawing ON' : 'Draw Mode'}
                </button>
              </div>

              {drawMode ? (
                <div className="space-y-2">
                  <p className="text-xs text-gray-600">
                    Click map to place vertices:{' '}
                    <span className="font-semibold text-indigo-700">{drawnPoints.length}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDrawnPoints((p) => p.slice(0, -1))}
                      disabled={drawnPoints.length === 0}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Undo
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawnPoints([])}
                      disabled={drawnPoints.length === 0}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white border border-gray-300 text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear
                    </button>
                  </div>
                  {drawnPoints.length >= 3 && (
                    <button
                      type="button"
                      onClick={() => setShowSaveModal(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm"
                    >
                      <Save className="w-4 h-4" />
                      Save Geofence ({drawnPoints.length} pts)
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-gray-500">
                  Click any polygon on the map to inspect it, or enable Draw Mode to sketch one.
                </p>
              )}
            </div>

            {/* Zones Filter */}
            <div className="rounded-xl border border-gray-200/80 p-3 space-y-1.5 bg-white/70">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-indigo-600" />
                  Zones ({filteredGeofences.length})
                </h2>
                {filteredGeofences.length > 0 && (
                  <button
                    type="button"
                    onClick={() => fitGeofences(filteredGeofences)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                  >
                    <Maximize2 className="w-3 h-3" />
                    Fit
                  </button>
                )}
              </div>
              {Object.entries(CATEGORY_COLORS).map(([key, meta]) => (
                <label
                  key={key}
                  className="flex items-center justify-between text-xs text-gray-700 cursor-pointer py-0.5 px-1 rounded hover:bg-gray-50"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={categoryFilters[key]}
                      onChange={() => toggleCategory(key)}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-sm inline-block"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span>{meta.label}</span>
                  </span>
                  <span className="text-gray-400 font-mono text-[11px]">
                    {geofences.filter((g) => g.category === key).length}
                  </span>
                </label>
              ))}
            </div>

            {/* Fleet Roster */}
            <div className="rounded-xl border border-gray-200/80 p-3 space-y-2.5 bg-white/70">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-indigo-600" />
                  Fleet ({vehicles.length})
                </h2>
                {selectedVehicleId && (
                  <button
                    type="button"
                    onClick={() => onSelectVehicle('')}
                    className="text-[11px] font-medium text-gray-500 hover:text-gray-800"
                  >
                    Deselect
                  </button>
                )}
              </div>

              {vehicles.length === 0 ? (
                <p className="text-xs text-gray-500 italic">No vehicles registered yet.</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5">
                  {vehicles.map((v) => {
                    const locData = vehicleLocations[v.id];
                    const insideZones = locData?.current_geofences || [];
                    const isRestricted = insideZones.some((z) => z.category === 'restricted_zone');
                    const isSelected = v.id === selectedVehicleId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onSelectVehicle(v.id);
                          setInspectedGeofence(null);
                          if (drawMode) setDrawMode(false);
                        }}
                        className={`w-full text-left rounded-lg p-2 border text-xs transition-all ${
                          isSelected
                            ? 'border-purple-400 bg-purple-50/90 shadow-sm'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-gray-900 truncate">
                            {v.vehicle_number}
                          </span>
                          {isRestricted ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 shrink-0">
                              Restricted
                            </span>
                          ) : insideZones.length > 0 ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 shrink-0">
                              {insideZones.length} zone{insideZones.length > 1 ? 's' : ''}
                            </span>
                          ) : locData?.current_location ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-gray-100 text-gray-600 shrink-0">
                              En Route
                            </span>
                          ) : (
                            <span className="text-[10px] text-gray-400 italic shrink-0">No GPS</span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 truncate mt-0.5">
                          {v.driver_name} • {v.vehicle_type}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedVehicle && !drawMode && (
                <form onSubmit={handleManualUpdate} className="space-y-1.5 pt-2 border-t border-gray-200/70">
                  {!simulationEnabled && (
                    <div className="flex items-center gap-1.5 text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-2 py-1">
                      <Navigation className="w-3 h-3 shrink-0" />
                      <span>Click map to move {selectedVehicle.vehicle_number}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      step="any"
                      value={manualLat}
                      onChange={(e) => setManualLat(e.target.value)}
                      placeholder="Latitude"
                      className="border border-gray-300 rounded-md px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                      type="number"
                      step="any"
                      value={manualLng}
                      onChange={(e) => setManualLng(e.target.value)}
                      placeholder="Longitude"
                      className="border border-gray-300 rounded-md px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updatingLocation}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {updatingLocation ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5" />
                    )}
                    Update Position
                  </button>
                </form>
              )}
            </div>
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className="pointer-events-auto bg-white/95 backdrop-blur-md border border-gray-200 shadow-lg rounded-xl px-3 py-2 text-xs font-semibold text-gray-800 hover:bg-white flex items-center gap-1.5"
          >
            <ChevronRight className="w-4 h-4 text-indigo-600" />
            Controls
          </button>
        )}
      </div>

      {/* Top-Center Area & Zone Search Bar */}
      <div className="hidden md:block absolute top-3 left-1/2 -translate-x-1/2 z-[400] w-80 lg:w-96">
        <form
          onSubmit={handleAreaSearch}
          className="flex items-center bg-white/95 backdrop-blur-md border border-gray-200 shadow-lg rounded-full px-3 py-1.5 gap-2"
        >
          <Search className="w-4 h-4 text-gray-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => {
              if (searchQuery.trim()) setShowSearchDropdown(true);
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim()) {
                setShowSearchDropdown(true);
              } else {
                setShowSearchDropdown(false);
                setSearchResults([]);
              }
            }}
            placeholder="Search area, address, or saved zone..."
            className="flex-1 bg-transparent text-xs text-gray-800 placeholder-gray-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
                setShowSearchDropdown(false);
              }}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={searchingArea}
            className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {searchingArea ? '...' : 'Go'}
          </button>
        </form>

        {showSearchDropdown && (matchingZones.length > 0 || searchResults.length > 0) && (
          <div className="mt-1.5 bg-white/95 backdrop-blur-md border border-gray-200 shadow-xl rounded-2xl overflow-hidden max-h-64 overflow-y-auto divide-y divide-gray-100">
            {matchingZones.map((gf) => (
              <button
                key={`zone-${gf.id}`}
                type="button"
                onClick={() => {
                  setShowSearchDropdown(false);
                  setInspectedGeofence(gf);
                  if (gf.coordinates?.length > 0) {
                    setBoundsTarget({ bounds: gf.coordinates, ts: Date.now() });
                  }
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-indigo-50 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-gray-900 truncate">{gf.name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-700 shrink-0">
                  Saved Zone
                </span>
              </button>
            ))}
            {searchResults.map((place) => (
              <button
                key={place.place_id}
                type="button"
                onClick={() => handleSelectPlace(place)}
                className="w-full px-3.5 py-2 text-left hover:bg-gray-50 flex items-start gap-2 text-xs"
              >
                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                <span className="text-gray-700 line-clamp-2">{place.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Top-Right Map HUD: Latency + Layer Switcher */}
      <div className="absolute top-3 right-3 z-[400] flex flex-wrap items-center justify-end gap-2">
        {updatingLocation && (
          <div className="bg-white/95 backdrop-blur border border-gray-200 shadow-md rounded-full px-3 py-1.5 text-xs font-medium text-indigo-700 flex items-center gap-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Updating...
          </div>
        )}

        {lastLatencyNs && (
          <div
            className="hidden sm:flex bg-white/95 backdrop-blur border border-gray-200 shadow-md rounded-full px-3 py-1.5 text-[11px] font-mono text-gray-700 items-center gap-1.5"
            title="Backend execution time (time_ns)"
          >
            <Activity className="w-3.5 h-3.5 text-indigo-600" />
            {(Number(lastLatencyNs) / 1_000_000).toFixed(2)} ms
          </div>
        )}

        <div className="bg-white/95 backdrop-blur border border-gray-200 shadow-md rounded-full p-1 flex items-center gap-0.5">
          <Layers className="w-3.5 h-3.5 text-gray-400 ml-2 mr-1" />
          {Object.entries(MAP_STYLES).map(([key, style]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMapStyle(key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                mapStyle === key
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {style.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Geofence Click Inspector Card */}
      {inspectedGeofence && (
        <div className="absolute top-16 right-3 z-[400] w-72 bg-white/95 backdrop-blur-md border border-gray-200 shadow-xl rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase text-white mb-1"
                style={{
                  backgroundColor:
                    (CATEGORY_COLORS[inspectedGeofence.category] || CATEGORY_COLORS.delivery_zone)
                      .color,
                }}
              >
                {inspectedGeofence.category.replace('_', ' ')}
              </span>
              <h3 className="text-sm font-bold text-gray-900 leading-tight">
                {inspectedGeofence.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setInspectedGeofence(null)}
              className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {inspectedGeofence.description && (
            <p className="text-xs text-gray-600">{inspectedGeofence.description}</p>
          )}

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 border border-gray-200/80 p-2">
              <div className="text-base font-bold text-gray-900">
                {inspectedVehiclesInside.length}
              </div>
              <div className="text-[10px] font-medium text-gray-500">Vehicles Inside</div>
            </div>
            <div className="rounded-lg bg-slate-50 border border-gray-200/80 p-2">
              <div className="text-base font-bold text-gray-900">{inspectedAlertCount}</div>
              <div className="text-[10px] font-medium text-gray-500">Alert Rules</div>
            </div>
          </div>

          <button
            type="button"
            disabled={creatingQuickAlert}
            onClick={() => handleQuickCreateAlert(inspectedGeofence)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm"
          >
            {creatingQuickAlert ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BellPlus className="w-3.5 h-3.5" />
            )}
            Add Alert Rule (All Vehicles)
          </button>

          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-gray-100">
            <button
              type="button"
              onClick={() => {
                setEditingGeofence(inspectedGeofence);
                setDrawnPoints([]);
                setShowSaveModal(true);
              }}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => handleStartRedraw(inspectedGeofence)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            >
              <Navigation className="w-3 h-3" />
              Redraw
            </button>
            <button
              type="button"
              disabled={deletingGeofence}
              onClick={() => handleDeleteGeofence(inspectedGeofence)}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Selected Vehicle Telemetry HUD (Bottom Center/Left) */}
      {selectedVehicle && (
        <div className="hidden md:flex absolute bottom-4 left-1/2 -translate-x-1/2 z-[400] bg-slate-900/90 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl rounded-2xl px-4 py-3 items-center gap-4 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-600/30 border border-purple-400/50 flex items-center justify-center text-purple-300">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm leading-tight">
                {selectedVehicle.vehicle_number}
              </div>
              <div className="text-[11px] text-slate-300 flex items-center gap-2">
                <span>{selectedVehicle.driver_name}</span>
                <span className="inline-flex items-center gap-0.5 text-slate-400">
                  <Phone className="w-2.5 h-2.5" />
                  {selectedVehicle.phone}
                </span>
              </div>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-700" />

          <div className="text-xs space-y-0.5">
            <div className="text-slate-400 text-[10px] uppercase font-semibold">Telemetry</div>
            {selectedLocInfo?.current_location ? (
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span>
                  {selectedLocInfo.current_location.latitude.toFixed(4)},{' '}
                  {selectedLocInfo.current_location.longitude.toFixed(4)}
                </span>
                <span className="text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatRelativeAge(selectedLocInfo.current_location.timestamp)}
                </span>
                <span className="text-indigo-300">
                  • {haversineKm(vehicleTrails[selectedVehicle.id]).toFixed(2)} km trail
                </span>
              </div>
            ) : (
              <div className="text-slate-400 italic text-[11px]">Awaiting GPS ping</div>
            )}
          </div>

          <div className="h-8 w-px bg-slate-700" />

          <div>
            {selectedLocInfo?.current_geofences?.some((z) => z.category === 'restricted_zone') ? (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                Restricted Zone
              </span>
            ) : selectedLocInfo?.current_geofences?.length > 0 ? (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                {selectedLocInfo.current_geofences[0].geofence_name}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                En Route
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectVehicle('')}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title="Clear selection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom-Right Floating Live Alerts Ticker on Map */}
      {recentAlerts.length > 0 && (
        <div className="hidden lg:block absolute bottom-4 right-4 z-[400] w-72 bg-slate-900/90 backdrop-blur-md text-white rounded-2xl shadow-xl border border-slate-700/70 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              Live Alert Stream
            </span>
            <span className="text-slate-400">{liveAlerts.length} total</span>
          </div>
          <div className="space-y-1.5">
            {recentAlerts.map((a, i) => {
              const isRestricted = a.geofence?.category === 'restricted_zone';
              return (
                <div
                  key={`${a.event_id}-${i}`}
                  className={`rounded-xl px-2.5 py-1.5 text-xs border ${
                    isRestricted
                      ? 'bg-rose-950/80 border-rose-500/60 text-rose-100'
                      : 'bg-slate-800/80 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold flex items-center gap-1 truncate">
                      {isRestricted && <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                      {a.vehicle?.vehicle_number}
                    </span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ${
                        a.event_type === 'entry'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {a.event_type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {a.geofence?.geofence_name} • {new Date(a.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Save / Edit Geofence Modal */}
      {showSaveModal && (
        <GeofenceForm
          points={drawnPoints}
          initialGeofence={editingGeofence}
          onClose={() => {
            setShowSaveModal(false);
            setEditingGeofence(null);
          }}
          onSaved={() => {
            const savedPoints = [...drawnPoints];
            setShowSaveModal(false);
            setEditingGeofence(null);
            setInspectedGeofence(null);
            setDrawnPoints([]);
            setDrawMode(false);
            onRefreshGeofences();
            if (savedPoints.length > 0) {
              setBoundsTarget({ bounds: savedPoints, ts: Date.now() });
            }
          }}
        />
      )}
    </div>
  );
}
