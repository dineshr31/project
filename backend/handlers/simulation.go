package handlers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var (
	simulationEnabled atomic.Bool
	simResetRequested atomic.Bool
)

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

	wasEnabled := simulationEnabled.Swap(*body.Enabled)
	if *body.Enabled && !wasEnabled {
		simResetRequested.Store(true)
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"enabled": simulationEnabled.Load(),
		"time_ns": strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
	})
}

type simPoint struct {
	Lat float64
	Lng float64
}

type simGeofence struct {
	ID          string      `json:"id"`
	Coordinates [][]float64 `json:"coordinates"`
}

type simVehicle struct {
	ID            string `json:"id"`
	VehicleNumber string `json:"vehicle_number"`
}

type simAlertRule struct {
	AlertID    string `json:"alert_id"`
	GeofenceID string `json:"geofence_id"`
	VehicleID  string `json:"vehicle_id"`
	Status     string `json:"status"`
}

type simTrack struct {
	Path     []simPoint
	Index    int
	RouteKey string
}

func simHaversineMeters(a, b simPoint) float64 {
	const R = 6371000.0
	dLat := (b.Lat - a.Lat) * math.Pi / 180.0
	dLng := (b.Lng - a.Lng) * math.Pi / 180.0
	lat1 := a.Lat * math.Pi / 180.0
	lat2 := b.Lat * math.Pi / 180.0
	h := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1)*math.Cos(lat2)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * R * math.Asin(math.Sqrt(h))
}

func simResamplePath(raw []simPoint, stepMeters float64) []simPoint {
	if len(raw) < 2 {
		return raw
	}
	out := []simPoint{raw[0]}
	for i := 0; i < len(raw)-1; i++ {
		a, b := raw[i], raw[i+1]
		dist := simHaversineMeters(a, b)
		if dist < 1.0 {
			continue
		}
		steps := int(math.Ceil(dist / stepMeters))
		for s := 1; s <= steps; s++ {
			t := float64(s) / float64(steps)
			out = append(out, simPoint{
				Lat: a.Lat + (b.Lat-a.Lat)*t,
				Lng: a.Lng + (b.Lng-a.Lng)*t,
			})
		}
	}
	return out
}

func simGeofenceBounds(gf simGeofence) (center simPoint, spanLat, spanLng float64) {
	if len(gf.Coordinates) == 0 {
		return simPoint{20.5937, 78.9629}, 0.02, 0.02
	}
	minLat, maxLat := gf.Coordinates[0][0], gf.Coordinates[0][0]
	minLng, maxLng := gf.Coordinates[0][1], gf.Coordinates[0][1]
	for _, c := range gf.Coordinates {
		if c[0] < minLat {
			minLat = c[0]
		}
		if c[0] > maxLat {
			maxLat = c[0]
		}
		if c[1] < minLng {
			minLng = c[1]
		}
		if c[1] > maxLng {
			maxLng = c[1]
		}
	}
	return simPoint{(minLat + maxLat) / 2.0, (minLng + maxLng) / 2.0},
		math.Max(maxLat-minLat, 0.005),
		math.Max(maxLng-minLng, 0.005)
}

func simTargetGeofences(vehicleID string, geofences []simGeofence, alerts []simAlertRule) []simGeofence {
	monitored := make(map[string]bool)
	for _, a := range alerts {
		if a.Status != "" && a.Status != "active" {
			continue
		}
		if a.VehicleID == "" || a.VehicleID == vehicleID {
			monitored[a.GeofenceID] = true
		}
	}
	if len(monitored) == 0 {
		return geofences
	}
	var filtered []simGeofence
	for _, g := range geofences {
		if monitored[g.ID] {
			filtered = append(filtered, g)
		}
	}
	if len(filtered) == 0 {
		return geofences
	}
	return filtered
}

func simBuildWaypoints(vehicleIndex int, targets []simGeofence) []simPoint {
	if len(targets) == 0 {
		base := simPoint{20.5937 + float64(vehicleIndex)*0.015, 78.9629 + float64(vehicleIndex)*0.015}
		return []simPoint{
			{base.Lat - 0.01, base.Lng - 0.01},
			{base.Lat + 0.01, base.Lng - 0.005},
			{base.Lat + 0.01, base.Lng + 0.01},
			{base.Lat - 0.01, base.Lng + 0.005},
			{base.Lat - 0.01, base.Lng - 0.01},
		}
	}

	angle := float64(vehicleIndex) * (math.Pi / 3.0)
	dx, dy := math.Cos(angle), math.Sin(angle)
	n := len(targets)
	waypoints := make([]simPoint, 0, n*3+1)
	for k := 0; k < n; k++ {
		gf := targets[(vehicleIndex+k)%n]
		center, spanLat, spanLng := simGeofenceBounds(gf)
		// Place outsideA just outside the polygon boundary (~0.68 * span) so entry happens within 2-4s
		outsideA := simPoint{Lat: center.Lat + dy*spanLat*0.68, Lng: center.Lng + dx*spanLng*0.68}
		outsideB := simPoint{Lat: center.Lat - dy*spanLat*0.75, Lng: center.Lng - dx*spanLng*0.75}
		waypoints = append(waypoints, outsideA, center, outsideB)
	}
	waypoints = append(waypoints, waypoints[0])
	return waypoints
}

