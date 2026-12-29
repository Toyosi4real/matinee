package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
	"sort"
	"strings"
)

// The website's control room may list the rooms and close one. It proves who it is with a token
// that both sides make from the owner's ADMIN_KEY, so the key itself never travels between them.
// Without a key of at least sixteen characters this part of the server does not exist.
const minAdminKey = 16

func adminToken(key string) string {
	key = strings.TrimSpace(key)
	if len(key) < minAdminKey {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte("matinee rooms admin"))
	return hex.EncodeToString(mac.Sum(nil))
}

// RoomInfo is what the control room is told about one room.
type RoomInfo struct {
	Code     string   `json:"code"`
	Film     string   `json:"film"`
	People   []string `json:"people"`
	Playing  bool     `json:"playing"`
	Holding  bool     `json:"holding"`
	Position float64  `json:"position"`
	Opened   int64    `json:"opened"` // server time in milliseconds
	Empty    int64    `json:"empty"`  // seconds since the last person left; 0 while somebody is there
}

func (r *Room) info(code string) RoomInfo {
	r.mu.Lock()
	defer r.mu.Unlock()
	names := make([]string, 0, len(r.members))
	for _, p := range r.people() {
		names = append(names, p.Name)
	}
	info := RoomInfo{Code: code, Film: r.state.Film, People: names, Playing: r.state.Playing, Holding: r.state.Holding, Position: r.position(), Opened: r.opened.UnixMilli()}
	if len(r.members) == 0 {
		info.Empty = int64(r.now().Sub(r.empty).Seconds())
	}
	return info
}

// Close ends a room for everybody in it. Their connections end, and nobody can join again.
func (r *Room) Close() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.closed = true
	n := len(r.members)
	for id, m := range r.members {
		delete(r.members, id)
		close(m.out)
	}
	return n
}

func (h *Hub) list() []RoomInfo {
	h.sweep()
	h.mu.Lock()
	rooms := make(map[string]*Room, len(h.rooms))
	for code, r := range h.rooms {
		rooms[code] = r
	}
	h.mu.Unlock()
	list := make([]RoomInfo, 0, len(rooms))
	for code, r := range rooms {
		list = append(list, r.info(code))
	}
	// The fullest rooms first, then the newest.
	sort.Slice(list, func(i, j int) bool {
		if len(list[i].People) != len(list[j].People) {
			return len(list[i].People) > len(list[j].People)
		}
		if list[i].Opened != list[j].Opened {
			return list[i].Opened > list[j].Opened
		}
		return list[i].Code < list[j].Code
	})
	return list
}

func (h *Hub) close(code string) (people int, found bool) {
	code = strings.ToUpper(code)
	h.mu.Lock()
	r := h.rooms[code]
	delete(h.rooms, code)
	h.mu.Unlock()
	if r == nil {
		return 0, false
	}
	return r.Close(), true
}

// admin answers the control room, and nobody else: not a browser, and not a caller without the token.
func (h *Hub) admin(mux *http.ServeMux) {
	guard := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			if h.adminToken == "" {
				answer(w, 404, map[string]string{"error": "Not found"})
				return
			}
			// The website's server calls this, never a page. A request that names an origin comes from a browser.
			if r.Header.Get("Origin") != "" {
				answer(w, 403, map[string]string{"error": "This is not for browsers"})
				return
			}
			given, isBearer := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
			if !isBearer || subtle.ConstantTimeCompare([]byte(given), []byte(h.adminToken)) != 1 {
				answer(w, 401, map[string]string{"error": "The token is missing or wrong"})
				return
			}
			next(w, r)
		}
	}
	mux.HandleFunc("GET /admin/rooms", guard(func(w http.ResponseWriter, _ *http.Request) {
		answer(w, 200, map[string]any{"rooms": h.list(), "most": maxRooms})
	}))
	mux.HandleFunc("DELETE /admin/rooms/{code}", guard(func(w http.ResponseWriter, r *http.Request) {
		people, found := h.close(r.PathValue("code"))
		if !found {
			answer(w, 404, map[string]string{"error": "This room has closed already"})
			return
		}
		answer(w, 200, map[string]any{"closed": true, "people": people})
	}))
}
