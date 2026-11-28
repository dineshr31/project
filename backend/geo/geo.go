package geo

import (
	"errors"
	"fmt"
	"math"
	"strings"
)

// ValidCategories lists the allowed geofence category values.
var ValidCategories = map[string]bool{
	"delivery_zone":   true,
	"restricted_zone": true,
	"toll_zone":       true,
	"customer_area":   true,
}

// ValidateCategory checks that category is one of the allowed geofence types.
func ValidateCategory(category string) error {
	if !ValidCategories[category] {
		return fmt.Errorf("category must be one of: delivery_zone, restricted_zone, toll_zone, customer_area")
	}
	return nil
}

// ValidateLatLng validates that a latitude/longitude pair is finite and within WGS84 bounds.
func ValidateLatLng(lat, lng float64) error {
	if math.IsNaN(lat) || math.IsInf(lat, 0) {
		return errors.New("latitude must be a finite number")
	}
	if math.IsNaN(lng) || math.IsInf(lng, 0) {
		return errors.New("longitude must be a finite number")
	}
	if lat < -90 || lat > 90 {
		return errors.New("latitude must be between -90 and 90")
	}
	if lng < -180 || lng > 180 {
		return errors.New("longitude must be between -180 and 180")
	}
	return nil
}

// ValidatePolygon validates an API polygon ring of [latitude, longitude] pairs.
func ValidatePolygon(coords [][]float64) error {
	if len(coords) < 4 {
		return errors.New("coordinates must have at least 4 points (closed polygon)")
	}

	type point struct {
		lat float64
		lng float64
	}
	unique := make(map[point]struct{}, len(coords))

	for i, coord := range coords {
		if len(coord) != 2 {
			return fmt.Errorf("coordinate at index %d must have exactly 2 values [lat, lng]", i)
		}
		if err := ValidateLatLng(coord[0], coord[1]); err != nil {
			return err
		}
		unique[point{lat: coord[0], lng: coord[1]}] = struct{}{}
	}

	first := coords[0]
	last := coords[len(coords)-1]
	if first[0] != last[0] || first[1] != last[1] {
		return errors.New("first coordinate must equal last coordinate (closed polygon)")
	}

	if len(unique) < 3 {
		return errors.New("polygon must contain at least 3 distinct vertices")
	}

	return nil
}

// ToWKT converts [lat, lng] coordinates into a PostGIS WKT POLYGON((lng lat, ...)) string.
func ToWKT(coords [][]float64) string {
	wktPoints := make([]string, 0, len(coords))
	for _, coord := range coords {
		wktPoints = append(wktPoints, fmt.Sprintf("%f %f", coord[1], coord[0]))
	}
	return fmt.Sprintf("POLYGON((%s))", strings.Join(wktPoints, ", "))
}

// DiffGeofenceStates compares previous inside states with currently containing geofence IDs
// and returns newly entered and newly exited geofence IDs.
func DiffGeofenceStates(previousState map[int]bool, currentIDs []int) (entries []int, exits []int) {
	currentSet := make(map[int]bool, len(currentIDs))
	for _, gID := range currentIDs {
		currentSet[gID] = true
		if !previousState[gID] {
			entries = append(entries, gID)
		}
	}

	for gID, wasInside := range previousState {
		if wasInside && !currentSet[gID] {
			exits = append(exits, gID)
		}
	}
	return entries, exits
}

// MatchesAlertRule returns true if an alert rule matches the given geofence event.
func MatchesAlertRule(ruleGeofenceID int, ruleVehicleID *int, ruleEventType string, eventGeofenceID int, eventVehicleID int, eventType string) bool {
	if ruleGeofenceID != eventGeofenceID {
		return false
	}
	if ruleVehicleID != nil && *ruleVehicleID != eventVehicleID {
		return false
	}
	return ruleEventType == "both" || ruleEventType == eventType
}
