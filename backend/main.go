package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"geofence-api/db"
	"geofence-api/handlers"
	"geofence-api/middleware"
	"geofence-api/websocket"

	"github.com/gorilla/mux"
	"github.com/rs/cors"
)

func getEnv(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok {
		return value
	}
	return fallback
}

func getEnvFloat(key string, fallback float64) float64 {
	if v, ok := os.LookupEnv(key); ok {
		if f, err := strconv.ParseFloat(v, 64); err == nil && f > 0 {
			return f
		}
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v, ok := os.LookupEnv(key); ok {
		if i, err := strconv.Atoi(v); err == nil && i > 0 {
			return i
		}
	}
	return fallback
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	// Database connection configuration from environment variables
	dbHost := getEnv("DB_HOST", "postgis")
	dbPort := getEnv("DB_PORT", "5432")
	dbUser := getEnv("DB_USER", "postgres")
	dbPassword := getEnv("DB_PASSWORD", "postgres")
	dbName := getEnv("DB_NAME", "geofence_db")
	dbSSLMode := getEnv("DB_SSLMODE", "disable")

	connStr := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s",
		dbHost, dbPort, dbUser, dbPassword, dbName, dbSSLMode,
	)

	// Initialize database
	db.InitDB(connStr)

	// Rate limiter for high-frequency location updates
	rateLimit := getEnvFloat("LOCATION_RATE_LIMIT", 30)
	rateBurst := getEnvInt("LOCATION_RATE_BURST", 60)
	locationLimiter := middleware.NewRateLimiter(rateLimit, rateBurst)

	// Set up router
	r := mux.NewRouter()

	// Healthcheck route
	r.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":  "ok",
			"time_ns": strconv.FormatInt(time.Since(start).Nanoseconds(), 10),
		})
	}).Methods("GET")

	// Geofence routes
	r.HandleFunc("/geofences", handlers.CreateGeofence).Methods("POST")
	r.HandleFunc("/geofences", handlers.GetGeofences).Methods("GET")
	r.HandleFunc("/geofences/{geofence_id}", handlers.UpdateGeofence).Methods("PUT")
	r.HandleFunc("/geofences/{geofence_id}", handlers.DeleteGeofence).Methods("DELETE")

	// Vehicle routes
	r.HandleFunc("/vehicles", handlers.CreateVehicle).Methods("POST")
	r.HandleFunc("/vehicles", handlers.GetVehicles).Methods("GET")

	// Location routes (rate-limited POST)
	r.HandleFunc("/vehicles/location", locationLimiter.Middleware(handlers.UpdateVehicleLocation)).Methods("POST")
	r.HandleFunc("/vehicles/location/{vehicle_id}", handlers.GetVehicleLocation).Methods("GET")

	// Alert routes
	r.HandleFunc("/alerts/configure", handlers.ConfigureAlert).Methods("POST")
	r.HandleFunc("/alerts", handlers.GetAlerts).Methods("GET")
	r.HandleFunc("/alerts/{alert_id}", handlers.DeleteAlert).Methods("DELETE")

	// Violation routes
	r.HandleFunc("/violations/history", handlers.GetViolationHistory).Methods("GET")

	// WebSocket routes
	r.HandleFunc("/ws/alerts", websocket.HandleWebSocket)
	r.HandleFunc("/ws/locations", websocket.HandleLocationWebSocket)

	// Simulation control routes
	r.HandleFunc("/simulation", handlers.GetSimulationStatus).Methods("GET")
	r.HandleFunc("/simulation", handlers.SetSimulationStatus).Methods("POST")

	// CORS middleware
	c := cors.AllowAll()
	handler := c.Handler(r)

	port := getEnv("PORT", "8080")
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		logger.Info("Geofence API server starting", "port", port, "rate_limit", rateLimit, "rate_burst", rateBurst)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	if getEnv("EMBED_SIMULATOR", "true") == "true" {
		go handlers.StartEmbeddedSimulator(port)
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	select {
	case err := <-errCh:
		logger.Error("server error", "error", err)
		os.Exit(1)
	case sig := <-stop:
		logger.Info("shutting down server", "signal", sig.String())
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(ctx); err != nil {
			logger.Error("graceful shutdown failed", "error", err)
		}
		logger.Info("server stopped")
	}
}
