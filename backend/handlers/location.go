package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geofence-api/db"
	"geofence-api/geo"
	"geofence-api/models"
	ws "geofence-api/websocket"

	"github.com/gorilla/mux"
)

// parseVehicleID extracts the integer ID from either "veh_123" or "123" format.
func parseVehicleID(raw string) (int, error) {
	s := strings.TrimPrefix(raw, "veh_")
	return strconv.Atoi(s)
}

// UpdateVehicleLocation handles POST /vehicles/location
func UpdateVehicleLocation(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	var loc models.LocationUpdate
	if err := json.NewDecoder(r.Body).Decode(&loc); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body")
		return
	}

	vehicleIntID, err := parseVehicleID(loc.VehicleID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Invalid vehicle_id format")
		return
	}

	if err := geo.ValidateLatLng(loc.Latitude, loc.Longitude); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Wrap location, state diffing, and violation logging in a transaction
	tx, err := db.GetDB().BeginTx(r.Context(), nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to start transaction: %v", err))
		return
	}
	defer tx.Rollback()

	// Verify vehicle exists and get info
	var vehicleNumber, driverName string
	err = tx.QueryRow(
		`SELECT vehicle_number, driver_name FROM vehicles WHERE id = $1`, vehicleIntID,
	).Scan(&vehicleNumber, &driverName)
	if err == sql.ErrNoRows {
		writeError(w, http.StatusNotFound, "Vehicle not found")
		return
	} else if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query vehicle: %v", err))
		return
	}

	// Parse timestamp
	recordedAt := time.Now()
	if loc.Timestamp != "" {
		if parsed, err := time.Parse(time.RFC3339, loc.Timestamp); err == nil {
			recordedAt = parsed
		}
	}

	// Insert location record
	_, err = tx.Exec(
		`INSERT INTO vehicle_locations (vehicle_id, latitude, longitude, point, recorded_at)
		 VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326), $6)`,
		vehicleIntID, loc.Latitude, loc.Longitude, loc.Longitude, loc.Latitude, recordedAt,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to insert location: %v", err))
		return
	}

	// Query all geofences to check containment
	rows, err := tx.Query(
		`SELECT g.id, g.name, g.category
		 FROM geofences g
		 WHERE ST_Contains(g.boundary, ST_SetSRID(ST_MakePoint($1, $2), 4326))`,
		loc.Longitude, loc.Latitude,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to check geofences: %v", err))
		return
	}

	// Current geofences the vehicle is inside
	currentGeofences := map[int]models.CurrentGeofence{}
	var currentGeofencesList []models.CurrentGeofence
	var currentIDs []int
	for rows.Next() {
		var gID int
		var gName, gCategory string
		if err := rows.Scan(&gID, &gName, &gCategory); err != nil {
			continue
		}
		cg := models.CurrentGeofence{
			GeofenceID:   fmt.Sprintf("geo_%d", gID),
			GeofenceName: gName,
			Status:       "inside",
			Category:     gCategory,
		}
		currentGeofences[gID] = cg
		currentGeofencesList = append(currentGeofencesList, cg)
		currentIDs = append(currentIDs, gID)
	}
	rows.Close()

	// Get previous state
	prevRows, err := tx.Query(
		`SELECT geofence_id, is_inside FROM vehicle_geofence_state WHERE vehicle_id = $1`,
		vehicleIntID,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query previous state: %v", err))
		return
	}

	previousState := map[int]bool{}
	for prevRows.Next() {
		var gID int
		var isInside bool
		if err := prevRows.Scan(&gID, &isInside); err != nil {
			continue
		}
		previousState[gID] = isInside
	}
	prevRows.Close()

	// Detect entry/exit events using pure state diff
	entryIDs, exitIDs := geo.DiffGeofenceStates(previousState, currentIDs)

	type geofenceEvent struct {
		GeofenceID int
		Name       string
		Category   string
		EventType  string
	}
	var events []geofenceEvent

	for _, gID := range entryIDs {
		cg := currentGeofences[gID]
		events = append(events, geofenceEvent{
			GeofenceID: gID,
			Name:       cg.GeofenceName,
			Category:   cg.Category,
			EventType:  "entry",
		})
	}

	for _, gID := range exitIDs {
		var gName, gCategory string
		_ = tx.QueryRow(
			`SELECT name, category FROM geofences WHERE id = $1`, gID,
		).Scan(&gName, &gCategory)

		events = append(events, geofenceEvent{
			GeofenceID: gID,
			Name:       gName,
			Category:   gCategory,
			EventType:  "exit",
		})
	}

	// UPSERT vehicle_geofence_state for all currently-inside geofences
	for gID := range currentGeofences {
		_, err = tx.Exec(
			`INSERT INTO vehicle_geofence_state (vehicle_id, geofence_id, is_inside, updated_at)
			 VALUES ($1, $2, TRUE, NOW())
			 ON CONFLICT (vehicle_id, geofence_id)
			 DO UPDATE SET is_inside = TRUE, updated_at = NOW()`,
			vehicleIntID, gID,
		)
		if err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to update geofence state: %v", err))
			return
		}
	}

	// Mark geofences we exited as not inside
	for _, gID := range exitIDs {
		_, err = tx.Exec(
			`INSERT INTO vehicle_geofence_state (vehicle_id, geofence_id, is_inside, updated_at)
			 VALUES ($1, $2, FALSE, NOW())
			 ON CONFLICT (vehicle_id, geofence_id)
			 DO UPDATE SET is_inside = FALSE, updated_at = NOW()`,
			vehicleIntID, gID,
		)
		if err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to update exit state: %v", err))
			return
		}
	}

	// Process events: insert violations, check alert rules, collect alerts to broadcast after commit
	var pendingAlerts []models.WebSocketAlert
	for _, evt := range events {
		var violationID int
		if err := tx.QueryRow(
			`INSERT INTO violations (vehicle_id, geofence_id, event_type, latitude, longitude, recorded_at)
			 VALUES ($1, $2, $3, $4, $5, $6)
			 RETURNING id`,
			vehicleIntID, evt.GeofenceID, evt.EventType, loc.Latitude, loc.Longitude, recordedAt,
		).Scan(&violationID); err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to record violation: %v", err))
			return
		}

		alertRows, err := tx.Query(
			`SELECT id FROM alert_rules
			 WHERE geofence_id = $1
			   AND (vehicle_id = $2 OR vehicle_id IS NULL)
			   AND (event_type = 'both' OR event_type = $3)
			   AND status = 'active'`,
			evt.GeofenceID, vehicleIntID, evt.EventType,
		)
		if err == nil {
			hasAlert := alertRows.Next()
			alertRows.Close()

			if hasAlert {
				alert := models.WebSocketAlert{
					EventID:   fmt.Sprintf("evt_%d", violationID),
					EventType: evt.EventType,
					Timestamp: recordedAt.Format(time.RFC3339),
				}
				alert.Vehicle.VehicleID = fmt.Sprintf("veh_%d", vehicleIntID)
				alert.Vehicle.VehicleNumber = vehicleNumber
				alert.Vehicle.DriverName = driverName
				alert.Geofence.GeofenceID = fmt.Sprintf("geo_%d", evt.GeofenceID)
				alert.Geofence.GeofenceName = evt.Name
				alert.Geofence.Category = evt.Category
				alert.Location.Latitude = loc.Latitude
				alert.Location.Longitude = loc.Longitude

				pendingAlerts = append(pendingAlerts, alert)
			}
		}
	}

	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to commit transaction: %v", err))
		return
	}

	for _, alert := range pendingAlerts {
		go ws.BroadcastAlert(alert)
	}

	if currentGeofencesList == nil {
		currentGeofencesList = []models.CurrentGeofence{}
	}

	// Broadcast live location update asynchronously to /ws/locations subscribers
	go ws.BroadcastLocation(map[string]interface{}{
		"vehicle_id":     fmt.Sprintf("veh_%d", vehicleIntID),
		"vehicle_number": vehicleNumber,
		"current_location": map[string]interface{}{
			"latitude":  loc.Latitude,
			"longitude": loc.Longitude,
			"timestamp": recordedAt.Format(time.RFC3339),
		},
		"current_geofences": currentGeofencesList,
	})

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"vehicle_id":        fmt.Sprintf("veh_%d", vehicleIntID),
		"location_updated":  true,
		"current_geofences": currentGeofencesList,
		"time_ns":           strconv.FormatInt(elapsed, 10),
	})
}

