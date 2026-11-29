import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { Map, Truck, Bell, History, ShieldAlert, X, Trash2, Radio, MapPin } from 'lucide-react';
import {
  getGeofences,
  getVehicles,
  getAlerts,
  getVehicleLocation,
  getSimulationStatus,
  setSimulationStatus,
  getWsUrl,
} from './api';
import MapView from './components/MapView';
import VehiclePanel from './components/VehiclePanel';
import AlertPanel from './components/AlertPanel';
import ViolationHistory from './components/ViolationHistory';
import LandingPage from './components/LandingPage';

const TABS = [
  { id: 'map', label: 'Map', icon: Map },
  { id: 'vehicles', label: 'Vehicles', icon: Truck },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'history', label: 'History', icon: History },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('map');
  const [geofences, setGeofences] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [vehicleLocations, setVehicleLocations] = useState({});
  const [vehicleTrails, setVehicleTrails] = useState({});
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [simulationEnabled, setSimulationEnabled] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showLanding, setShowLanding] = useState(true);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  const refreshGeofences = useCallback(async () => {
    try {
      const data = await getGeofences();
      setGeofences(data.geofences || []);
    } catch (err) {
      toast.error(`Failed to load geofences: ${err.message}`);
    }
  }, []);

  const refreshVehicleLocation = useCallback(async (vehId, prefetchedData = null) => {
    try {
      const data = prefetchedData || (await getVehicleLocation(vehId));
      setVehicleLocations((prev) => ({
        ...prev,
        [vehId]: data,
      }));
      if (data?.current_location?.latitude !== undefined) {
        const pt = [data.current_location.latitude, data.current_location.longitude];
        setVehicleTrails((prev) => {
          const existing = prev[vehId] || [];
          const last = existing[existing.length - 1];
          if (last && last[0] === pt[0] && last[1] === pt[1]) return prev;
          return { ...prev, [vehId]: [...existing, pt].slice(-20) };
        });
      }
    } catch {
      // Ignore individual vehicle location fetch failures
    }
  }, []);

  const refreshVehicles = useCallback(async () => {
    try {
      const data = await getVehicles();
      const list = data.vehicles || [];
      setVehicles(list);
      await Promise.all(list.map((v) => refreshVehicleLocation(v.id)));
    } catch (err) {
      toast.error(`Failed to load vehicles: ${err.message}`);
    }
  }, [refreshVehicleLocation]);

  const refreshAlerts = useCallback(async () => {
    try {
      const data = await getAlerts();
      setAlerts(data.alerts || []);
    } catch (err) {
      toast.error(`Failed to load alert rules: ${err.message}`);
    }
  }, []);

  useEffect(() => {
    refreshGeofences();
    refreshVehicles();
    refreshAlerts();
    getSimulationStatus()
      .then((res) => setSimulationEnabled(Boolean(res.enabled)))
      .catch(() => {});
  }, [refreshGeofences, refreshVehicles, refreshAlerts]);

  const handleToggleSimulation = async (enabled) => {
    try {
      const res = await setSimulationStatus(enabled);
      setSimulationEnabled(Boolean(res.enabled));
      toast.success(
        res.enabled
          ? 'Auto Simulation started (vehicles following road routes)'
          : 'Switched to Manual Mode (click map to move vehicles)'
      );
    } catch (err) {
      toast.error(err.message || 'Failed to update simulation mode');
    }
  };

  // WebSocket connection with auto-reconnect (/ws/alerts)
  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const ws = new WebSocket(getWsUrl('/ws/alerts'));
      wsRef.current = ws;

      ws.onopen = () => {
        if (!unmounted) setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const alert = JSON.parse(event.data);
          setLiveAlerts((prev) => [alert, ...prev].slice(0, 100));

          const isRestricted = alert.geofence?.category === 'restricted_zone';
          const msg = `${alert.vehicle?.vehicle_number} ${alert.event_type.toUpperCase()} ${alert.geofence?.geofence_name}`;

          if (isRestricted) {
            toast.error(`RESTRICTED ZONE ALERT: ${msg}`, {
              duration: 6000,
              icon: '🚨',
            });
          } else {
            toast(msg, {
              duration: 4500,
              icon: alert.event_type === 'entry' ? '📍' : '🚗',
            });
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          setWsConnected(false);
          reconnectTimerRef.current = setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // WebSocket for live multi-vehicle location updates (/ws/locations)
  useEffect(() => {
    let unmounted = false;
    let locWs = null;
    let retryTimer = null;

    const connectLocations = () => {
      if (unmounted) return;
      locWs = new WebSocket(getWsUrl('/ws/locations'));

      locWs.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.vehicle_id && data.current_location) {
            setVehicleLocations((prev) => ({
              ...prev,
              [data.vehicle_id]: data,
            }));
            const pt = [data.current_location.latitude, data.current_location.longitude];
            setVehicleTrails((prev) => {
              const existing = prev[data.vehicle_id] || [];
              const last = existing[existing.length - 1];
              if (last && last[0] === pt[0] && last[1] === pt[1]) return prev;
              return { ...prev, [data.vehicle_id]: [...existing, pt].slice(-20) };
            });
          }
        } catch {
          // Ignore malformed location payloads
        }
      };

      locWs.onclose = () => {
        if (!unmounted) {
          retryTimer = setTimeout(connectLocations, 3000);
        }
      };

      locWs.onerror = () => {
        locWs.close();
      };
    };

    connectLocations();

    return () => {
      unmounted = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (locWs) locWs.close();
    };
  }, []);

  const handleFocusOnMap = (vehId) => {
    setSelectedVehicleId(vehId);
    setActiveTab('map');
  };

  if (showLanding) {
    return (
      <>
        <Toaster position="top-right" />
        <LandingPage
          onEnterMonitor={() => setShowLanding(false)}
          wsConnected={wsConnected}
          geofenceCount={geofences.length}
          vehicleCount={vehicles.length}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-gray-900">
      <Toaster position="top-right" />

      {/* Top Navigation */}
      <header className="h-16 bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 flex items-center justify-between shrink-0 z-30 shadow-sm">
        <button
          type="button"
          onClick={() => setShowLanding(true)}
          className="flex items-center gap-3 text-left hover:opacity-90 transition-opacity cursor-pointer"
          title="Back to Overview"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-md">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
              GeoFence Command
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              PostGIS Spatial Monitoring • {geofences.length} Zones • {vehicles.length} Vehicles
            </p>
          </div>
        </button>

        <nav className="flex items-center gap-1 sm:gap-1.5 bg-slate-800/80 p-1 rounded-xl border border-slate-700/60">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-700/60 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {/* Slide-over Live Alerts Drawer Trigger */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            title="Open Live Alerts Drawer"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Stream</span>
            {liveAlerts.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                {liveAlerts.length}
              </span>
            )}
          </button>

          {/* WS Status Indicator */}
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              wsConnected
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60'
                : 'bg-rose-950/60 text-rose-300 border-rose-700/60'
            }`}
            title={wsConnected ? 'Live WebSocket Connected' : 'WebSocket Disconnected (reconnecting...)'}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
              }`}
            />
            <span className="hidden md:inline">{wsConnected ? 'Live' : 'Offline'}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {activeTab === 'map' && (
          <MapView
            geofences={geofences}
            vehicles={vehicles}
            vehicleLocations={vehicleLocations}
            vehicleTrails={vehicleTrails}
            alerts={alerts}
            liveAlerts={liveAlerts}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={setSelectedVehicleId}
            onRefreshGeofences={refreshGeofences}
            onRefreshVehicleLocation={refreshVehicleLocation}
            onRefreshAlerts={refreshAlerts}
            simulationEnabled={simulationEnabled}
            onToggleSimulation={handleToggleSimulation}
          />
        )}
        {activeTab === 'vehicles' && (
          <VehiclePanel
            vehicles={vehicles}
            vehicleLocations={vehicleLocations}
            onRefreshVehicles={refreshVehicles}
            onRefreshVehicleLocation={refreshVehicleLocation}
            onFocusOnMap={handleFocusOnMap}
          />
        )}
        {activeTab === 'alerts' && (
          <AlertPanel
            geofences={geofences}
            vehicles={vehicles}
            alerts={alerts}
            wsConnected={wsConnected}
            liveAlerts={liveAlerts}
            onClearLiveAlerts={() => setLiveAlerts([])}
            onRefreshAlerts={refreshAlerts}
          />
        )}
        {activeTab === 'history' && (
          <ViolationHistory vehicles={vehicles} geofences={geofences} />
        )}
      </main>

      {/* Slide-Over Live Alerts Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[1000] flex justify-end">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-full max-w-md bg-slate-900 text-white h-full shadow-2xl border-l border-slate-800 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold tracking-wide uppercase">
                  Live Alert Stream ({liveAlerts.length})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {liveAlerts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLiveAlerts([])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-300 hover:text-rose-300 hover:bg-slate-800"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {liveAlerts.length === 0 ? (
                <div className="h-64 flex flex-col items-center justify-center text-center text-slate-400 text-sm border border-dashed border-slate-800 rounded-xl p-6">
                  <Radio className="w-8 h-8 text-slate-600 mb-2" />
                  <p className="font-medium text-slate-300">Waiting for live events</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Incoming WebSocket alerts will appear here in real time from any tab.
                  </p>
                </div>
              ) : (
                liveAlerts.map((a, idx) => {
                  const isRestricted = a.geofence?.category === 'restricted_zone';
                  const isEntry = a.event_type === 'entry';
                  return (
                    <div
                      key={`${a.event_id}-${idx}`}
                      className={`rounded-xl p-3.5 border text-xs space-y-1.5 ${
                        isRestricted
                          ? 'bg-rose-950/60 border-rose-500/50'
                          : 'bg-slate-800/70 border-slate-700/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {isRestricted && <ShieldAlert className="w-4 h-4 text-rose-400" />}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isEntry
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {a.event_type}
                          </span>
                          <span className="font-semibold text-white text-sm">
                            {a.vehicle?.vehicle_number}
                          </span>
                        </div>
                        <span className="text-slate-400 font-mono">
                          {new Date(a.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-slate-300">
                        Zone: <strong className="text-white">{a.geofence?.geofence_name}</strong>{' '}
                        <span className="text-slate-400">({a.geofence?.category})</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-400 pt-0.5">
                        <span>Driver: {a.vehicle?.driver_name}</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                          <MapPin className="w-3 h-3" />
                          {a.location?.latitude?.toFixed(4)}, {a.location?.longitude?.toFixed(4)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
