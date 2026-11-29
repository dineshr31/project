================================================================================
GEOFENCING & REAL-TIME ALERT SYSTEM — COMPLETE PROJECT GUIDE (A TO Z)
================================================================================

This guide explains every layer of this repository from first principles—from a
10-year-old overview all the way to an architectural and algorithmic deep dive.
Every file path, function name, struct, database table, and port referenced
below comes directly from the actual code in this repository.


================================================================================
1. LEVEL 1: EXPLAIN IT LIKE I'M 10 (THE BIG PICTURE)
================================================================================

WHAT DOES THIS PROJECT DO?
--------------------------
Imagine you run a delivery company with trucks and vans driving around a city.
You want to draw invisible "fences" on a map around important places—like:
  - A Delivery Zone (where drivers are supposed to drop off packages)
  - A Restricted Zone (a dangerous or private area where trucks must NEVER go)
  - A Toll Zone (where trucks pay a road fee)
  - A Customer Area (where VIP customers live)

This project is a live control-room website and brain that:
  1. Lets you draw those invisible fences ("geofences") on a real map.
  2. Lets you register vehicles (trucks, cars, vans) and see them on the map.
  3. Watches every vehicle's GPS location in real time (either when you click
     on the map to move a truck, or when the built-in simulator drives them
     along real streets).
  4. Immediately rings an alarm (a pop-up toast + live alert feed) the moment
     a vehicle crosses INTO or OUT OF a fence you are watching.
  5. Writes every crossing into a permanent logbook so you can look back at
     the history later.


