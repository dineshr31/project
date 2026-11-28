package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geofence-api/db"
	"geofence-api/models"
)

// CreateVehicle handles POST /vehicles
func CreateVehicle(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	var v models.Vehicle
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body")
		return
	}

	if strings.TrimSpace(v.VehicleNumber) == "" {
		writeError(w, http.StatusBadRequest, "vehicle_number is required")
		return
	}
	if strings.TrimSpace(v.DriverName) == "" {
		writeError(w, http.StatusBadRequest, "driver_name is required")
		return
	}
	if strings.TrimSpace(v.VehicleType) == "" {
		writeError(w, http.StatusBadRequest, "vehicle_type is required")
		return
	}
	if strings.TrimSpace(v.Phone) == "" {
		writeError(w, http.StatusBadRequest, "phone is required")
		return
	}

	var id int
	err := db.GetDB().QueryRow(
		`INSERT INTO vehicles (vehicle_number, driver_name, vehicle_type, phone, status)
		 VALUES ($1, $2, $3, $4, 'active')
		 RETURNING id`,
		v.VehicleNumber, v.DriverName, v.VehicleType, v.Phone,
	).Scan(&id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to create vehicle: %v", err))
		return
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"id":             fmt.Sprintf("veh_%d", id),
		"vehicle_number": v.VehicleNumber,
		"status":         "active",
		"time_ns":        strconv.FormatInt(elapsed, 10),
	})
}

// GetVehicles handles GET /vehicles
func GetVehicles(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	rows, err := db.GetDB().Query(
		`SELECT id, vehicle_number, driver_name, vehicle_type, phone, status, created_at
		 FROM vehicles ORDER BY created_at DESC`,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query vehicles: %v", err))
		return
	}
	defer rows.Close()

	vehicles := []models.Vehicle{}
	for rows.Next() {
		var v models.Vehicle
		var dbID int
		var createdAt time.Time

		if err := rows.Scan(&dbID, &v.VehicleNumber, &v.DriverName, &v.VehicleType, &v.Phone, &v.Status, &createdAt); err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to scan vehicle: %v", err))
			return
		}

		v.ID = fmt.Sprintf("veh_%d", dbID)
		v.CreatedAt = createdAt.Format(time.RFC3339)
		vehicles = append(vehicles, v)
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"vehicles": vehicles,
		"time_ns":  strconv.FormatInt(elapsed, 10),
	})
}
