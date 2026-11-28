package websocket

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"geofence-api/models"

	gorillaws "github.com/gorilla/websocket"
)

var upgrader = gorillaws.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all origins
	},
}

// hub is the global WebSocket hub.
type hub struct {
	clients    map[*gorillaws.Conn]bool
	broadcast  chan []byte
	register   chan *gorillaws.Conn
	unregister chan *gorillaws.Conn
	mu         sync.RWMutex
}

// GlobalHub is the singleton WebSocket hub for alerts.
var GlobalHub *hub

// LocationHub is the singleton WebSocket hub for live vehicle locations.
var LocationHub *hub

func init() {
	GlobalHub = &hub{
		clients:    make(map[*gorillaws.Conn]bool),
		broadcast:  make(chan []byte, 256),
		register:   make(chan *gorillaws.Conn),
		unregister: make(chan *gorillaws.Conn),
	}
	go GlobalHub.Run()

	LocationHub = &hub{
		clients:    make(map[*gorillaws.Conn]bool),
		broadcast:  make(chan []byte, 512),
		register:   make(chan *gorillaws.Conn),
		unregister: make(chan *gorillaws.Conn),
	}
	go LocationHub.Run()
}

// Run starts the hub's main event loop.
func (h *hub) Run() {
	for {
		select {
		case conn := <-h.register:
			h.mu.Lock()
			h.clients[conn] = true
			h.mu.Unlock()
			log.Printf("WebSocket client connected. Total: %d", len(h.clients))

		case conn := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[conn]; ok {
				delete(h.clients, conn)
				conn.Close()
			}
			h.mu.Unlock()
			log.Printf("WebSocket client disconnected. Total: %d", len(h.clients))

		case message := <-h.broadcast:
			h.mu.RLock()
			for conn := range h.clients {
				if err := conn.WriteMessage(gorillaws.TextMessage, message); err != nil {
					log.Printf("WebSocket write error: %v", err)
					conn.Close()
					delete(h.clients, conn)
				}
			}
			h.mu.RUnlock()
		}
	}
}

// HandleWebSocket upgrades an HTTP connection to WebSocket and registers it for alerts.
func HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	serveHub(GlobalHub, w, r)
}

// HandleLocationWebSocket upgrades an HTTP connection to WebSocket and registers it for live locations.
func HandleLocationWebSocket(w http.ResponseWriter, r *http.Request) {
	serveHub(LocationHub, w, r)
}

func serveHub(h *hub, w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WebSocket upgrade error: %v", err)
		return
	}

	h.register <- conn

	// Read messages in a goroutine to detect disconnect
	go func() {
		defer func() {
			h.unregister <- conn
		}()
		for {
			_, _, err := conn.ReadMessage()
			if err != nil {
				break
			}
		}
	}()
}

// BroadcastAlert marshals a WebSocketAlert to JSON and sends it to all connected clients.
func BroadcastAlert(alert models.WebSocketAlert) {
	data, err := json.Marshal(alert)
	if err != nil {
		log.Printf("Failed to marshal WebSocket alert: %v", err)
		return
	}
	GlobalHub.broadcast <- data
}

// BroadcastLocation marshals any location payload to JSON and sends it to all location subscribers.
func BroadcastLocation(payload interface{}) {
	data, err := json.Marshal(payload)
	if err != nil {
		log.Printf("Failed to marshal WebSocket location: %v", err)
		return
	}
	LocationHub.broadcast <- data
}
