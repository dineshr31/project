import React from 'react';
import {
  ShieldAlert,
  MapPin,
  Truck,
  Bell,
  History,
  Play,
  ArrowRight,
  Radio,
  Search,
} from 'lucide-react';

const STEPS = [
  {
    step: '01',
    icon: MapPin,
    title: 'Draw or Search Geofences',
    desc: 'Search any city or area on the map, enable Draw Mode, click vertices to sketch polygon zones (Delivery, Restricted, Toll, Customer), and edit, redraw, or delete them anytime.',
    color: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  },
  {
    step: '02',
    icon: Truck,
    title: 'Register Your Fleet',
    desc: 'Open the Vehicles tab to register trucks, vans, or cars with driver details, search your fleet, and inspect live GPS coordinates and zone status.',
    color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    step: '03',
    icon: Bell,
    title: 'Configure Alert Rules',
    desc: 'Select one or multiple geofences in the Alerts tab (or 1-click from the Map Inspector) to monitor Entry, Exit, or Both events for specific vehicles or your entire fleet.',
    color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  },
  {
    step: '04',
    icon: Play,
    title: 'Monitor Live (Manual or Auto Sim)',
    desc: 'Switch between Manual mode (click anywhere on the map to move a vehicle) and Auto Sim (vehicles drive along real OSRM streets and cross your alerted zones within seconds).',
    color: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
  },
  {
    step: '05',
    icon: History,
    title: 'Analyze Violation History',
    desc: 'Inspect all boundary crossings in the History tab with SVG activity charts, time-range presets, zone category filters, pagination, and CSV export.',
    color: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
  },
];

export default function LandingPage({
  onEnterMonitor,
  wsConnected,
  geofenceCount,
  vehicleCount,
}) {
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Subtle Top Bar */}
      <header className="border-b border-slate-800/80 px-6 py-4 flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <ShieldAlert className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-bold text-base tracking-tight">GeoFence Command</div>
            <div className="text-xs text-slate-400">Real-Time Spatial Monitoring System</div>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${
            wsConnected
              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60'
              : 'bg-amber-950/60 text-amber-300 border-amber-700/60'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'
            }`}
          />
          {wsConnected ? 'Backend Live' : 'Connecting to Backend...'}
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 sm:py-14 flex flex-col justify-center space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-semibold">
            <Radio className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
            PostGIS Spatial Engine • Real-Time WebSockets • OSRM Fleet Simulation
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Geofencing &amp; Real-Time{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400 bg-clip-text text-transparent">
              Fleet Alert System
            </span>
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Draw virtual boundaries on an interactive map, track vehicles in real time, and receive
            instant WebSocket alerts whenever a vehicle enters or exits a monitored zone.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={onEnterMonitor}
              className="group inline-flex items-center gap-2.5 px-8 py-3.5 rounded-xl text-base font-bold bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-xl shadow-indigo-600/30 transition-all cursor-pointer"
            >
              <span>Monitor</span>
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </button>

            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <strong className="text-white">{geofenceCount}</strong> Geofences Ready
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
                <strong className="text-white">{vehicleCount}</strong> Vehicles Registered
              </span>
            </div>
          </div>
        </div>

        {/* How to Use Steps */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400 flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-indigo-400" />
              How to Use This Application
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-3 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border ${item.color}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-600">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="font-semibold text-sm text-white">{item.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
