package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"geofence-api/db"
	"geofence-api/geo"
	"geofence-api/models"
)

// CreateGeofence handles POST /geofences
func CreateGeofence(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	var g models.Geofence
	if err := json.NewDecoder(r.Body).Decode(&g); err != nil {
		writeError(w, http.StatusBadRequest, "Invalid JSON body")
		return
	}

	// Validate name
	if strings.TrimSpace(g.Name) == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}

	// Validate category and polygon geometry
	if err := geo.ValidateCategory(g.Category); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := geo.ValidatePolygon(g.Coordinates); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Build WKT polygon string — API sends [lat, lng] but PostGIS uses (lng lat)
	wkt := geo.ToWKT(g.Coordinates)

	// Marshal coordinates to JSON for storage
	coordsJSON, err := json.Marshal(g.Coordinates)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to marshal coordinates")
		return
	}

	var id int
	err = db.GetDB().QueryRow(
		`INSERT INTO geofences (name, description, category, boundary, coordinates_json, status)
		 VALUES ($1, $2, $3, ST_GeomFromText($4, 4326), $5, 'active')
		 RETURNING id`,
		g.Name, g.Description, g.Category, wkt, coordsJSON,
	).Scan(&id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to create geofence: %v", err))
		return
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"id":      fmt.Sprintf("geo_%d", id),
		"name":    g.Name,
		"status":  "active",
		"time_ns": strconv.FormatInt(elapsed, 10),
	})
}

// GetGeofences handles GET /geofences
func GetGeofences(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	query := `SELECT id, name, description, category, coordinates_json, status, created_at FROM geofences`
	args := []interface{}{}

	category := r.URL.Query().Get("category")
	if category != "" {
		query += " WHERE category = $1"
		args = append(args, category)
	}

	query += " ORDER BY created_at DESC"

	rows, err := db.GetDB().Query(query, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to query geofences: %v", err))
		return
	}
	defer rows.Close()

	geofences := []models.Geofence{}
	for rows.Next() {
		var g models.Geofence
		var dbID int
		var coordsJSON []byte
		var createdAt time.Time
		var description *string

		if err := rows.Scan(&dbID, &g.Name, &description, &g.Category, &coordsJSON, &g.Status, &createdAt); err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Sprintf("Failed to scan geofence: %v", err))
			return
		}

		g.ID = fmt.Sprintf("geo_%d", dbID)
		if description != nil {
			g.Description = *description
		}
		g.CreatedAt = createdAt.Format(time.RFC3339)

		if coordsJSON != nil {
			json.Unmarshal(coordsJSON, &g.Coordinates)
		}

		geofences = append(geofences, g)
	}

	elapsed := time.Since(start).Nanoseconds()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"geofences": geofences,
		"time_ns":   strconv.FormatInt(elapsed, 10),
	})
}
