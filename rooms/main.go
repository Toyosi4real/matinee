// Command rooms keeps groups of people at the same moment of the same film.
package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

const (
	maxRooms   = 500
	keepFor    = 30 * time.Minute
	spareFor   = 2 * time.Minute // how long an empty room is safe when every room is in use
	maxSilence = 90 * time.Second
	// Without 0, O, 1, I and L, so a code can be read out loud.
	letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
)

var filmID = regexp.MustCompile(`^Q[0-9]{1,12}$`)

type Hub struct {
	mu      sync.Mutex
	rooms   map[string]*Room
	now     func() time.Time
	origins []string
	echoes  *Echoes
	// Made from the owner's ADMIN_KEY. Empty means the control room cannot reach this server at all.
	adminToken string
	// Shared with the website, which signs passes with it. Empty means nobody can be vouched for, and everybody is a guest.
	passKey string
}

func NewHub(origins []string) *Hub {
	return &Hub{rooms: map[string]*Room{}, now: time.Now, origins: origins, echoes: NewEchoes("")}
}

func newCode() string {
	b := make([]byte, 6)
	rand.Read(b)
	for i := range b {
		b[i] = letters[int(b[i])%len(letters)]
	}
	return string(b)
}

func (h *Hub) sweep() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for code, r := range h.rooms {
		if r.idle() > keepFor {
			delete(h.rooms, code)
		}
	}
}

// makeWay closes the room that has stood empty the longest, so rooms nobody came back to cannot keep everybody else out.
// The caller holds h.mu.
func (h *Hub) makeWay() bool {
	oldest, longest := "", spareFor
	for code, r := range h.rooms {
		if idle := r.idle(); idle > longest {
			oldest, longest = code, idle
		}
	}
	if oldest == "" {
		return false
	}
	delete(h.rooms, oldest)
	return true
}

func (h *Hub) find(code string) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.rooms[strings.ToUpper(code)]
}

// parseOrigins reads the -origins list. A browser sends an origin with no spaces and no closing slash,
// so "http://a.test/, http://b.test" has to be tidied or neither website would ever match.
func parseOrigins(list string) []string {
	var origins []string
	for _, o := range strings.Split(list, ",") {
		if o = strings.TrimRight(strings.TrimSpace(o), "/"); o != "" {
			origins = append(origins, o)
		}
	}
	return origins
}

func (h *Hub) allowed(origin string) bool {
	for _, o := range h.origins {
		if o == origin {
			return true
		}
	}
	return false
}

func answer(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func (h *Hub) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { answer(w, 200, map[string]bool{"ok": true}) })
	mux.HandleFunc("POST /rooms", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Film string `json:"film"`
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body) != nil || !filmID.MatchString(body.Film) {
			answer(w, 400, map[string]string{"error": "Choose a film first"})
			return
		}
		h.sweep()
		h.mu.Lock()
		defer h.mu.Unlock()
		if len(h.rooms) >= maxRooms && !h.makeWay() {
			answer(w, 503, map[string]string{"error": "Every room is in use. Try again in a few minutes."})
			return
		}
		code := newCode()
		for h.rooms[code] != nil {
			code = newCode()
		}
		h.rooms[code] = NewRoom(body.Film, h.now)
		h.rooms[code].echoes = h.echoes
		answer(w, 201, map[string]string{"code": code})
	})
	mux.HandleFunc("GET /rooms/{code}", func(w http.ResponseWriter, r *http.Request) {
		room := h.find(r.PathValue("code"))
		if room == nil {
			answer(w, 404, map[string]string{"error": "This room has closed"})
			return
		}
		room.mu.Lock()
		film, people := room.state.Film, len(room.members)
		room.mu.Unlock()
		answer(w, 200, map[string]any{"film": film, "people": people})
	})
	mux.HandleFunc("GET /rooms/{code}/live", h.live)
	h.admin(mux)
	mux.HandleFunc("GET /echoes/{film}", func(w http.ResponseWriter, r *http.Request) {
		if !filmID.MatchString(r.PathValue("film")) {
			answer(w, 400, map[string]string{"error": "No such film"})
			return
		}
		answer(w, 200, h.echoes.For(r.PathValue("film")))
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Only our own website may use rooms from a browser.
		if origin := r.Header.Get("Origin"); origin != "" {
			if !h.allowed(origin) {
				answer(w, 403, map[string]string{"error": "This website may not use these rooms"})
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func (h *Hub) live(w http.ResponseWriter, r *http.Request) {
	room := h.find(r.PathValue("code"))
	if room == nil {
		answer(w, 404, map[string]string{"error": "This room has closed"})
		return
	}
	// The origin was checked before this point, against the exact list.
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(4096)
	// The name in the address is only what the browser says. A pass is what the website says.
	join, name := room.Join, r.URL.Query().Get("name")
	if vouched, good := h.vouched(r.URL.Query().Get("pass"), r.PathValue("code")); good {
		join, name = room.JoinSignedIn, vouched
	}
	me, ok := join(name)
	if !ok {
		if room.wasClosed() {
			c.Close(4004, "This room has closed")
			return
		}
		c.Close(4001, "This room is full")
		return
	}
	defer room.Leave(me.ID)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	go func() {
		defer cancel()
		for m := range me.out {
			write, done := context.WithTimeout(ctx, 5*time.Second)
			err := wsjson.Write(write, c, m)
			done()
			if err != nil {
				return
			}
		}
	}()
	// Up to 30 messages at once, then ten a second.
	tokens, last := 30.0, time.Now()
	for {
		// Clients ping every few seconds, but a browser lets a tab that is out of sight do so only once a minute.
		// A longer silence means the connection is gone.
		read, done := context.WithTimeout(ctx, maxSilence)
		var q Request
		err := wsjson.Read(read, c, &q)
		done()
		if err != nil {
			return
		}
		now := time.Now()
		tokens = min(30, tokens+now.Sub(last).Seconds()*10)
		last = now
		if tokens < 1 {
			c.Close(4008, "Too many messages")
			return
		}
		tokens--
		room.Handle(me.ID, q)
	}
}

func main() {
	addr := flag.String("addr", "127.0.0.1:4810", "address to listen on")
	origins := flag.String("origins", "http://localhost:4800", "websites that may connect, separated by commas")
	keep := flag.String("echoes", "", "file that remembers reactions between runs (none: they last until the server stops)")
	flag.Parse()
	hub := NewHub(parseOrigins(*origins))
	hub.echoes = NewEchoes(*keep)
	hub.adminToken = adminToken(os.Getenv("ADMIN_KEY"))
	hub.passKey = passKey(os.Getenv("ROOMS_KEY"))
	defer hub.echoes.Save()
	server := &http.Server{Addr: *addr, Handler: hub.Handler(), ReadHeaderTimeout: 5 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() { <-ctx.Done(); hub.echoes.Save(); server.Close() }()
	log.Printf("Rooms are open on %s", *addr)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
