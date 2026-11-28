package db

import (
	"database/sql"
	"fmt"
	"log"

	_ "github.com/lib/pq"
)

var database *sql.DB

// InitDB opens the database connection and creates all required tables and indexes.
func InitDB(connStr string) {
	var err error
	database, err = sql.Open("postgres", connStr)
	if err != nil {
		log.Fatalf("Failed to open database: %v", err)
	}

	if err = database.Ping(); err != nil {
		log.Fatalf("Failed to ping database: %v", err)
	}

	// Enable PostGIS extension
	if _, err = database.Exec("CREATE EXTENSION IF NOT EXISTS postgis"); err != nil {
		log.Fatalf("Failed to create PostGIS extension: %v", err)
	}

	// Create tables
	tables := []string{
		`CREATE TABLE IF NOT EXISTS geofences (
			id SERIAL PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			description TEXT,
			category VARCHAR(50) NOT NULL CHECK (category IN ('delivery_zone', 'restricted_zone', 'toll_zone', 'customer_area')),
			boundary GEOMETRY(Polygon, 4326),
			coordinates_json JSONB,
			status VARCHAR(20) DEFAULT 'active',
			created_at TIMESTAMPTZ DEFAULT now()
		)`,
		`CREATE TABLE IF NOT EXISTS vehicles (
			id SERIAL PRIMARY KEY,
			vehicle_number VARCHAR(100) UNIQUE NOT NULL,
			driver_name VARCHAR(255) NOT NULL,
			vehicle_type VARCHAR(100) NOT NULL,
			phone VARCHAR(50) NOT NULL,
			status VARCHAR(20) DEFAULT 'active',
			created_at TIMESTAMPTZ DEFAULT now()
		)`,
		`CREATE TABLE IF NOT EXISTS vehicle_locations (
			id SERIAL PRIMARY KEY,
			vehicle_id INT NOT NULL REFERENCES vehicles(id),
			latitude DOUBLE PRECISION NOT NULL,
			longitude DOUBLE PRECISION NOT NULL,
			point GEOMETRY(Point, 4326),
			recorded_at TIMESTAMPTZ NOT NULL,
			created_at TIMESTAMPTZ DEFAULT now()
		)`,
		`CREATE TABLE IF NOT EXISTS vehicle_geofence_state (
			vehicle_id INT NOT NULL,
			geofence_id INT NOT NULL,
			is_inside BOOLEAN NOT NULL,
			updated_at TIMESTAMPTZ DEFAULT now(),
			PRIMARY KEY (vehicle_id, geofence_id)
		)`,
		`CREATE TABLE IF NOT EXISTS alert_rules (
			id SERIAL PRIMARY KEY,
			geofence_id INT NOT NULL REFERENCES geofences(id),
			vehicle_id INT,
			event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('entry', 'exit', 'both')),
			status VARCHAR(20) DEFAULT 'active',
			created_at TIMESTAMPTZ DEFAULT now()
		)`,
		`CREATE TABLE IF NOT EXISTS violations (
			id SERIAL PRIMARY KEY,
			vehicle_id INT NOT NULL,
			geofence_id INT NOT NULL,
			event_type VARCHAR(20) NOT NULL,
			latitude DOUBLE PRECISION NOT NULL,
			longitude DOUBLE PRECISION NOT NULL,
			recorded_at TIMESTAMPTZ NOT NULL,
			created_at TIMESTAMPTZ DEFAULT now()
		)`,
	}

	for _, t := range tables {
		if _, err = database.Exec(t); err != nil {
			log.Fatalf("Failed to create table: %v\nSQL: %s", err, t)
		}
	}

	// Create indexes
	indexes := []string{
		`CREATE INDEX IF NOT EXISTS idx_geofences_boundary ON geofences USING GIST (boundary)`,
		`CREATE INDEX IF NOT EXISTS idx_vehicle_locations_point ON vehicle_locations USING GIST (point)`,
		`CREATE INDEX IF NOT EXISTS idx_vehicle_locations_vehicle_id ON vehicle_locations (vehicle_id)`,
		`CREATE INDEX IF NOT EXISTS idx_violations_vehicle_geofence ON violations (vehicle_id, geofence_id)`,
	}

	for _, idx := range indexes {
		if _, err = database.Exec(idx); err != nil {
			log.Fatalf("Failed to create index: %v\nSQL: %s", err, idx)
		}
	}

	fmt.Println("Database initialized successfully")
}

// GetDB returns the database connection pool.
func GetDB() *sql.DB {
	return database
}
