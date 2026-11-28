package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"time"
)

func postJSON(client *http.Client, url string, payload interface{}) (map[string]interface{}, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	resp, err := client.Post(url, "application/json", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var out map[string]interface{}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	if resp.StatusCode >= 300 {
		return out, fmt.Errorf("HTTP %d: %v", resp.StatusCode, out)
	}
	return out, nil
}

func main() {
	apiURL := flag.String("api", "http://localhost:8082", "Backend API base URL")
	flag.Parse()

	client := &http.Client{Timeout: 5 * time.Second}

	geofences := []map[string]interface{}{
		{
			"name":        "Indiranagar Delivery Zone",
			"description": "Primary east-city delivery zone",
			"category":    "delivery_zone",
			"coordinates": [][]float64{
				{12.9710, 77.6320},
				{12.9840, 77.6320},
				{12.9840, 77.6480},
				{12.9710, 77.6480},
				{12.9710, 77.6320},
			},
		},
		{
			"name":        "Airside Restricted Zone",
			"description": "High-security restricted perimeter",
			"category":    "restricted_zone",
			"coordinates": [][]float64{
				{12.9520, 77.6520},
				{12.9640, 77.6520},
				{12.9640, 77.6680},
				{12.9520, 77.6680},
				{12.9520, 77.6520},
			},
		},
		{
			"name":        "MG Road Customer Area",
			"description": "Priority commercial customer hub",
			"category":    "customer_area",
			"coordinates": [][]float64{
				{12.9720, 77.6000},
				{12.9800, 77.6000},
				{12.9800, 77.6140},
				{12.9720, 77.6140},
				{12.9720, 77.6000},
			},
		},
	}

	var geoIDs []string
	for _, gf := range geofences {
		res, err := postJSON(client, *apiURL+"/geofences", gf)
		if err != nil {
			log.Printf("Geofence %v skipped/failed: %v", gf["name"], err)
			continue
		}
		if id, ok := res["id"].(string); ok {
			geoIDs = append(geoIDs, id)
			log.Printf("Created geofence %s (%s)", gf["name"], id)
		}
	}

	vehicles := []map[string]interface{}{
		{"vehicle_number": "KA-01-AB-1234", "driver_name": "Arjun Rao", "vehicle_type": "truck", "phone": "+919876543210"},
		{"vehicle_number": "KA-05-CD-5678", "driver_name": "Priya Nair", "vehicle_type": "van", "phone": "+919876543211"},
		{"vehicle_number": "MH-12-EF-9012", "driver_name": "Vikram Singh", "vehicle_type": "car", "phone": "+919876543212"},
	}

	for _, veh := range vehicles {
		res, err := postJSON(client, *apiURL+"/vehicles", veh)
		if err != nil {
			log.Printf("Vehicle %v skipped/failed (may already exist): %v", veh["vehicle_number"], err)
			continue
		}
		log.Printf("Registered vehicle %s (%v)", veh["vehicle_number"], res["id"])
	}

	for _, gid := range geoIDs {
		res, err := postJSON(client, *apiURL+"/alerts/configure", map[string]interface{}{
			"geofence_id": gid,
			"event_type":  "both",
		})
		if err != nil {
			log.Printf("Alert rule for %s failed: %v", gid, err)
			continue
		}
		log.Printf("Configured alert rule %v for %s (all vehicles, both)", res["alert_id"], gid)
	}

	log.Println("Demo seed complete.")
}
