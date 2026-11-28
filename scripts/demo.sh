#!/usr/bin/env bash
set -euo pipefail

API_URL="${API_URL:-http://localhost:8082}"

echo "1. Checking API health at $API_URL/health..."
curl -sS "$API_URL/health"
echo ""

echo "2. Seeding demo geofences, vehicles, and alert rules..."
if command -v go >/dev/null 2>&1; then
  (cd backend && go run ./cmd/seed --api "$API_URL")
else
  docker compose exec -T backend /app/seed --api "http://localhost:8080"
fi

echo "3. Listing geofences..."
curl -sS "$API_URL/geofences"
echo ""

echo "4. Listing vehicles..."
curl -sS "$API_URL/vehicles"
echo ""

echo "Demo setup complete! Open http://localhost:3002 to view the live dashboard."
