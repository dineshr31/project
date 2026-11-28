package handlers

import (
	"encoding/json"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"
)

var simulationEnabled atomic.Bool

// GetSimulationStatus handles GET /simulation
func GetSimulationStatus(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"enabled": simulationEnabled.Load(),
		"time_ns": strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
	})
}

// SetSimulationStatus handles POST /simulation
func SetSimulationStatus(w http.ResponseWriter, r *http.Request) {
	start := time.Now()

	var body struct {
		Enabled *bool `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Enabled == nil {
		writeError(w, http.StatusBadRequest, "enabled (boolean) is required")
		return
	}

	simulationEnabled.Store(*body.Enabled)
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"enabled": simulationEnabled.Load(),
		"time_ns": strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
	})
}
