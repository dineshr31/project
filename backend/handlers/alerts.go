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
	"geofence-api/models"

	"github.com/gorilla/mux"
)

// parseGeofenceID extracts the integer ID from either "geo_123" or "123" format.
func parseGeofenceID(raw string) (int, error) {
	s := strings.TrimPrefix(raw, "geo_")
	return strconv.Atoi(s)
}

// ConfigureAlert handles POST /alerts/configure
func ConfigureAlert(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	var body struct {
		GeofenceID string `json:"geofence_id"`
		VehicleID  string `json:"vehicle_id,omitempty"`
		EventType  string `json:"event_type"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body")
		return
	}

	// Validate geofence_id
	geofenceIntID, err := parseGeofenceID(body.GeofenceID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Invalid geofence_id format")
		return
	}

	// Verify geofence exists
	var exists bool
	err = db.GetDB().QueryRow(`SELECT EXISTS(SELECT 1 FROM geofences WHERE id = $1)`, geofenceIntID).Scan(&exists)
	if err != nil || !exists {
		writeError(w, http.StatusNotFound, "Geofence not found")
		return
	}

	// Validate event_type
	validEventTypes := map[string]bool{"entry": true, "exit": true, "both": true}
	if !validEventTypes[body.EventType] {
		writeError(w, http.StatusBadRequest, "event_type must be one of: entry, exit, both")
		return
	}

	// Parse optional vehicle_id
	var vehicleIDParam *int
	vehicleIDFormatted := ""
	if body.VehicleID != "" {
		vid, err := parseVehicleID(body.VehicleID)
		if err != nil {
			writeError(w, http.StatusBadRequest, "Invalid vehicle_id format")
			return
		}
		vehicleIDParam = &vid
		vehicleIDFormatted = fmt.Sprintf("veh_%d", vid)
	}

	var id int
	if vehicleIDParam != nil {
		err = db.GetDB().QueryRow(
			`INSERT INTO alert_rules (geofence_id, vehicle_id, event_type, status)
			 VALUES ($1, $2, $3, 'active')
			 RETURNING id`,
			geofenceIntID, *vehicleIDParam, body.EventType,
		).Scan(&id)
	} else {
		err = db.GetDB().QueryRow(
			`INSERT INTO alert_rules (geofence_id, vehicle_id, event_type, status)
			 VALUES ($1, NULL, $2, 'active')
			 RETURNING id`,
			geofenceIntID, body.EventType,
		).Scan(&id)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to create alert rule: %v", err))
		return
	}

	elapsed := time.Since(start).Nanoseconds()
	resp := map[string]interface{}{
		"alert_id":    fmt.Sprintf("alert_%d", id),
		"geofence_id": body.GeofenceID,
		"event_type":  body.EventType,
		"status":      "active",
		"time_ns":     strconv.FormatInt(elapsed, 10),
	}
	if vehicleIDFormatted != "" {
		resp["vehicle_id"] = vehicleIDFormatted
	}

	writeJSON(w, http.StatusCreated, resp)
}

// GetAlerts handles GET /alerts
func GetAlerts(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	query := `SELECT a.id, a.geofence_id, g.name, a.vehicle_id, v.vehicle_number, a.event_type, a.status, a.created_at
			  FROM alert_rules a
			  JOIN geofences g ON a.geofence_id = g.id
			  LEFT JOIN vehicles v ON a.vehicle_id = v.id`

	var conditions []string
	var args []interface{}
	argIdx := 1

	if gid := r.URL.Query().Get("geofence_id"); gid != "" {
		gidInt, err := parseGeofenceID(gid)
		if err == nil {
			conditions = append(conditions, fmt.Sprintf("a.geofence_id = $%d", argIdx))
			args = append(args, gidInt)
			argIdx++
		}
	}

	if vid := r.URL.Query().Get("vehicle_id"); vid != "" {
		vidInt, err := parseVehicleID(vid)
		if err == nil {
			conditions = append(conditions, fmt.Sprintf("a.vehicle_id = $%d", argIdx))
			args = append(args, vidInt)
			argIdx++
		}
	}

	if len(conditions) > 0 {
		query += " WHERE " + strings.Join(conditions, " AND ")
	}

	query += " ORDER BY a.created_at DESC"

	rows, err := db.GetDB().Query(query, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query alerts: %v", err))
		return
	}
	defer rows.Close()

	alerts := []models.AlertRule{}
	for rows.Next() {
		var a models.AlertRule
		var alertID, geofenceID int
		var vehicleID sql.NullInt64
		var vehicleNumber sql.NullString
		var createdAt time.Time

		if err := rows.Scan(&alertID, &geofenceID, &a.GeofenceName, &vehicleID, &vehicleNumber, &a.EventType, &a.Status, &createdAt); err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to scan alert: %v", err))
			return
		}

		a.AlertID = fmt.Sprintf("alert_%d", alertID)
		a.GeofenceID = fmt.Sprintf("geo_%d", geofenceID)
		if vehicleID.Valid {
			a.VehicleID = fmt.Sprintf("veh_%d", vehicleID.Int64)
		}
		if vehicleNumber.Valid {
			a.VehicleNumber = vehicleNumber.String
		}
		a.CreatedAt = createdAt.Format(time.RFC3339)

		alerts = append(alerts, a)
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"alerts":  alerts,
		"time_ns": strconv.FormatInt(elapsed, 10),
	})
}

// DeleteAlert handles DELETE /alerts/{alert_id}
func DeleteAlert(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	rawID := mux.Vars(r)["alert_id"]
	aid, err := strconv.Atoi(strings.TrimPrefix(rawID, "alert_"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "Invalid alert_id format")
		return
	}

	res, err := db.GetDB().Exec(`DELETE FROM alert_rules WHERE id = $1`, aid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to delete alert rule: %v", err))
		return
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		writeError(w, http.StatusNotFound, "Alert rule not found")
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"alert_id": fmt.Sprintf("alert_%d", aid),
		"deleted":  true,
		"time_ns":  strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
	})
}
