package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Geofence struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"`
	Coordinates [][]float64 `json:"coordinates"`
	Category    string      `json:"category"`
}

type GeofencesResponse struct {
	Geofences []Geofence `json:"geofences"`
}

type Vehicle struct {
	ID            string `json:"id"`
	VehicleNumber string `json:"vehicle_number"`
	DriverName    string `json:"driver_name"`
}

type VehiclesResponse struct {
	Vehicles []Vehicle `json:"vehicles"`
}

type SimulationStatusResponse struct {
	Enabled bool `json:"enabled"`
}

type LocationPayload struct {
	VehicleID string  `json:"vehicle_id"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	Timestamp string  `json:"timestamp"`
}

type Point struct {
	Lat float64
	Lng float64
}

type VehicleTrack struct {
	Path      []Point
	Index     int
	RouteKey  string
}

type osrmResponse struct {
	Code   string `json:"code"`
	Routes []struct {
		Geometry struct {
			Coordinates [][]float64 `json:"coordinates"` // [lng, lat]
		} `json:"geometry"`
	} `json:"routes"`
}

func getEnv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// haversineMeters returns distance in meters between two lat/lng points.
func haversineMeters(a, b Point) float64 {
	const R = 6371000.0
	dLat := (b.Lat - a.Lat) * math.Pi / 180.0
	dLng := (b.Lng - a.Lng) * math.Pi / 180.0
	lat1 := a.Lat * math.Pi / 180.0
	lat2 := b.Lat * math.Pi / 180.0

	h := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1)*math.Cos(lat2)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * R * math.Asin(math.Sqrt(h))
}

// resamplePath interpolates a polyline so consecutive points are ~stepMeters apart.
func resamplePath(raw []Point, stepMeters float64) []Point {
	if len(raw) < 2 {
		return raw
	}
	out := []Point{raw[0]}
	for i := 0; i < len(raw)-1; i++ {
		a, b := raw[i], raw[i+1]
		dist := haversineMeters(a, b)
		if dist < 1.0 {
			continue
		}
		steps := int(math.Ceil(dist / stepMeters))
		for s := 1; s <= steps; s++ {
			t := float64(s) / float64(steps)
			out = append(out, Point{
				Lat: a.Lat + (b.Lat-a.Lat)*t,
				Lng: a.Lng + (b.Lng-a.Lng)*t,
			})
		}
	}
	return out
}

func geofenceBounds(gf Geofence) (center Point, spanLat, spanLng float64) {
	if len(gf.Coordinates) == 0 {
		return Point{20.5937, 78.9629}, 0.02, 0.02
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
	return Point{(minLat + maxLat) / 2.0, (minLng + maxLng) / 2.0},
		math.Max(maxLat-minLat, 0.005),
		math.Max(maxLng-minLng, 0.005)
}

// buildWaypoints creates a patrol loop passing into and out of geofences.
func buildWaypoints(vehicleIndex int, geofences []Geofence) []Point {
	if len(geofences) == 0 {
		base := Point{20.5937 + float64(vehicleIndex)*0.015, 78.9629 + float64(vehicleIndex)*0.015}
		return []Point{
			{base.Lat - 0.01, base.Lng - 0.01},
			{base.Lat + 0.01, base.Lng - 0.005},
			{base.Lat + 0.01, base.Lng + 0.01},
			{base.Lat - 0.01, base.Lng + 0.005},
			{base.Lat - 0.01, base.Lng - 0.01},
		}
	}

	gf := geofences[vehicleIndex%len(geofences)]
	center, spanLat, spanLng := geofenceBounds(gf)

	// Vary approach direction per vehicle so they don't all follow the exact same street
	angle := float64(vehicleIndex) * (math.Pi / 3.0)
	dx := math.Cos(angle)
	dy := math.Sin(angle)

	outsideA := Point{
		Lat: center.Lat + dy*spanLat*1.1,
		Lng: center.Lng + dx*spanLng*1.1,
	}
	outsideB := Point{
		Lat: center.Lat - dy*spanLat*1.1,
		Lng: center.Lng - dx*spanLng*1.1,
	}

	// If multiple geofences exist, visit a second geofence as well
	if len(geofences) > 1 {
		gf2 := geofences[(vehicleIndex+1)%len(geofences)]
		center2, _, _ := geofenceBounds(gf2)
		return []Point{outsideA, center, outsideB, center2, outsideA}
	}

	return []Point{outsideA, center, outsideB, outsideA}
}

// fetchOSRMRoute snaps waypoints onto real drivable streets using OSRM.
func fetchOSRMRoute(client *http.Client, waypoints []Point) ([]Point, error) {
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

	var data osrmResponse
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}
	if data.Code != "Ok" || len(data.Routes) == 0 || len(data.Routes[0].Geometry.Coordinates) < 2 {
		return nil, fmt.Errorf("OSRM returned no route (%s)", data.Code)
	}

	raw := make([]Point, 0, len(data.Routes[0].Geometry.Coordinates))
	for _, c := range data.Routes[0].Geometry.Coordinates {
		raw = append(raw, Point{Lat: c[1], Lng: c[0]})
	}
	return raw, nil
}

func buildVehiclePath(client *http.Client, vehicleIndex int, geofences []Geofence, stepMeters float64) []Point {
	waypoints := buildWaypoints(vehicleIndex, geofences)
	roadPts, err := fetchOSRMRoute(client, waypoints)
	if err != nil {
		log.Printf("OSRM fallback to direct waypoints for vehicle #%d: %v", vehicleIndex+1, err)
		return resamplePath(waypoints, stepMeters)
	}
	return resamplePath(roadPts, stepMeters)
}

func fetchJSON(client *http.Client, url string, target interface{}) error {
	resp, err := client.Get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d from %s", resp.StatusCode, url)
	}
	return json.NewDecoder(resp.Body).Decode(target)
}

func postLocation(client *http.Client, apiURL string, payload LocationPayload) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	resp, err := client.Post(apiURL+"/vehicles/location", "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d updating %s", resp.StatusCode, payload.VehicleID)
	}
	return nil
}

func geofenceSignature(geofences []Geofence) string {
	ids := make([]string, len(geofences))
	for i, g := range geofences {
		ids[i] = g.ID
	}
	return strings.Join(ids, ",")
}

func main() {
	apiURL := getEnv("API_URL", "http://backend:8080")
	intervalMs, err := strconv.Atoi(getEnv("INTERVAL_MS", "2000"))
	if err != nil || intervalMs < 500 {
		intervalMs = 2000
	}
	stepMeters, err := strconv.ParseFloat(getEnv("STEP_METERS", "35"), 64)
	if err != nil || stepMeters < 5 {
		stepMeters = 35
	}

	apiClient := &http.Client{Timeout: 5 * time.Second}
	osrmClient := &http.Client{Timeout: 10 * time.Second}
	log.Printf("Road-following fleet simulator starting (API_URL=%s, interval=%dms, step=%.0fm)", apiURL, intervalMs, stepMeters)

	var (
		mu       sync.RWMutex
		vehicles []Vehicle
		tracks   = make(map[string]*VehicleTrack)
	)

	syncState := func() {
		var vResp VehiclesResponse
		if err := fetchJSON(apiClient, apiURL+"/vehicles", &vResp); err != nil {
			log.Printf("Waiting for backend /vehicles: %v", err)
			return
		}
		var gResp GeofencesResponse
		if err := fetchJSON(apiClient, apiURL+"/geofences", &gResp); err != nil {
			log.Printf("Waiting for backend /geofences: %v", err)
			return
		}

		sig := geofenceSignature(gResp.Geofences)
		mu.Lock()
		vehicles = vResp.Vehicles
		for i, v := range vehicles {
			tr, exists := tracks[v.ID]
			if !exists || tr.RouteKey != sig {
				mu.Unlock()
				path := buildVehiclePath(osrmClient, i, gResp.Geofences, stepMeters)
				mu.Lock()
				startIdx := 0
				if len(path) > 0 {
					startIdx = (i * 7) % len(path)
				}
				tracks[v.ID] = &VehicleTrack{
					Path:     path,
					Index:    startIdx,
					RouteKey: sig,
				}
				log.Printf("Built road route for %s (%d points)", v.VehicleNumber, len(path))
			}
		}
		mu.Unlock()
	}

	// Initial sync with retry
	for {
		syncState()
		mu.RLock()
		ready := vehicles != nil
		mu.RUnlock()
		if ready {
			break
		}
		time.Sleep(3 * time.Second)
	}

	// Refresh vehicles & geofences every 15 seconds to pick up newly added ones
	go func() {
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			syncState()
		}
	}()

	ticker := time.NewTicker(time.Duration(intervalMs) * time.Millisecond)
	defer ticker.Stop()

	for range ticker.C {
		var simStatus SimulationStatusResponse
		if err := fetchJSON(apiClient, apiURL+"/simulation", &simStatus); err != nil || !simStatus.Enabled {
			continue
		}

		mu.RLock()
		vList := make([]Vehicle, len(vehicles))
		copy(vList, vehicles)
		mu.RUnlock()

		if len(vList) == 0 {
			continue
		}

		var wg sync.WaitGroup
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

			wg.Add(1)
			go func(veh Vehicle, p Point) {
				defer wg.Done()
				err := postLocation(apiClient, apiURL, LocationPayload{
					VehicleID: veh.ID,
					Latitude:  math.Round(p.Lat*1e6) / 1e6,
					Longitude: math.Round(p.Lng*1e6) / 1e6,
					Timestamp: time.Now().UTC().Format(time.RFC3339),
				})
				if err != nil {
					log.Printf("Location update error for %s: %v", veh.ID, err)
				}
			}(v, pt)
		}
		wg.Wait()
	}
}
