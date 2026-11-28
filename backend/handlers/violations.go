package handlers

import (
	"database/sql"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geofence-api/db"
	"geofence-api/models"
)

// GetViolationHistory handles GET /violations/history
func GetViolationHistory(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	query := `SELECT v.id, v.vehicle_id, veh.vehicle_number, v.geofence_id, g.name,
			         v.event_type, v.latitude, v.longitude, v.recorded_at
			  FROM violations v
			  JOIN vehicles veh ON v.vehicle_id = veh.id
			  JOIN geofences g ON v.geofence_id = g.id`

	var conditions []string
	var args []interface{}
	argIdx := 1

	if vid := r.URL.Query().Get("vehicle_id"); vid != "" {
		vidInt, err := parseVehicleID(vid)
		if err == nil {
			conditions = append(conditions, fmt.Sprintf("v.vehicle_id = $%d", argIdx))
			args = append(args, vidInt)
			argIdx++
		}
	}

	if gid := r.URL.Query().Get("geofence_id"); gid != "" {
		gidInt, err := parseGeofenceID(gid)
		if err == nil {
			conditions = append(conditions, fmt.Sprintf("v.geofence_id = $%d", argIdx))
			args = append(args, gidInt)
			argIdx++
		}
	}

	if startDate := r.URL.Query().Get("start_date"); startDate != "" {
		conditions = append(conditions, fmt.Sprintf("v.recorded_at >= $%d", argIdx))
		args = append(args, startDate)
		argIdx++
	}

	if endDate := r.URL.Query().Get("end_date"); endDate != "" {
		conditions = append(conditions, fmt.Sprintf("v.recorded_at <= $%d", argIdx))
		args = append(args, endDate)
		argIdx++
	}

	if eventType := r.URL.Query().Get("event_type"); eventType == "entry" || eventType == "exit" {
		conditions = append(conditions, fmt.Sprintf("v.event_type = $%d", argIdx))
		args = append(args, eventType)
		argIdx++
	}

	if category := r.URL.Query().Get("category"); category != "" {
		conditions = append(conditions, fmt.Sprintf("g.category = $%d", argIdx))
		args = append(args, category)
		argIdx++
	}

	if len(conditions) > 0 {
		query += " WHERE " + strings.Join(conditions, " AND ")
	}

	// Count total matching records
	countQuery := strings.Replace(query,
		`SELECT v.id, v.vehicle_id, veh.vehicle_number, v.geofence_id, g.name,
			         v.event_type, v.latitude, v.longitude, v.recorded_at`,
		`SELECT COUNT(*)`, 1)

	var totalCount int
	err := db.GetDB().QueryRow(countQuery, args...).Scan(&totalCount)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to count violations: %v", err))
		return
	}

	// Add ordering
	query += " ORDER BY v.recorded_at DESC"

	// Parse limit
	limit := 50
	if l := r.URL.Query().Get("limit"); l != "" {
		if parsed, err := strconv.Atoi(l); err == nil && parsed > 0 {
			limit = parsed
			if limit > 500 {
				limit = 500
			}
		}
	}

	// Parse offset
	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if parsed, err := strconv.Atoi(o); err == nil && parsed >= 0 {
			offset = parsed
		}
	}

	query += fmt.Sprintf(" LIMIT $%d OFFSET $%d", argIdx, argIdx+1)
	args = append(args, limit, offset)

	rows, err := db.GetDB().Query(query, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query violations: %v", err))
		return
	}
	defer rows.Close()

	violations := []models.Violation{}
	for rows.Next() {
		var viol models.Violation
		var violID, vehicleID, geofenceID int
		var vehicleNumber sql.NullString
		var geofenceName sql.NullString
		var recordedAt time.Time

		if err := rows.Scan(&violID, &vehicleID, &vehicleNumber, &geofenceID, &geofenceName,
			&viol.EventType, &viol.Latitude, &viol.Longitude, &recordedAt); err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to scan violation: %v", err))
			return
		}

		viol.ID = fmt.Sprintf("viol_%d", violID)
		viol.VehicleID = fmt.Sprintf("veh_%d", vehicleID)
		viol.GeofenceID = fmt.Sprintf("geo_%d", geofenceID)
		if vehicleNumber.Valid {
			viol.VehicleNumber = vehicleNumber.String
		}
		if geofenceName.Valid {
			viol.GeofenceName = geofenceName.String
		}
		viol.Timestamp = recordedAt.Format(time.RFC3339)

		violations = append(violations, viol)
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"violations":  violations,
		"total_count": totalCount,
		"time_ns":     strconv.FormatInt(elapsed, 10),
	})
}
