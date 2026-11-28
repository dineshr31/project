package geo

import (
	"math"
	"sort"
	"testing"
)

func TestValidateCategory(t *testing.T) {
	valid := []string{"delivery_zone", "restricted_zone", "toll_zone", "customer_area"}
	for _, cat := range valid {
		if err := ValidateCategory(cat); err != nil {
			t.Errorf("expected %q to be valid, got %v", cat, err)
		}
	}
	if err := ValidateCategory("unknown_zone"); err == nil {
		t.Error("expected error for invalid category")
	}
}

func TestValidateLatLng(t *testing.T) {
	if err := ValidateLatLng(12.9716, 77.5946); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	cases := []struct {
		name string
		lat  float64
		lng  float64
	}{
		{"lat too high", 91, 0},
		{"lat too low", -91, 0},
		{"lng too high", 0, 181},
		{"lng too low", 0, -181},
		{"nan lat", math.NaN(), 0},
		{"inf lng", 0, math.Inf(1)},
	}
	for _, tc := range cases {
		if err := ValidateLatLng(tc.lat, tc.lng); err == nil {
			t.Errorf("%s: expected error, got nil", tc.name)
		}
	}
}

func TestValidatePolygon(t *testing.T) {
	validPoly := [][]float64{
		{37.7749, -122.4194},
		{37.7849, -122.4194},
		{37.7849, -122.4094},
		{37.7749, -122.4194},
	}
	if err := ValidatePolygon(validPoly); err != nil {
		t.Fatalf("expected valid polygon, got %v", err)
	}

	// Too few points
	if err := ValidatePolygon(validPoly[:3]); err == nil {
		t.Error("expected error for < 4 points")
	}

	// Unclosed
	unclosed := [][]float64{
		{37.7749, -122.4194},
		{37.7849, -122.4194},
		{37.7849, -122.4094},
		{37.7749, -122.4094},
	}
	if err := ValidatePolygon(unclosed); err == nil {
		t.Error("expected error for unclosed polygon")
	}

	// Degenerate (fewer than 3 distinct vertices)
	degenerate := [][]float64{
		{10, 20},
		{10, 20},
		{10, 20},
		{10, 20},
	}
	if err := ValidatePolygon(degenerate); err == nil {
		t.Error("expected error for degenerate polygon")
	}
}

func TestToWKT(t *testing.T) {
	coords := [][]float64{{12.0, 77.0}, {13.0, 77.0}, {13.0, 78.0}, {12.0, 77.0}}
	got := ToWKT(coords)
	want := "POLYGON((77.000000 12.000000, 77.000000 13.000000, 78.000000 13.000000, 77.000000 12.000000))"
	if got != want {
		t.Errorf("ToWKT() = %q, want %q", got, want)
	}
}

func TestDiffGeofenceStates(t *testing.T) {
	prev := map[int]bool{
		1: true,
		2: true,
		3: false,
	}
	current := []int{2, 4}
	entries, exits := DiffGeofenceStates(prev, current)
	sort.Ints(entries)
	sort.Ints(exits)

	if len(entries) != 1 || entries[0] != 4 {
		t.Errorf("entries = %v, want [4]", entries)
	}
	if len(exits) != 1 || exits[0] != 1 {
		t.Errorf("exits = %v, want [1]", exits)
	}
}

func TestMatchesAlertRule(t *testing.T) {
	veh1 := 1
	if !MatchesAlertRule(10, nil, "both", 10, 99, "entry") {
		t.Error("expected wildcard vehicle + both to match")
	}
	if MatchesAlertRule(10, &veh1, "entry", 10, 2, "entry") {
		t.Error("expected specific vehicle mismatch to fail")
	}
	if !MatchesAlertRule(10, &veh1, "exit", 10, 1, "exit") {
		t.Error("expected exact vehicle + exit to match")
	}
	if MatchesAlertRule(10, nil, "entry", 11, 1, "entry") {
		t.Error("expected geofence mismatch to fail")
	}
}
