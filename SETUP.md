# Geofencing & Real-time Alert System

## Architecture Overview

```
┌─────────────┐    ┌──────────────┐    ┌──────────────────┐
│   Frontend   │◄──►│   Backend    │◄──►│  PostgreSQL +    │
│  React+Vite  │    │   Go API     │    │    PostGIS       │
│  Leaflet     │    │  WebSocket   │    │                  │
│  Port: 3000  │    │  Port: 8080  │    │   Port: 5432     │
└─────────────┘    └──────────────┘    └──────────────────┘
```

**Tech Stack:**

- **Backend**: Go 1.21, gorilla/mux, gorilla/websocket, lib/pq, rs/cors
- **Database**: PostgreSQL 16 + PostGIS 3.4 (geospatial queries with ST_Contains)
- **Frontend**: React 18, Vite 5, Tailwind CSS 3, React-Leaflet 4
- **Infrastructure**: Docker & Docker Compose

## Prerequisites

- Docker & Docker Compose (v2.0+)
- (Optional for local dev) Go 1.21+, Node.js 20+, PostgreSQL 16 with PostGIS extension

## Quick Start (Docker Compose)

```bash
# Clone the repository
git clone <repo-url>
cd a3

# Build and start all services
docker-compose up --build

# Or run in background
docker-compose up --build -d
```

**Access:**

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8080
- **PostgreSQL**: localhost:5432 (user: `postgres`, password: `postgres`, db: `geofence_db`)

## Local Development

### Backend

```bash
cd backend

# Set environment variables
export DB_HOST=localhost
export DB_PORT=5432
export DB_USER=postgres
export DB_PASSWORD=postgres
export DB_NAME=geofence_db

go mod download
go run main.go
# Server starts on :8080
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# Dev server on :5173 with proxy to backend
```

## API Testing Guide

### 1. Create a Geofence (Delivery Zone)

```bash
curl -s -X POST http://localhost:8080/geofences \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Downtown Delivery Zone",
    "description": "Main delivery area for downtown customers",
    "coordinates": [
      [37.7749, -122.4194],
      [37.7849, -122.4194],
      [37.7849, -122.4094],
      [37.7749, -122.4094],
      [37.7749, -122.4194]
    ],
    "category": "delivery_zone"
  }' | python -m json.tool
```

### 2. Create a Restricted Zone

```bash
curl -s -X POST http://localhost:8080/geofences \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Military Base Perimeter",
    "description": "Restricted access military zone",
    "coordinates": [
      [37.7800, -122.4150],
      [37.7830, -122.4150],
      [37.7830, -122.4120],
      [37.7800, -122.4120],
      [37.7800, -122.4150]
    ],
    "category": "restricted_zone"
  }' | python -m json.tool
```

### 3. List All Geofences

```bash
curl -s http://localhost:8080/geofences | python -m json.tool
```

### 4. Filter Geofences by Category

```bash
curl -s "http://localhost:8080/geofences?category=restricted_zone" | python -m json.tool
```

### 5. Register a Vehicle

```bash
curl -s -X POST http://localhost:8080/vehicles \
  -H "Content-Type: application/json" \
  -d '{
    "vehicle_number": "KA-01-AB-1234",
    "driver_name": "John Doe",
    "vehicle_type": "truck",
    "phone": "+1234567890"
  }' | python -m json.tool
```

### 6. List All Vehicles

```bash
curl -s http://localhost:8080/vehicles | python -m json.tool
```

### 7. Update Vehicle Location (triggers geofence checks)

```bash
curl -s -X POST http://localhost:8080/vehicles/location \
  -H "Content-Type: application/json" \
  -d '{
    "vehicle_id": "veh_1",
    "latitude": 37.7800,
    "longitude": -122.4150,
    "timestamp": "2025-01-15T10:35:00Z"
  }' | python -m json.tool
```

### 8. Get Vehicle Location & Geofence Status

```bash
curl -s http://localhost:8080/vehicles/location/veh_1 | python -m json.tool
```

### 9. Configure Alert Rule

```bash
curl -s -X POST http://localhost:8080/alerts/configure \
  -H "Content-Type: application/json" \
  -d '{
    "geofence_id": "geo_1",
    "vehicle_id": "veh_1",
    "event_type": "entry"
  }' | python -m json.tool
```

### 10. Configure Alert for All Vehicles