// GetVehicleLocation handles GET /vehicles/location/{vehicle_id}
func GetVehicleLocation(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	vars := mux.Vars(r)
	rawID := vars["vehicle_id"]
	vehicleIntID, err := parseVehicleID(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Invalid vehicle_id format")
		return
	}

	// Get vehicle info
	var vehicleNumber, driverName, vehicleType, phone, status string
	err = db.GetDB().QueryRow(
		`SELECT vehicle_number, driver_name, vehicle_type, phone, status FROM vehicles WHERE id = $1`,
		vehicleIntID,
	).Scan(&vehicleNumber, &driverName, &vehicleType, &phone, &status)
	if err == sql.ErrNoRows {
		writeError(w, http.StatusNotFound, "Vehicle not found")
		return
	} else if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query vehicle: %v", err))
		return
	}

	// Get latest location
	var lat, lng float64
	var recordedAt time.Time
	var hasLocation bool

	err = db.GetDB().QueryRow(
		`SELECT latitude, longitude, recorded_at
		 FROM vehicle_locations
		 WHERE vehicle_id = $1
		 ORDER BY recorded_at DESC
		 LIMIT 1`,
		vehicleIntID,
	).Scan(&lat, &lng, &recordedAt)
	if err == nil {
		hasLocation = true
	}

	// Get current geofences via spatial query
	var currentGeofences []models.CurrentGeofence
	if hasLocation {
		gRows, err := db.GetDB().Query(
			`SELECT g.id, g.name, g.category
			 FROM geofences g
			 WHERE ST_Contains(g.boundary, ST_SetSRID(ST_MakePoint($1, $2), 4326))`,
			lng, lat,
		)
		if err == nil {
			defer gRows.Close()
			for gRows.Next() {
				var gID int
				var gName, gCategory string
				if err := gRows.Scan(&gID, &gName, &gCategory); err != nil {
					continue
				}
				currentGeofences = append(currentGeofences, models.CurrentGeofence{
					GeofenceID:   fmt.Sprintf("geo_%d", gID),
					GeofenceName: gName,
					Status:       "inside",
					Category:     gCategory,
				})
			}
		}
	}

	if currentGeofences == nil {
		currentGeofences = []models.CurrentGeofence{}
	}

	response := map[string]interface{}{
		"vehicle_id":     fmt.Sprintf("veh_%d", vehicleIntID),
		"vehicle_number": vehicleNumber,
		"time_ns":        strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
	}

	if hasLocation {
		response["current_location"] = map[string]interface{}{
			"latitude":  lat,
			"longitude": lng,
			"timestamp": recordedAt.Format(time.RFC3339),
		}
	}

	response["current_geofences"] = currentGeofences

	writeJSON(w, http.StatusOK, response)
}
