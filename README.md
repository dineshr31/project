# GeoFence Command — Full Project Documentation

A full-stack **Geofencing & Real-Time Vehicle Alert System** built with **Go (Golang)**, **PostgreSQL + PostGIS**, **WebSockets**, **React (Vite + Tailwind CSS + Leaflet)**, and **Docker Compose**.

---

## 1. Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         Docker Compose Network                          │
│                                                                         │
│  ┌──────────────────────┐        HTTP / WS        ┌──────────────────┐  │
│  │  Frontend (Nginx)    │ ──────────────────────► │   Go Backend     │  │
│  │  React + Vite +      │   /geofences, /vehicles │   gorilla/mux    │  │
│  │  Tailwind + Leaflet  │   /alerts, /violations  │   gorilla/ws     │  │
│  │  Host Port: 3002     │   /simulation, /ws/*    │   Host Port:8082 │  │
│  └──────────────────────┘                         └────────┬─────────┘  │
│                                                            │            │
│  ┌──────────────────────┐   POST /vehicles/location        │ SQL +      │
│  │  Go Fleet Simulator  │ ─────────────────────────────────┤ PostGIS    │
│  │  OSRM Road Routing   │   GET /simulation                │            │
│  └──────────────────────┘                                  ▼            │
│                                                   ┌──────────────────┐  │
│                                                   │ PostgreSQL 16 +  │  │
│                                                   │ PostGIS 3.4      │  │
│                                                   │ Host Port: 5433  │  │
│                                                   └──────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Technology Stack
- **Backend**: Go 1.21 (`github.com/gorilla/mux`, `github.com/gorilla/websocket`, `github.com/lib/pq`, `github.com/rs/cors`, `golang.org/x/time/rate`, standard library `log/slog`)
- **Database**: PostgreSQL 16 + PostGIS 3.4 (`ST_GeomFromText`, `ST_SetSRID`, `ST_MakePoint`, `ST_Contains`, GIST spatial indexes)
- **Frontend**: React 18, Vite 5, Tailwind CSS 3, React-Leaflet 4 + Leaflet, `lucide-react`, `react-hot-toast`
- **Simulator**: Standalone Go service using OSRM (`router.project-osrm.org`) for road-following multi-vehicle simulation
- **Infrastructure**: Docker & Docker Compose, Nginx reverse proxy

---

## 2. Project Directory Structure

```text
a3/
├── docker-compose.yml              # Orchestrates postgis, backend, frontend, simulator
├── README.md                       # Original assessment specification
├── README1.md                      # Detailed project & architecture documentation
├── SETUP.md                        # Setup guide & curl API examples
├── scripts/
│   └── demo.sh                     # Health check + demo data seeder script
├── backend/
│   ├── Dockerfile                  # Multi-stage Go build (builds /app/server & /app/seed)
│   ├── go.mod / go.sum             # Go module dependencies
│   ├── main.go                     # Entrypoint, slog logging, routes, rate limiter, graceful shutdown
│   ├── cmd/seed/main.go            # CLI seeder for sample geofences, vehicles, and alert rules
│   ├── db/database.go              # Auto-enables PostGIS, creates tables & spatial/B-tree indexes
│   ├── geo/
│   │   ├── geo.go                  # Category/LatLng/Polygon validation, WKT conversion, state diff, rule matching
│   │   └── geo_test.go             # Unit tests for geo helpers
│   ├── middleware/
│   │   ├── ratelimit.go            # Per-IP token-bucket rate limiter (POST /vehicles/location)
│   │   └── ratelimit_test.go       # Unit tests for rate limiter
│   ├── models/models.go            # JSON-tagged Go structs matching API & WebSocket specs
│   ├── websocket/hub.go            # Concurrent-safe hubs: GlobalHub (/ws/alerts) & LocationHub (/ws/locations)
│   └── handlers/
│       ├── helpers.go              # writeJSON & writeError helpers
│       ├── geofences.go            # POST /geofences, GET /geofences
│       ├── geofences_test.go       # HTTP validation tests for CreateGeofence
│       ├── vehicles.go             # POST /vehicles, GET /vehicles
│       ├── location.go             # Transactional POST /vehicles/location & GET /vehicles/location/{id}
│       ├── alerts.go               # POST /alerts/configure, GET /alerts
│       ├── violations.go           # GET /violations/history (filters + pagination)
│       └── simulation.go           # GET /simulation, POST /simulation (atomic toggle)
├── simulator/
│   ├── Dockerfile                  # Multi-stage Go build for simulator
│   ├── go.mod
│   └── main.go                     # OSRM road-routing fleet simulator
└── frontend/
    ├── Dockerfile                  # Node build -> Nginx Alpine runtime
    ├── nginx.conf                  # Serves SPA + proxies REST & /ws/* to backend:8080
    ├── vite.config.js              # Local dev proxy configuration
    ├── package.json
    └── src/
        ├── App.jsx                 # Shell, dark header, WS /ws/alerts & /ws/locations, slide-over drawer
        ├── api.js                  # REST fetch wrappers & WebSocket URL builder
        └── components/
            ├── MapView.jsx         # Full-bleed Leaflet map, floating glass dock, draw mode, telemetry HUD, zone inspector
            ├── GeofenceForm.jsx    # Save geofence modal (auto-closes polygon)
            ├── VehiclePanel.jsx    # Fleet KPIs, search/type filter, vehicle registration & inspection
            ├── AlertPanel.jsx      # Multi-geofence alert rule builder, active rules table, live alerts feed
            └── ViolationHistory.jsx# Pure-SVG charts, time presets, analytical filters, pagination, CSV export
```

---

## 3. Database Schema (PostgreSQL + PostGIS)

Initialized automatically in `backend/db/database.go` (`CREATE EXTENSION IF NOT EXISTS postgis`):

1. **`geofences`**
   - `id` (SERIAL PK, formatted in API as `geo_<id>`), `name`, `description`, `category` (`delivery_zone | restricted_zone | toll_zone | customer_area`), `boundary` (`GEOMETRY(Polygon, 4326)`), `coordinates_json` (`JSONB`), `status`, `created_at`
   - **Index**: `idx_geofences_boundary` (`GIST (boundary)`)
2. **`vehicles`**
   - `id` (SERIAL PK, formatted as `veh_<id>`), `vehicle_number` (UNIQUE), `driver_name`, `vehicle_type`, `phone`, `status`, `created_at`
3. **`vehicle_locations`**
   - `id` (SERIAL PK), `vehicle_id` (FK → `vehicles.id`), `latitude`, `longitude`, `point` (`GEOMETRY(Point, 4326)`), `recorded_at`, `created_at`
   - **Indexes**: `idx_vehicle_locations_point` (`GIST (point)`), `idx_vehicle_locations_vehicle_id` (`(vehicle_id)`)
4. **`vehicle_geofence_state`**
   - Composite PK `(vehicle_id, geofence_id)`, `is_inside` (`BOOLEAN`), `updated_at`
   - Tracks each vehicle's previous containment state to accurately detect `entry` and `exit` transitions.
5. **`alert_rules`**
   - `id` (SERIAL PK, formatted as `alert_<id>`), `geofence_id` (FK → `geofences.id`), `vehicle_id` (nullable — `NULL` applies to all vehicles), `event_type` (`entry | exit | both`), `status`, `created_at`
6. **`violations`**
   - `id` (SERIAL PK, formatted as `viol_<id>`), `vehicle_id`, `geofence_id`, `event_type`, `latitude`, `longitude`, `recorded_at`, `created_at`
   - **Index**: `idx_violations_vehicle_geofence` (`(vehicle_id, geofence_id)`)

---

## 4. Backend Design & API Endpoints

Every API response measures handler execution time with `time.Now()` / `time.Since(start).Nanoseconds()` and returns `"time_ns"` as a string.

### Core REST Endpoints
| Method | Path | Description |
| :--- | :--- | :--- |
| `POST` | `/geofences` | Validates name, category, `>= 4` points, closed ring (`first == last`), `>= 3` distinct vertices, finite WGS84 bounds; converts `[lat, lng]` → PostGIS `(lng, lat)` WKT |
| `GET` | `/geofences` | Lists geofences with optional `?category=` filter |
| `POST` | `/vehicles` | Registers a new vehicle (`vehicle_number`, `driver_name`, `vehicle_type`, `phone`) |
| `GET` | `/vehicles` | Lists all registered vehicles |
| `POST` | `/vehicles/location` | Rate-limited (per-IP token bucket). Runs inside a **PostgreSQL transaction**: inserts location, queries `ST_Contains`, diffs against `vehicle_geofence_state`, upserts new states, records `violations`, and asynchronously broadcasts matching alerts over `/ws/alerts` + live position over `/ws/locations` |
| `GET` | `/vehicles/location/{vehicle_id}` | Returns latest recorded coordinates and currently containing geofences |
| `POST` | `/alerts/configure` | Creates an alert rule for a `geofence_id`, optional `vehicle_id`, and `event_type` (`entry | exit | both`) |
| `GET` | `/alerts` | Lists alert rules with optional `?geofence_id=&vehicle_id=` filters |
| `GET` | `/violations/history` | Paginated (`limit` default 50 / max 500, `offset`) with `vehicle_id`, `geofence_id`, `start_date`, `end_date`, plus optional `event_type` and `category` filters |

### Additional Operational Endpoints
- `GET /health` — Healthcheck returning `{"status":"ok","time_ns":"..."}`
- `GET /simulation` & `POST /simulation` — Atomic toggle (`{enabled: bool}`) controlling the fleet simulator
- `GET /ws/alerts` — Real-time alert WebSocket hub (`event_id`, `event_type`, `timestamp`, `vehicle`, `geofence`, `location`)
- `GET /ws/locations` — Real-time vehicle position stream for smooth multi-vehicle map updates

---

## 5. Frontend Capabilities

1. **Full-Bleed Map Command Center (`MapView.jsx`)**
   - **Collapsible Glassmorphic Control Dock**: Switch between **Manual** (click map or enter lat/lng) and **Auto Sim** (road-following fleet simulator).
   - **Interactive Polygon Drawing**: Click to place vertices with live dashed preview, Undo/Clear, auto-closing on save, and category color coding (`delivery_zone` blue, `restricted_zone` red, `toll_zone` orange, `customer_area` green).
   - **Auto-Fit & Layer Switcher**: Automatically frames geofences on load/creation; switch between **Street**, **Dark**, and **Satellite** map tiles.
   - **Custom Directional Vehicle Markers**: `L.divIcon` navigation icons rotated by heading, with pulsing red rings inside `restricted_zone`s and 20-point movement trails.
   - **Selected Vehicle Telemetry HUD**: Bottom dark-slate bar showing coordinates, relative ping age, trail distance (`km`), and current zone badge.
   - **Geofence Click Inspector**: Click any polygon to see live vehicles inside, active alert rules, and a 1-click **Add Alert Rule** button.
2. **Vehicles Dashboard (`VehiclePanel.jsx`)**
   - KPI summary cards (Total Fleet, Active GPS Tracked, Currently Inside Zones), search & vehicle-type filter, registration form, and click-to-inspect location details.
3. **Alert Rules & Live Stream (`AlertPanel.jsx` + `App.jsx`)**
   - **Multi-Geofence Rule Builder**: Select multiple geofences at once via checklist (with Select All / Clear) to create rules in parallel.
   - **Live Notifications**: Top-right `react-hot-toast` popups (highlighted for `restricted_zone`), Alerts tab feed, Map floating ticker, and a global **Stream** slide-over drawer accessible from any tab.
4. **Analytical Violation History (`ViolationHistory.jsx`)**
   - Pure-SVG Entry/Exit split bar and 8-bucket activity timeline chart.
   - Quick time presets (**Last 1h**, **Last 24h**, **Last 7d**, **All Time**), filters for Vehicle, Geofence, Event Type, Zone Category, Date Range, pagination, and **CSV Export**.

---

## 6. Running & Testing

### Start Full Stack (Docker Compose)
```bash
docker compose up --build -d
```
- **Frontend**: http://localhost:3002
- **Backend API**: http://localhost:8082
- **PostgreSQL + PostGIS**: `localhost:5433` (`postgres`/`postgres`, db: `geofence_db`)

### Seed Demo Data
```bash
docker compose exec backend /app/seed --api http://localhost:8080
```

### Run Backend Unit Tests
```bash
cd backend
go test -v ./...
```
*(Or via Docker: `docker run --rm -v ${PWD}:/app -w /app golang:1.21-alpine go test -v ./...`)*

---

## 7. Known Gaps & Production Scaling Roadmap

- **Authentication**: Add JWT or API-key middleware for multi-tenant/production access control.
- **List Pagination**: Extend `limit`/`offset` pagination to `GET /geofences`, `GET /vehicles`, and `GET /alerts` (currently implemented on `GET /violations/history`).
- **Horizontal Scaling**: Replace the in-memory WebSocket hubs with Redis Pub/Sub so multiple backend replicas can broadcast alerts to all connected clients.
- **High-Throughput GPS Ingestion**: Place Kafka / NATS / Redis Streams in front of location processing, partition `vehicle_locations` with TimescaleDB, and pre-filter geofences with an in-memory R-tree / H3 spatial index before hitting PostGIS.