```bash
curl -s -X POST http://localhost:8080/alerts/configure \
  -H "Content-Type: application/json" \
  -d '{
    "geofence_id": "geo_2",
    "event_type": "both"
  }' | python -m json.tool
```

### 11. List All Alerts

```bash
curl -s http://localhost:8080/alerts | python -m json.tool
```

### 12. Get Violation History

```bash
curl -s "http://localhost:8080/violations/history?limit=10" | python -m json.tool
```

### 13. Filter Violations by Vehicle

```bash
curl -s "http://localhost:8080/violations/history?vehicle_id=veh_1&limit=50" | python -m json.tool
```

### WebSocket Testing

```bash
# Using websocat
websocat ws://localhost:8080/ws/alerts

# Using wscat
npx wscat -c ws://localhost:8080/ws/alerts
```

## End-to-End Test Script

```bash
#!/bin/bash
echo "=== GeoFence System E2E Test ==="
API="http://localhost:8080"

echo -e "\n1. Creating Restricted Zone geofence..."
curl -s -X POST $API/geofences -H "Content-Type: application/json" -d '{
  "name": "Restricted Military Zone",
  "description": "No vehicles allowed",
  "coordinates": [[37.78, -122.42], [37.79, -122.42], [37.79, -122.41], [37.78, -122.41], [37.78, -122.42]],
  "category": "restricted_zone"
}'

echo -e "\n\n2. Creating Delivery Zone geofence..."
curl -s -X POST $API/geofences -H "Content-Type: application/json" -d '{
  "name": "Downtown Delivery",
  "description": "Main delivery area",
  "coordinates": [[37.77, -122.43], [37.78, -122.43], [37.78, -122.42], [37.77, -122.42], [37.77, -122.43]],
  "category": "delivery_zone"
}'

echo -e "\n\n3. Registering vehicle..."
curl -s -X POST $API/vehicles -H "Content-Type: application/json" -d '{
  "vehicle_number": "KA-01-AB-1234",
  "driver_name": "John Doe",
  "vehicle_type": "truck",
  "phone": "+919876543210"
}'

echo -e "\n\n4. Configuring alert for restricted zone entry..."
curl -s -X POST $API/alerts/configure -H "Content-Type: application/json" -d '{
  "geofence_id": "geo_1",
  "event_type": "both"
}'

echo -e "\n\n5. Moving vehicle INTO restricted zone (should trigger entry alert)..."
curl -s -X POST $API/vehicles/location -H "Content-Type: application/json" -d '{
  "vehicle_id": "veh_1",
  "latitude": 37.785,
  "longitude": -122.415,
  "timestamp": "2025-01-15T10:30:00Z"
}'

echo -e "\n\n6. Checking vehicle location..."
curl -s $API/vehicles/location/veh_1

echo -e "\n\n7. Moving vehicle OUT of restricted zone (should trigger exit alert)..."
curl -s -X POST $API/vehicles/location -H "Content-Type: application/json" -d '{
  "vehicle_id": "veh_1",
  "latitude": 37.76,
  "longitude": -122.40,
  "timestamp": "2025-01-15T10:45:00Z"
}'

echo -e "\n\n8. Checking violation history..."
curl -s "$API/violations/history?vehicle_id=veh_1"

echo -e "\n\n=== Test Complete ==="
```

## Frontend Usage Guide

1. **Map Tab**: Draw geofences by clicking "Draw Mode", then click on the map to place polygon vertices. Save with a name and category. Select a vehicle from the dropdown and click on the map to update its position.
2. **Vehicles Tab**: Register new vehicles and view all vehicles with their status.
3. **Alerts Tab**: Configure alert rules for geofences. Watch the live alerts feed for real-time notifications.
4. **History Tab**: View and filter violation/event history.

## Stopping the Application

```bash
docker-compose down          # Stop containers
docker-compose down -v       # Stop and remove volumes (clears database)
```

## Troubleshooting

| Issue | Solution |
|-------|----------|
| PostGIS extension error | Ensure using `postgis/postgis` image, not plain `postgres` |
| Backend can't connect to DB | Check `DB_HOST` is `postgis` in docker-compose, `localhost` for local dev |
| Frontend API calls fail | In Docker: nginx proxies to `backend:8080`. In dev: vite proxy handles it |
| WebSocket not connecting | Check browser console. In Docker, nginx must proxy `/ws` with upgrade headers |
| Port already in use | Change port mappings in `docker-compose.yml` |