THE REAL-WORLD ANALOGY: THE SECURITY GUARD AT AN AIRPORT
--------------------------------------------------------
Think of this whole system like a modern airport control room:

  1. THE MAP TABLE (Frontend — React + Leaflet):
     This is the big glass table in the control room. On it, you draw colored
     chalk lines around runways, baggage areas, and "NO ENTRY" zones. You can
     also see little toy airplanes/trucks moving across the table in real time.

  2. THE DISPATCHER (Backend — Go API Server):
     Whenever a truck radios in its GPS position ("I am at latitude X,
     longitude Y!"), the Dispatcher receives the message, checks the rulebook,
     and asks the Map Expert if that spot is inside any chalk lines.

  3. THE MAP EXPERT (Database — PostgreSQL + PostGIS):
     The Map Expert has a giant filing cabinet AND a super-fast geometry ruler.
     It remembers every fence shape, every truck, where each truck was 5 seconds
     ago, and every rule. In a fraction of a millisecond, it answers:
     "Yes! Truck #1 just stepped INSIDE the Restricted Zone!"

  4. THE INTERCOM / LOUDSPEAKER (WebSockets):
     Instead of the control-room screen asking "Any news? Any news?" every
     second, the Dispatcher keeps a live intercom open. The instant a truck
     crosses a line, the Dispatcher shouts over the intercom:
     "ALERT! Truck KA-01-AB-1234 ENTERED Airside Restricted Zone!"
     Every open browser tab hears it immediately.

  5. THE TEST DRIVER (Simulator):
     If you don't have real trucks driving around right now, you can flip a
     switch ("Auto Sim") and a robot driver drives your vehicles along real
     city roads in and out of your fences so you can watch the alarms work.


================================================================================
2. LEVEL 2: BEGINNER GUIDE (THE BUILDING BLOCKS)
================================================================================

TECH STACK EXPLAINED SIMPLY
---------------------------

Backend (The Brain & API)
  - Go (Golang) 1.21:
      A fast, compiled programming language built by Google. Used here for the
      REST API server, the demo data seeder, and the fleet simulator because it
      handles many concurrent connections (goroutines) with very low memory.
  - github.com/gorilla/mux:
      A URL router for Go. It matches incoming HTTP requests (like
      POST /geofences or GET /vehicles/location/veh_1) to the right Go handler
      function.
  - github.com/gorilla/websocket:
      A library that upgrades normal HTTP connections into persistent two-way
      WebSocket channels (/ws/alerts and /ws/locations) so the server can push
      real-time updates to browsers.
  - github.com/lib/pq:
      The PostgreSQL database driver for Go's standard database/sql package. It
      lets Go run SQL and PostGIS queries against Postgres.
  - github.com/rs/cors:
      Cross-Origin Resource Sharing middleware. Allows the frontend (running on
      a different port or domain like localhost:3002 or Vercel) to call the
      backend API without being blocked by browser security rules.
  - golang.org/x/time/rate:
      A token-bucket rate-limiting library. Prevents any single client IP from
      flooding POST /vehicles/location with too many requests per second.
  - log/slog (Go standard library):
      Writes structured JSON logs (timestamps, log levels, key-value fields)
      for easier debugging in Docker containers.

Database (Memory & Spatial Math)
  - PostgreSQL 16:
      A reliable relational database that stores tables for geofences, vehicles,
      GPS locations, alert rules, and violation history.
  - PostGIS 3.4:
      A geospatial extension for PostgreSQL. It adds geometry types (Polygon,
      Point) and spatial functions like ST_Contains and GIST spatial indexes so
      the database—not slow application loops—computes point-in-polygon checks.

Frontend (The Interactive Dashboard)
  - React 18:
      A JavaScript UI library that builds the interface out of reusable
      components (MapView, VehiclePanel, AlertPanel, ViolationHistory) and
      updates the screen automatically when WebSocket data arrives.
  - Vite 5:
      A fast frontend build tool and local dev server that bundles JSX and CSS
      into optimized static files for production.
  - Tailwind CSS 3:
      A utility-first CSS framework (classes like bg-slate-900, rounded-xl,
      backdrop-blur-md) used to style the entire UI without writing custom CSS
      files for every component.
  - Leaflet & React-Leaflet 4:
      An interactive mapping library. Displays OpenStreetMap, CARTO Dark, and
      Esri Satellite map tiles, polygon geofences, dashed vehicle trails, and
      custom directional vehicle icons.
  - lucide-react:
      Clean, lightweight SVG icon library (trucks, bells, filters, map pins).
  - react-hot-toast:
      Displays non-blocking pop-up toast notifications whenever an API call
      succeeds/fails or a live geofence alert arrives over WebSocket.

External APIs & Infrastructure
  - OpenStreetMap / CARTO / Esri Tile Servers:
      Provide the map background images rendered by Leaflet in the browser.
  - OSRM (router.project-osrm.org):
      Open Source Routing Machine. Used by simulator/main.go to snap patrol
      waypoints onto real drivable city streets instead of moving in fake
      straight lines.
  - Docker & Docker Compose:
      Packages PostGIS, the Go backend, the Nginx+React frontend, and the Go
      simulator into isolated containers started with one command.
  - Nginx (nginx:alpine):
      Serves the compiled React HTML/JS/CSS files and acts as a reverse proxy,
      forwarding API and WebSocket (/ws/*) requests to backend:8080.


COMPLETE PROJECT MAP
--------------------

c:\Projects\a3\
├── .gitignore                        # Excludes node_modules/, dist/, .env, *.exe, logs
├── docker-compose.yml                # Defines 4 services: postgis, backend, frontend, simulator
├── README.md                         # Original assessment specification & submission checklist
├── README11.md                       # Supplemental project summary notes
├── SETUP.md                          # Setup instructions, curl examples, E2E test script
├── PROJECT_COMPLETE_GUIDE.txt        # This A-to-Z architectural & educational guide
│
├── scripts/
│   └── demo.sh                       # Checks /health, runs seeder, verifies /geofences & /vehicles
│
├── backend/
│   ├── Dockerfile                    # Multi-stage build: compiles /app/server and /app/seed
│   ├── go.mod / go.sum               # Go dependencies and checksums
│   ├── main.go                       # Server entrypoint, routes, CORS, rate limit, graceful shutdown
│   ├── cmd/
│   │   └── seed/main.go              # CLI tool to seed 3 geofences, 3 vehicles, and alert rules
│   ├── db/
│   │   └── database.go               # Connects to Postgres, enables PostGIS, creates tables/indexes
│   ├── geo/
│   │   ├── geo.go                    # Validation (lat/lng, polygon), WKT builder, state diff, matcher
│   │   └── geo_test.go               # Unit tests for geo.go functions
│   ├── models/
│   │   └── models.go                 # Go structs with JSON tags matching the strict API contract
│   ├── middleware/
│   │   ├── ratelimit.go              # Per-IP token-bucket rate limiter middleware
│   │   └── ratelimit_test.go         # Unit tests for 200 OK vs 429 Too Many Requests
│   ├── websocket/
│   │   └── hub.go                    # GlobalHub (/ws/alerts) and LocationHub (/ws/locations)
│   └── handlers/
│       ├── helpers.go                # writeJSON and writeError HTTP response helpers
│       ├── geofences.go              # POST /geofences and GET /geofences handlers
│       ├── geofences_test.go         # HTTP validation tests for CreateGeofence
│       ├── vehicles.go               # POST /vehicles and GET /vehicles handlers
│       ├── location.go               # Transactional POST /vehicles/location & GET /vehicles/location/{id}
│       ├── alerts.go                 # POST /alerts/configure and GET /alerts handlers
│       ├── violations.go             # GET /violations/history with dynamic SQL filters & pagination
│       └── simulation.go             # GET /simulation and POST /simulation atomic toggle
│
├── simulator/
│   ├── Dockerfile                    # Multi-stage build for /app/simulator
│   ├── go.mod                        # Zero-external-dependency Go module for simulator
│   └── main.go                       # Polls /simulation, fetches OSRM street routes, posts GPS ticks
│
└── frontend/
    ├── .dockerignore                 # Excludes node_modules and dist from Docker build context
    ├── Dockerfile                    # Builds Vite bundle in node:20-alpine, serves with nginx:alpine
    ├── nginx.conf                    # SPA fallback + reverse proxy for REST endpoints and /ws/*
    ├── index.html                    # HTML shell loading Leaflet CSS from CDN and /src/main.jsx
    ├── package.json                  # Frontend dependencies and npm scripts
    ├── postcss.config.js             # PostCSS pipeline with Tailwind and Autoprefixer
    ├── tailwind.config.js            # Tailwind content paths
    ├── vite.config.js                # Local dev server (port 5173) with proxy to localhost:8080
    └── src/
        ├── main.jsx                  # Mounts <App /> into #root
        ├── index.css                 # Tailwind directives + .leaflet-container full-height rule
        ├── api.js                    # Fetch wrappers for all REST endpoints + getWsUrl()
        ├── App.jsx                   # Top bar, tabs, WebSocket listeners, slide-over alert drawer
        └── components/
            ├── MapView.jsx           # Full-bleed map, glass dock, polygon draw, HUD, zone inspector
            ├── GeofenceForm.jsx      # Modal to name, categorize, and save a drawn polygon
            ├── VehiclePanel.jsx      # Fleet KPIs, search/filter, vehicle registration & inspection
            ├── AlertPanel.jsx        # Multi-geofence alert rule builder, rules table, live feed
            └── ViolationHistory.jsx  # SVG analytics, time presets, filters, pagination, CSV export


STEP-BY-STEP JOURNEY: WHAT HAPPENS WHEN A VEHICLE ENTERS A RESTRICTED ZONE?
---------------------------------------------------------------------------
Let's trace a single real-world scenario from click to alarm:

  Step 1: The user opens http://localhost:3002 in their browser.
          Nginx serves index.html and the React bundle. App.jsx loads all
          existing geofences, vehicles, and alert rules, and opens two
          WebSockets: /ws/alerts and /ws/locations.

  Step 2: In MapView.jsx, the user switches Tracking Mode to "Manual", clicks
          a vehicle (e.g. KA-01-AB-1234 / veh_1) in the Fleet list, and clicks
          inside a red Restricted Zone polygon on the map.

  Step 3: MapView.jsx calls updateVehicleLocation() in api.js, sending
          POST /vehicles/location with { vehicle_id, latitude, longitude, timestamp }.

  Step 4: Nginx forwards POST /vehicles/location to backend:8080.
          The rate limiter (middleware/ratelimit.go) confirms this IP hasn't
          exceeded 30 req/s (burst 60).

  Step 5: UpdateVehicleLocation() in handlers/location.go starts a PostgreSQL
          transaction (BeginTx). It saves the GPS point into vehicle_locations
          and runs PostGIS ST_Contains() to find all geofences containing that
          point.

  Step 6: It reads the vehicle's previous state from vehicle_geofence_state
          (previously: is_inside = false) and compares it with the current
          containment list via geo.DiffGeofenceStates(). It detects an "entry"
          transition!

  Step 7: Inside the same transaction, it updates vehicle_geofence_state to
          is_inside = true, inserts a new record into violations, and queries
          alert_rules to see if an active rule monitors that zone and vehicle.

  Step 8: The transaction commits (tx.Commit()). Immediately, two background
          goroutines run:
            - ws.BroadcastAlert() pushes the alert JSON to GlobalHub (/ws/alerts).
            - ws.BroadcastLocation() pushes the new position to LocationHub (/ws/locations).
          Meanwhile, the HTTP response returns immediately with time_ns.

  Step 9: App.jsx receives the WebSocket message on /ws/alerts, pops a red
          toast notification ("RESTRICTED ZONE ALERT: KA-01-AB-1234 ENTRY ..."),
          and adds it to the Map's floating Live Alert Stream, the Stream
          drawer, and the Alerts tab feed.

================================================================================
3. LEVEL 3: INTERMEDIATE DEVELOPER GUIDE (HOW IT ACTUALLY WORKS)
================================================================================

SYSTEM ARCHITECTURE DIAGRAM
---------------------------

  +---------------------+           +-----------------------------------------+
  |   Browser Client    |           |            Docker Network               |
  |  React 18 + Leaflet |           |                                         |
  +----------+----------+           |  +-----------------------------------+  |
             |                      |  |  frontend (nginx:alpine)          |  |
             | HTTP :3002           |  |  - Serves /usr/share/nginx/html   |  |
             +--------------------->|  |  - Proxies /geofences, /vehicles, |  |
             | WS :3002/ws/alerts   |  |    /alerts, /violations,          |  |
             | WS :3002/ws/locations|  |    /simulation, /ws/*             |  |
             |                      |  +-----------------+-----------------+  |
             |                      |                    |                    |
             |                      |                    v HTTP/WS :8080      |
             |                      |  +-----------------------------------+  |
             |                      |  |  backend (Go /app/server)         |  |
             |                      |  |  - gorilla/mux + rs/cors          |  |
             |                      |  |  - RateLimiter (POST /location)   |  |
             |                      |  |  - GlobalHub   (/ws/alerts)       |  |
             |                      |  |  - LocationHub (/ws/locations)    |  |
             |                      |  +--------+------------------+-------+  |
             |                      |           ^                  |          |
             |   GET /simulation    |           |                  | SQL +    |
             |   POST /location     |  +--------+--------+         | PostGIS  |
             |                      |  | simulator       |         v          |
             |                      |  | (Go binary)     |  +--------------+  |
             |                      |  +--------+--------+  | postgis      |  |
             |                      |           |           | PG16+PostGIS |  |
             |                      |           v           | Port :5433   |  |
             |                      |  OSRM Public API      +--------------+  |
             |                      |  (router.project-osrm.org)              |
             +----------------------+-----------------------------------------+


FILE-BY-FILE CODE WALKTHROUGH
-----------------------------

--- A. INFRASTRUCTURE & ROOT FILES ---

1. docker-compose.yml
   - Services:
     * postgis: Uses postgis/postgis:16-3.4. Exposes 5433:5432, persists data in
       named volume `pgdata`, and defines a `pg_isready -U postgres -d geofence_db`
       healthcheck every 5s.
     * backend: Built from ./backend. Exposes 8082:8080, depends on postgis
       (`condition: service_healthy`), and receives DB_HOST=postgis, DB_PORT=5432,
       DB_USER=postgres, DB_PASSWORD=postgres, DB_NAME=geofence_db.
     * frontend: Built from ./frontend. Exposes 3002:80, depends on backend.
     * simulator: Built from ./simulator. Receives API_URL=http://backend:8080
       and INTERVAL_MS=2000, depends on backend.

2. frontend/nginx.conf
   - Serves the built React SPA (`try_files $uri $uri/ /index.html;`) on port 80.
   - Reverse-proxies `/geofences`, `/vehicles`, `/alerts`, `/violations`, and
     `/simulation` to `http://backend:8080`.
   - Proxies `/ws` with `proxy_http_version 1.1`, `Upgrade`, `Connection "upgrade"`,
     and `proxy_read_timeout 86400` so WebSocket connections stay open 24 hours.

--- B. BACKEND (/backend) ---

1. backend/main.go
   - Configures `slog.NewJSONHandler` as the default structured logger.
   - Reads DB connection env vars (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`,
     `DB_NAME`) and calls `db.InitDB(connStr)`.
   - Initializes `middleware.NewRateLimiter(rateLimit, rateBurst)` using
     `LOCATION_RATE_LIMIT` (default 30 req/s) and `LOCATION_RATE_BURST` (default 60).
   - Registers all routes on `mux.NewRouter()`:
     * GET  /health
     * POST /geofences, GET /geofences
     * POST /vehicles, GET /vehicles
     * POST /vehicles/location (wrapped with `locationLimiter.Middleware`)
     * GET  /vehicles/location/{vehicle_id}
     * POST /alerts/configure, GET /alerts
     * GET  /violations/history
     * GET  /ws/alerts, GET /ws/locations
     * GET  /simulation, POST /simulation
   - Wraps the router with `cors.AllowAll().Handler(r)`.
   - Starts an `http.Server` (`ReadHeaderTimeout: 10s`) and listens for `SIGINT` /
     `SIGTERM` to call `srv.Shutdown(ctx)` with a 10-second graceful timeout.

2. backend/db/database.go
   - `InitDB(connStr string)`: Opens `sql.Open("postgres", connStr)`, pings the
     DB, executes `CREATE EXTENSION IF NOT EXISTS postgis`, creates 6 tables
     (`geofences`, `vehicles`, `vehicle_locations`, `vehicle_geofence_state`,
     `alert_rules`, `violations`), and creates 4 indexes (`idx_geofences_boundary`,
     `idx_vehicle_locations_point`, `idx_vehicle_locations_vehicle_id`,
     `idx_violations_vehicle_geofence`).
   - `GetDB() *sql.DB`: Returns the shared package-level connection pool.

3. backend/models/models.go
   - Defines JSON-serializable structs: `Geofence`, `Vehicle`, `LocationUpdate`,
     `CurrentGeofence`, `AlertRule`, `Violation`, and `WebSocketAlert` (with nested
     `Vehicle`, `Geofence`, and `Location` structs matching the exact WS spec).

4. backend/geo/geo.go (and geo_test.go)
   - `ValidateCategory(category string)`: Checks against `ValidCategories`
     (`delivery_zone`, `restricted_zone`, `toll_zone`, `customer_area`).
   - `ValidateLatLng(lat, lng float64)`: Rejects `NaN`/`Inf` and enforces
     `lat in [-90, 90]`, `lng in [-180, 180]`.
   - `ValidatePolygon(coords [][]float64)`: Enforces `>= 4` points, exact 2-element
     `[lat, lng]` pairs, closed ring (`first == last`), and `>= 3` distinct vertices.
   - `ToWKT(coords [][]float64)`: Formats `"POLYGON((lng lat, ...))"`, swapping
     API `[lat, lng]` to PostGIS `(lng, lat)`.
   - `DiffGeofenceStates(previousState map[int]bool, currentIDs []int)`: Pure
     function returning `(entries []int, exits []int)`.
   - `MatchesAlertRule(...)`: Pure helper verifying geofence ID, optional vehicle
     ID, and event type (`both` or exact match).

5. backend/middleware/ratelimit.go (and ratelimit_test.go)
   - `RateLimiter`: Maintains a mutex-protected `visitors` map keyed by client IP,
     creating a `rate.NewLimiter(rps, burst)` per IP.
   - `cleanupLoop()`: Runs every 5 minutes in a goroutine to evict IPs unseen
     for > 10 minutes.
   - `Middleware(next)`: Returns HTTP 429 JSON `{"error":"rate limit exceeded","time_ns":"..."}`
     when `Allow()` returns false.

6. backend/websocket/hub.go
   - Defines `hub` struct (`clients map[*gorillaws.Conn]bool`, `broadcast chan []byte`,
     `register`, `unregister`, `mu sync.RWMutex`).
   - `init()` creates two singleton hubs and starts their `Run()` goroutines:
     * `GlobalHub` (for `/ws/alerts`, buffer 256)
     * `LocationHub` (for `/ws/locations`, buffer 512)
   - `HandleWebSocket` and `HandleLocationWebSocket` delegate to `serveHub`, which
     upgrades HTTP using `CheckOrigin: true` and spawns a reader goroutine to
     detect client disconnects cleanly.
   - `BroadcastAlert` and `BroadcastLocation` marshal payloads to JSON and push
     to the respective hub's `broadcast` channel.

7. backend/handlers/
   - `helpers.go`: `writeJSON(w, status, data)` and `writeError(w, status, message)`.
   - `geofences.go`: `CreateGeofence` validates input with `geo`, converts to WKT,
     inserts into `geofences` with `ST_GeomFromText($4, 4326)` and JSONB, returns
     `geo_<id>` + `time_ns`. `GetGeofences` supports optional `?category=`.
     `UpdateGeofence` (`PUT /geofences/{geofence_id}`) updates metadata and
     optional new polygon coordinates; `DeleteGeofence` (`DELETE /geofences/{geofence_id}`)
     cleanly removes dependent `alert_rules`, `vehicle_geofence_state`,
     `violations`, and the geofence inside a transaction.
   - `vehicles.go`: `CreateVehicle` validates required fields and inserts into
     `vehicles` (returning `veh_<id>`). `GetVehicles` lists all vehicles ordered
     by `created_at DESC`.
   - `location.go`:
     * `parseVehicleID(raw)` strips optional `"veh_"` prefix and parses int.
     * `UpdateVehicleLocation`: Validates lat/lng, begins a DB transaction
       (`BeginTx`), verifies vehicle, inserts into `vehicle_locations`, runs
       `ST_Contains`, reads `vehicle_geofence_state`, computes transitions via
       `geo.DiffGeofenceStates`, upserts `vehicle_geofence_state`, inserts into
       `violations`, queries `alert_rules`, commits `tx`, and broadcasts WS alerts
       and live location asynchronously.
     * `GetVehicleLocation`: Reads latest location (`ORDER BY recorded_at DESC LIMIT 1`)
       and current containing geofences via `ST_Contains`.
   - `alerts.go`: `ConfigureAlert` validates `geofence_id`, optional `vehicle_id`,
     and `event_type` (`entry|exit|both`), inserts into `alert_rules` (`alert_<id>`).
     `GetAlerts` joins `geofences` and left-joins `vehicles` with optional filters.
     `DeleteAlert` (`DELETE /alerts/{alert_id}`) deletes a configured rule.
   - `violations.go`: `GetViolationHistory` dynamically builds `WHERE` clauses for
     `vehicle_id`, `geofence_id`, `start_date`, `end_date`, `event_type`, and
     `category`, counts `total_count`, and applies `LIMIT` (default 50, max 500) +
     `OFFSET`.
   - `simulation.go`: Uses `atomic.Bool` (`simulationEnabled` & `simResetRequested`)
     for lock-free `GET /simulation` and `POST /simulation`, and runs
     `StartEmbeddedSimulator(port)` when `EMBED_SIMULATOR=true` (used in
     single-container cloud deployments like Render). When switched ON, it
     resets vehicle tracks to `Index = 0` just outside alerted fences
     (`0.68 * span`) with an adaptive step so vehicles enter within ~4-5 seconds.

8. backend/cmd/seed/main.go
   - Standalone CLI built into `/app/seed`. Posts 3 sample geofences (Indiranagar
     Delivery Zone, Airside Restricted Zone, MG Road Customer Area), 3 vehicles,
     and 3 wildcard alert rules (`both`).

--- C. SIMULATOR (/simulator) ---

1. simulator/main.go
   - Polls `GET /simulation` every `INTERVAL_MS` (default 2000ms). When `enabled`
     is false, it skips posting locations so manual map clicking is never
     overwritten; when toggled ON, it resets tracks to `Index = 0` (`outsideA`).
   - Refreshes `/vehicles`, `/geofences`, and `/alerts` every 15 seconds.
   - `targetGeofencesForVehicle()` filters to geofences with active alert rules
     matching each vehicle (falling back to all geofences if no rules exist).
   - `buildWaypoints()` visits EVERY target geofence (`outsideA -> center ->
     outsideB` for each, starting at `0.68 * span` so entry fires within 5s).
   - `fetchOSRMRoute()` snaps waypoints onto real streets via OSRM, and
     `resamplePath()` interpolates using `haversineMeters()` with an adaptive
     first-leg step.

--- D. FRONTEND (/frontend) ---

1. frontend/src/api.js
   - Uses `VITE_API_URL` if set, otherwise `""` (relative paths for Nginx/Vite
     proxy).
   - Exports `getWsUrl(path)` plus async wrappers: `createGeofence`, `getGeofences`,
     `createVehicle`, `getVehicles`, `updateVehicleLocation`, `getVehicleLocation`,
     `configureAlert`, `getAlerts`, `getViolationHistory`, `getSimulationStatus`,
     `setSimulationStatus`.

2. frontend/src/App.jsx
   - Manages global state (`activeTab`, `geofences`, `vehicles`, `vehicleLocations`,
     `vehicleTrails` up to 20 points per vehicle, `selectedVehicleId`, `alerts`,
     `liveAlerts`, `wsConnected`, `simulationEnabled`, `drawerOpen`).
   - Maintains two auto-reconnecting WebSockets (`/ws/alerts` and `/ws/locations`).
   - Renders the dark-slate header, tab switcher, **Stream** slide-over drawer,
     and active tab component.

3. frontend/src/components/MapView.jsx
   - Full-bleed `MapContainer` with `MapClickHandler` (draw vertex or move
     vehicle) and `MapFocusController` (`flyTo` selected vehicle or `fitBounds`
     to geofences).
   - Collapsible glassmorphic left Control Dock: Manual/Auto Sim toggle, Draw Mode
     controls, Zone Category checkboxes + Fit button, and Fleet Roster.
   - Top-right HUD: updating spinner, `time_ns` latency badge, and Street / Dark /
     Satellite tile switcher.
   - Custom `L.divIcon` markers (`createVehicleDivIcon`) rotated by `computeBearingDeg`,
     pulsing red when inside a `restricted_zone`.
   - Interactive Geofence Click Inspector card (shows vehicles inside, alert rule
     count, 1-click "Add Alert Rule", plus **Edit**, **Redraw**, and **Delete**
     buttons) and Selected Vehicle Telemetry HUD.
   - Top-center Area & Zone Search bar (searches saved geofences locally and
     places/addresses via OpenStreetMap Nominatim API).

4. frontend/src/components/GeofenceForm.jsx
   - Modal overlay supporting both Create (`POST /geofences`, auto-closing
     `points`) and Edit/Redraw (`PUT /geofences/{id}`).

5. frontend/src/components/VehiclePanel.jsx
   - Fleet KPI cards, search & vehicle-type filter, registration form, vehicles
     table, and click-to-inspect details card.

6. frontend/src/components/AlertPanel.jsx
   - Multi-geofence checklist (`Select All` / `Clear`), optional vehicle selector,
     `entry|exit|both` selector (calls `configureAlert` in parallel for all
     selected zones), Live Alerts Feed, and Active Alert Rules table with
     per-rule **Delete** button.

7. frontend/src/components/ViolationHistory.jsx
   - Pure-SVG Entry/Exit split bar and 8-bucket timeline bar chart, quick time
     presets (`1h`, `24h`, `7d`, `All`), filters (`vehicle_id`, `geofence_id`,
     `event_type`, `category`, `start_date`, `end_date`), pagination, and CSV export.


DATA & STATE FLOW
-----------------
  1. Database Persistence (PostgreSQL + PostGIS):
     - `geofences` stores both `boundary` (for spatial queries) and
       `coordinates_json` (for fast JSON serialization).
     - `vehicle_locations` is an append-only GPS log.
     - `vehicle_geofence_state` is a state cache `(vehicle_id, geofence_id) -> is_inside`.
     - `violations` records every detected `entry` / `exit` crossing.
  2. Client State (React):
     - `App.jsx` fetches initial snapshots via REST on mount, then receives
       incremental real-time updates via `/ws/locations` and `/ws/alerts`.
     - `ViolationHistory.jsx` fetches paginated slices directly from
       `GET /violations/history` whenever filters or `page` change.


CONFIGURATION & SETUP GUIDE
---------------------------
1. Prerequisites:
   - Docker & Docker Compose v2+ (for containerized run)
   - Optional for local dev: Go 1.21+, Node.js 20+, PostgreSQL 16 + PostGIS 3.4

2. Run with Docker Compose:
   ```bash
   docker compose up --build -d
   ```
   - Frontend UI: http://localhost:3002
   - Backend API: http://localhost:8082 (healthcheck: http://localhost:8082/health)
   - PostGIS DB:  localhost:5433 (user: postgres, pass: postgres, db: geofence_db)

3. Seed Demo Data:
   ```bash
   docker compose exec backend /app/seed --api http://localhost:8080
   ```

4. Environment Variables:
   - Backend: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`,
     `DB_SSLMODE` (default `disable`; set `require` for cloud Postgres),
     `EMBED_SIMULATOR` (default `true`; set `false` when using separate
     simulator container), `PORT` (default 8080), `LOCATION_RATE_LIMIT`
     (default 30), `LOCATION_RATE_BURST` (default 60).
   - Simulator: `API_URL` (default http://backend:8080), `INTERVAL_MS` (default 2000),
     `STEP_METERS` (default 35).
   - Frontend (build-time, optional): `VITE_API_URL`, `VITE_WS_URL`.

5. Cloud Deployment Architecture (Supabase + Render + Vercel):
   - Database: Supabase PostgreSQL + PostGIS (connected via IPv4 **Session
     Pooler** `aws-0-ap-southeast-1.pooler.supabase.com:5432` with `DB_SSLMODE=require`).
   - Backend: Render Docker Web Service (`backend/Dockerfile`, `EMBED_SIMULATOR=true`).
     Note: Render Free tier spins down after 15 minutes of inactivity (~30-50s
     wake-up) and briefly drops WebSockets during auto-redeploys.
   - Frontend: Vercel (Root Directory: `frontend`, `VITE_API_URL` and
     `VITE_WS_URL` set as `Config` variables).

================================================================================
4. LEVEL 4: ADVANCED ENGINEERING DEEP DIVE
================================================================================

CORE LOGIC & ALGORITHMS
-----------------------

1. POSTGIS SPATIAL CONTAINMENT & COORDINATE SWAPPING (backend/geo/geo.go)
   - Why swap? Leaflet and our JSON API use [latitude, longitude] (Y, X).
     PostGIS follows OGC/mathematical planar order (X, Y) = (longitude, latitude).
   - In CreateGeofence:
       geo.ToWKT(g.Coordinates) builds "POLYGON((lng0 lat0, lng1 lat1, ...))"
       and inserts ST_GeomFromText($4, 4326).
   - In UpdateVehicleLocation:
       ST_Contains(g.boundary, ST_SetSRID(ST_MakePoint(lng, lat), 4326))
     Because `boundary` has a GIST index (`idx_geofences_boundary`), PostgreSQL
     first checks bounding-box overlap (`&&`) in the R-tree before running the
     exact ray-casting / winding point-in-polygon test on candidate rows.

2. TRANSACTIONAL STATE-TRANSITION DIFFING (handlers/location.go + geo/geo.go)
   - Problem: If a vehicle sends 100 GPS pings while driving inside a delivery
     zone, we must NOT fire 100 "entry" alerts. We only want an event when it
     crosses a boundary.
   - Algorithm (`geo.DiffGeofenceStates(previousState, currentIDs)`):
       * Build `currentSet` from `currentIDs` returned by `ST_Contains`.
       * For each `gID` in `currentIDs`: if `!previousState[gID]`, append to `entries`.
       * For each `gID, wasInside` in `previousState`: if `wasInside && !currentSet[gID]`,
         append to `exits`.
   - Concurrency safety: The entire sequence (location insert -> ST_Contains ->
     read previous state -> upsert new state -> insert violations -> query alert
     rules) runs inside `tx, err := db.GetDB().BeginTx(r.Context(), nil)`.
     `rows.Close()` and `prevRows.Close()` are called explicitly before reusing
     `tx` for subsequent queries (required by `database/sql` / `lib/pq` because
     a single transaction shares one underlying connection).
     WebSocket broadcasts happen ONLY after `tx.Commit()` succeeds so clients
     never receive alerts for rolled-back transactions.

3. CONCURRENT WEBSOCKET HUBS (backend/websocket/hub.go)
   - Two isolated hubs (`GlobalHub` for `/ws/alerts`, `LocationHub` for
     `/ws/locations`) avoid polluting strict alert subscribers with raw GPS ticks.
   - Each hub runs an event loop (`Run()`) multiplexing `register`, `unregister`,
     and buffered `broadcast` channels.
   - `sync.RWMutex` protects `clients map[*gorillaws.Conn]bool`.
   - Each connected client spawns a lightweight reader goroutine (`conn.ReadMessage()`)
     solely to detect TCP/WS close frames and trigger `h.unregister <- conn`.
   - Broadcasts are dispatched via `go ws.BroadcastAlert(...)` and
     `go ws.BroadcastLocation(...)` so slow WebSocket writes never add latency
     to `POST /vehicles/location`'s HTTP response or `time_ns`.

4. OSRM ROAD-FOLLOWING SIMULATOR (simulator/main.go)
   - `buildWaypoints(vehicleIndex, geofences)` computes each geofence's bounding
     box and places outside waypoints at `center +/- 1.1 * span` at an angle
     varied by `vehicleIndex * (pi / 3)` so multiple vehicles approach from
     different directions.
   - `fetchOSRMRoute` calls OSRM (`overview=full&geometries=geojson`) to snap
     waypoints onto real street geometry.
   - `resamplePath` walks each road segment, computes its exact geodesic length
     via `haversineMeters`, and subdivides it into uniform ~35m steps so
     vehicles turn smoothly at real intersections at a steady speed.


DESIGN PATTERNS & ARCHITECTURAL DECISIONS
-----------------------------------------
  - Dual Storage in `geofences` (`boundary` GEOMETRY + `coordinates_json` JSONB):
    Trade-off: Slight extra disk storage (~few hundred bytes per polygon) in
    exchange for zero WKT/GeoJSON parsing overhead on `GET /geofences` and full
    GIST-indexed speed on `ST_Contains`.
  - Relative Paths + Nginx Reverse Proxy (`nginx.conf` + `api.js`):
    Instead of hardcoding `http://localhost:8080` in the frontend bundle, Nginx
    serves the SPA and proxies API + `/ws` routes. This makes LAN sharing
    (`http://<LAN-IP>:3002`) and tunneling (`cloudflared` / `ngrok`) work
    without rebuilding the frontend, while still supporting `VITE_API_URL` for
    split deployments (e.g. Vercel + Render).
  - Pure-SVG Analytics & Custom DivIcons:
    By building the History timeline chart in raw SVG and vehicle markers with
    inline SVG `L.divIcon`, the frontend avoids heavy charting dependencies while
    remaining fast and responsive.


ERROR HANDLING, EDGE CASES & SECURITY
-------------------------------------
  - Input Validation:
    * `geo.ValidatePolygon` rejects < 4 points, non-2-element pairs, `NaN`/`Inf`,
      out-of-bounds WGS84 coordinates, unclosed rings (`first != last`), and
      degenerate polygons with < 3 distinct vertices.
    * `parseVehicleID` / `parseGeofenceID` accept both prefixed (`veh_1`, `geo_1`)
      and bare integer (`1`) IDs while always formatting responses with prefixes.
  - Rate Limiting:
    * `POST /vehicles/location` is protected by a per-IP token-bucket rate
      limiter (`LOCATION_RATE_LIMIT=30`, `LOCATION_RATE_BURST=60`) with periodic
      visitor map cleanup to prevent memory leaks.
  - Security Considerations (Current State):
    * CORS is `cors.AllowAll()` and WebSocket `CheckOrigin` returns `true` for
      easy assessment/local testing.
    * Endpoints are currently unauthenticated (no JWT/API-key middleware yet).
    * `db/database.go` connects with `sslmode=disable` (suitable for internal
      Docker networking; cloud Postgres may require `sslmode=require`).
    * All SQL queries use parameterized placeholders (`$1`, `$2`, ...) to prevent
      SQL injection.


BOTTLENECKS & FUTURE IMPROVEMENTS
---------------------------------
  1. Single-Node In-Memory WebSocket Hub:
     If scaled to multiple backend replicas behind a load balancer, a client on
     Replica A would miss alerts broadcast on Replica B. Fix: Back `GlobalHub`
     and `LocationHub` with Redis Pub/Sub.
  2. Synchronous DB Writes on `POST /vehicles/location`:
     At 10,000+ GPS pings/sec, synchronous Postgres transactions per ping become
     the bottleneck. Fix: Ingest GPS pings into Kafka / NATS / Redis Streams,
     pre-filter polygons in memory with an R-tree or H3 grid, and partition
     `vehicle_locations` using TimescaleDB.
  3. Pagination on List Endpoints:
     `GET /violations/history` is paginated (`limit`/`offset`/`total_count`),
     while `GET /geofences`, `GET /vehicles`, and `GET /alerts` still return all
     rows. Adding `limit`/`offset` there prepares the UI for thousands of zones.
  4. `writeError` `time_ns`:
     Success responses all include `time_ns`, whereas `handlers/helpers.go`
     `writeError` omits `time_ns` on 4xx/5xx error responses.


================================================================================
5. QUICK REFERENCE & A-TO-Z GLOSSARY
================================================================================

COMMON COMMANDS
---------------
  Start all services:        docker compose up --build -d
  Stop all services:         docker compose down
  Stop & wipe database:      docker compose down -v
  Seed demo data:            docker compose exec backend /app/seed --api http://localhost:8080
  View backend logs:         docker compose logs -f backend
  View simulator logs:       docker compose logs -f simulator
  Check API health:          curl http://localhost:8082/health
  Run Go tests (Docker):     docker run --rm -v c:/Projects/a3/backend:/app -w /app golang:1.21-alpine go test -v ./...
  Run Go vet:                cd backend && go vet ./...


COMMON ERRORS & FIXES
---------------------
  1. "container name already in use":
     Solved by omitting hardcoded `container_name` in `docker-compose.yml` so
     Docker Compose namespaces containers as `a3-*`.
  2. Port 3000 / 8080 / 5432 already allocated:
     `docker-compose.yml` maps host ports to 3002 (frontend), 8082 (backend),
     and 5433 (postgis).
  3. Local Windows `npm run build` or `go test` blocked by Application Control:
     Windows App Control policies can block `.node` or `%TEMP%\*.exe` binaries.
     Run builds/tests inside Linux Docker containers (`docker compose up --build`
     or `docker run --rm ... golang:1.21-alpine go test ./...`).
  4. Other laptop on Wi-Fi sees "Offline":
     Allow inbound TCP port 3002 in Windows Defender Firewall, verify your IPv4
     address via `ipconfig`, and hard-refresh (`Ctrl + Shift + R`).
  5. Simulator overwrites manual vehicle clicks:
     Switch Tracking Mode from "Auto Sim" to "Manual" in the Map Control Dock.


A-TO-Z GLOSSARY
---------------
  ACID Transaction : A database unit of work (BeginTx/Commit) that succeeds
                     completely or rolls back completely, preventing partial
                     updates or race conditions.
  CORS             : Cross-Origin Resource Sharing; HTTP headers allowing a
                     browser page on one origin to call an API on another.
  GIST Index       : Generalized Search Tree; the spatial R-tree index used by
                     PostGIS to accelerate bounding-box and containment queries.
  Goroutine        : A lightweight concurrent execution thread managed by the
                     Go runtime.
  Haversine        : Formula calculating the great-circle distance between two
                     latitude/longitude points on a sphere (Earth).
  JSONB            : PostgreSQL's binary JSON column type, used to store raw
                     polygon coordinate arrays alongside PostGIS geometry.
  OSRM             : Open Source Routing Machine; public routing engine used by
                     the simulator to snap waypoints onto real drivable roads.
  PostGIS          : Spatial database extender for PostgreSQL adding geometry
                     types (`Polygon`, `Point`) and functions (`ST_Contains`).
  Reverse Proxy    : A server (Nginx here) that sits in front of the backend
                     and forwards client requests transparently.
  SRID 4326        : Spatial Reference System Identifier for WGS84 (standard
                     GPS latitude/longitude in degrees).
  ST_Contains      : PostGIS spatial predicate returning true if a polygon
                     geometry completely contains a point geometry.
  Token Bucket     : Rate-limiting algorithm allowing short bursts up to a
                     capacity while enforcing a steady-state request-per-second cap.
  WebSocket        : Full-duplex persistent TCP protocol (upgraded from HTTP
                     via 101 Switching Protocols) enabling real-time server push.
  WKT              : Well-Known Text; human-readable geometry string format such
                     as `POLYGON((lng lat, ...))` consumed by `ST_GeomFromText`.
================================================================================
