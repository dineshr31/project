package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCreateGeofenceValidation(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{"invalid json", `{bad`},
		{"missing name", `{"name":"","category":"delivery_zone","coordinates":[[0,0],[1,0],[1,1],[0,0]]}`},
		{"invalid category", `{"name":"Z","category":"invalid","coordinates":[[0,0],[1,0],[1,1],[0,0]]}`},
		{"too few points", `{"name":"Z","category":"delivery_zone","coordinates":[[0,0],[1,0],[0,0]]}`},
		{"unclosed polygon", `{"name":"Z","category":"delivery_zone","coordinates":[[0,0],[1,0],[1,1],[0,1]]}`},
		{"degenerate polygon", `{"name":"Z","category":"delivery_zone","coordinates":[[5,5],[5,5],[5,5],[5,5]]}`},
		{"invalid lat", `{"name":"Z","category":"delivery_zone","coordinates":[[95,0],[1,0],[1,1],[95,0]]}`},
	}

	for _, tc := range cases {
		req := httptest.NewRequest(http.MethodPost, "/geofences", bytes.NewBufferString(tc.body))
		rec := httptest.NewRecorder()
		CreateGeofence(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%s: expected 400, got %d (%s)", tc.name, rec.Code, rec.Body.String())
		}
		var payload map[string]interface{}
		if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
			t.Errorf("%s: expected JSON response, got error: %v", tc.name, err)
		}
		if payload["error"] == nil {
			t.Errorf("%s: expected error field in JSON", tc.name)
		}
	}
}