func simFetchOSRM(client *http.Client, waypoints []simPoint) ([]simPoint, error) {
	if len(waypoints) < 2 {
		return waypoints, nil
	}
	parts := make([]string, len(waypoints))
	for i, p := range waypoints {
		parts[i] = fmt.Sprintf("%.6f,%.6f", p.Lng, p.Lat)
	}
	url := fmt.Sprintf(
		"https://router.project-osrm.org/route/v1/driving/%s?overview=full&geometries=geojson",
		strings.Join(parts, ";"),
	)
	resp, err := client.Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("OSRM HTTP %d", resp.StatusCode)
	}
	var data struct {
		Code   string `json:"code"`
		Routes []struct {
			Geometry struct {
				Coordinates [][]float64 `json:"coordinates"`
			} `json:"geometry"`
		} `json:"routes"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}
	if data.Code != "Ok" || len(data.Routes) == 0 || len(data.Routes[0].Geometry.Coordinates) < 2 {
		return nil, fmt.Errorf("OSRM no route")
	}
	raw := make([]simPoint, 0, len(data.Routes[0].Geometry.Coordinates))
	for _, c := range data.Routes[0].Geometry.Coordinates {
		raw = append(raw, simPoint{Lat: c[1], Lng: c[0]})
	}
	return raw, nil
}

// StartEmbeddedSimulator runs an in-process fleet simulator when Auto Sim is enabled.
// Used in single-container cloud deployments (e.g., Render) where no separate simulator container runs.
func StartEmbeddedSimulator(port string) {
	apiURL := fmt.Sprintf("http://127.0.0.1:%s", port)
	localClient := &http.Client{Timeout: 5 * time.Second}
	osrmClient := &http.Client{Timeout: 10 * time.Second}

	var (
		mu       sync.RWMutex
		vehicles []simVehicle
		tracks   = make(map[string]*simTrack)
		lastSync time.Time
	)

	syncState := func() {
		var vResp struct {
			Vehicles []simVehicle `json:"vehicles"`
		}
		var gResp struct {
			Geofences []simGeofence `json:"geofences"`
		}
		var aResp struct {
			Alerts []simAlertRule `json:"alerts"`
		}

		fetch := func(path string, target interface{}) error {
			resp, err := localClient.Get(apiURL + path)
			if err != nil {
				return err
			}
			defer resp.Body.Close()
			return json.NewDecoder(resp.Body).Decode(target)
		}

		if err := fetch("/vehicles", &vResp); err != nil {
			return
		}
		if err := fetch("/geofences", &gResp); err != nil {
			return
		}
		_ = fetch("/alerts", &aResp)

		parts := make([]string, 0, len(gResp.Geofences)+len(aResp.Alerts))
		for _, g := range gResp.Geofences {
			parts = append(parts, fmt.Sprintf("%s:%d", g.ID, len(g.Coordinates)))
		}
		for _, a := range aResp.Alerts {
			parts = append(parts, fmt.Sprintf("%s:%s:%s", a.AlertID, a.GeofenceID, a.VehicleID))
		}
		sig := strings.Join(parts, ",")

		mu.Lock()
		vehicles = vResp.Vehicles
		for i, v := range vehicles {
			tr, ok := tracks[v.ID]
			if !ok || tr.RouteKey != sig {
				mu.Unlock()
				targets := simTargetGeofences(v.ID, gResp.Geofences, aResp.Alerts)
				waypoints := simBuildWaypoints(i, targets)
				pts, err := simFetchOSRM(osrmClient, waypoints)
				if err != nil {
					pts = waypoints
				}
				// Adaptive step: ensure the first leg (outsideA -> center) is crossed within ~2 ticks (4s)
				step := 75.0
				if len(waypoints) >= 2 {
					firstLeg := simHaversineMeters(waypoints[0], waypoints[1])
					if needed := firstLeg / 2.0; needed > step {
						step = needed
					}
				}
				path := simResamplePath(pts, step)
				mu.Lock()
				tracks[v.ID] = &simTrack{Path: path, Index: 0, RouteKey: sig}
			}
		}
		lastSync = time.Now()
		mu.Unlock()
	}

	slog.Info("Embedded fleet simulator ready")
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	for range ticker.C {
		if !simulationEnabled.Load() {
			continue
		}
		if simResetRequested.Swap(false) {
			syncState()
			mu.Lock()
			for _, tr := range tracks {
				tr.Index = 0
			}
			mu.Unlock()
		}
		mu.RLock()
		needSync := time.Since(lastSync) > 10*time.Second || len(vehicles) == 0
		mu.RUnlock()
		if needSync {
			syncState()
		}

		mu.RLock()
		vList := make([]simVehicle, len(vehicles))
		copy(vList, vehicles)
		mu.RUnlock()

		for _, v := range vList {
			mu.Lock()
			tr := tracks[v.ID]
			if tr == nil || len(tr.Path) == 0 {
				mu.Unlock()
				continue
			}
			pt := tr.Path[tr.Index]
			tr.Index = (tr.Index + 1) % len(tr.Path)
			mu.Unlock()

			go func(vehID string, p simPoint) {
				payload, _ := json.Marshal(map[string]interface{}{
					"vehicle_id": vehID,
					"latitude":   math.Round(p.Lat*1e6) / 1e6,
					"longitude":  math.Round(p.Lng*1e6) / 1e6,
					"timestamp":  time.Now().UTC().Format(time.RFC3339),
				})
				resp, err := localClient.Post(apiURL+"/vehicles/location", "application/json", bytes.NewReader(payload))
				if err == nil {
					resp.Body.Close()
				}
			}(v.ID, pt)
		}
	}
}
