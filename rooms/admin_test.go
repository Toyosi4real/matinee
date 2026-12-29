package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

// Made up for these tests. The website's tests use the same key and expect the same token.
const testKey = "a-test-key-that-is-long-enough"
const testToken = "b6cf6e5f980842239fd4d67822808d9a9147a1d1a43cf08d80a02e46721377fa"

func ask(h http.Handler, method, path, token string, headers ...string) (int, map[string]any) {
	r := httptest.NewRequest(method, path, strings.NewReader(`{"film":"Q7"}`))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	var body map[string]any
	json.Unmarshal(w.Body.Bytes(), &body)
	return w.Code, body
}

func TestTheAdminTokenIsMadeFromTheKeyAndNeedsALongOne(t *testing.T) {
	if got := adminToken(testKey); got != testToken {
		t.Fatalf("token %q: the website would make a different one", got)
	}
	if adminToken("  "+testKey+"\n") != testToken {
		t.Fatal("spaces around the key changed the token")
	}
	for _, short := range []string{"", "   ", "fifteen-chars-x", strings.Repeat(" ", 20)} {
		if adminToken(short) != "" {
			t.Fatalf("a key of %d characters was accepted", len(strings.TrimSpace(short)))
		}
	}
	if adminToken(testKey+"x") == testToken {
		t.Fatal("another key made the same token")
	}
}

func TestWithoutAKeyThereIsNoAdminPart(t *testing.T) {
	hub := NewHub([]string{"http://site.test"})
	for _, try := range [][2]string{{"GET", "/admin/rooms"}, {"DELETE", "/admin/rooms/ABCDEF"}} {
		// Not even the right token for some key opens it, and neither does an empty one.
		for _, token := range []string{"", testToken, "Bearer "} {
			if code, _ := ask(hub.Handler(), try[0], try[1], token); code != 404 {
				t.Fatalf("%s %s with token %q: %d, want 404", try[0], try[1], token, code)
			}
		}
	}
}

func TestOnlyTheControlRoomMayListAndCloseRooms(t *testing.T) {
	hub := NewHub([]string{"http://site.test"})
	hub.adminToken = adminToken(testKey)
	h := hub.Handler()
	_, made := ask(h, "POST", "/rooms", "")
	code := made["code"].(string)
	for _, path := range [][2]string{{"GET", "/admin/rooms"}, {"DELETE", "/admin/rooms/" + code}} {
		if got, _ := ask(h, path[0], path[1], ""); got != 401 {
			t.Fatalf("%s without a token: %d", path[0], got)
		}
		for _, wrong := range []string{"x", testToken[:63], testToken + "0", strings.ToUpper(testToken), testKey} {
			if got, _ := ask(h, path[0], path[1], wrong); got != 401 {
				t.Fatalf("%s with the wrong token %q: %d", path[0], wrong, got)
			}
		}
		// The token in another form is not the token.
		if got, _ := ask(h, path[0], path[1], "", "Authorization", "Basic "+testToken); got != 401 {
			t.Fatalf("%s with a Basic header: %d", path[0], got)
		}
		// A page in a browser is refused even with the token, from our own website too.
		for _, origin := range []string{"http://site.test", "http://evil.test"} {
			if got, _ := ask(h, path[0], path[1], testToken, "Origin", origin); got != 403 {
				t.Fatalf("%s from the browser origin %s: %d", path[0], origin, got)
			}
		}
	}
	if hub.find(code) == nil {
		t.Fatal("a refused request closed the room")
	}
	// A browser asking first whether it may send the token is not told that it may.
	r := httptest.NewRequest("OPTIONS", "/admin/rooms", nil)
	r.Header.Set("Origin", "http://site.test")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if strings.Contains(strings.ToLower(w.Header().Get("Access-Control-Allow-Headers")), "authorization") {
		t.Fatal("browsers are allowed to send the token")
	}
}

func TestTheListSaysWhoIsWatchingWhat(t *testing.T) {
	c := &clock{time.UnixMilli(5_000_000)}
	hub := NewHub(nil)
	hub.now = c.now
	hub.adminToken = adminToken(testKey)
	h := hub.Handler()
	if code, body := ask(h, "GET", "/admin/rooms", testToken); code != 200 || len(body["rooms"].([]any)) != 0 || body["most"].(float64) != maxRooms {
		t.Fatalf("an empty server: %d %v", code, body)
	}
	_, a := ask(h, "POST", "/rooms", "")
	c.add(time.Minute)
	_, b := ask(h, "POST", "/rooms", "")
	quiet, busy := hub.find(a["code"].(string)), hub.find(b["code"].(string))
	ann, _ := busy.Join("Ann")
	busy.Join("Ben")
	busy.Handle(ann.ID, Request{Type: "play", Position: 100})
	c.add(20 * time.Second)

	list := hub.list()
	if len(list) != 2 || list[0].Code != b["code"] || list[1].Code != a["code"] {
		t.Fatalf("the fullest room does not come first: %+v", list)
	}
	if got := list[0]; got.Film != "Q7" || strings.Join(got.People, ",") != "Ann,Ben" || !got.Playing || got.Position != 120 || got.Empty != 0 || got.Opened != 5_060_000 {
		t.Fatalf("the busy room: %+v", got)
	}
	if got := list[1]; len(got.People) != 0 || got.Playing || got.Empty != 80 || got.Opened != 5_000_000 {
		t.Fatalf("the empty room: %+v", got)
	}
	// What travels is plain JSON with an empty list, not null, for a room nobody is in.
	_, body := ask(h, "GET", "/admin/rooms", testToken)
	if people, ok := body["rooms"].([]any)[1].(map[string]any)["people"].([]any); !ok || len(people) != 0 {
		t.Fatalf("people of an empty room: %v", body["rooms"])
	}
	// Rooms that have stood empty for too long are gone from the list as well.
	c.add(keepFor + time.Second)
	if list := hub.list(); len(list) != 1 || list[0].Code != b["code"] {
		t.Fatalf("after half an hour: %+v", list)
	}
	_ = quiet
}

func TestClosingARoomEndsItForEverybodyInIt(t *testing.T) {
	hub := NewHub([]string{"http://site.test"})
	hub.adminToken = adminToken(testKey)
	s := httptest.NewServer(hub.Handler())
	defer s.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_, made := ask(hub.Handler(), "POST", "/rooms", "")
	code := made["code"].(string)
	_, other := ask(hub.Handler(), "POST", "/rooms", "")
	url := "ws" + strings.TrimPrefix(s.URL, "http") + "/rooms/" + code + "/live?name="
	var conns []*websocket.Conn
	for _, name := range []string{"Ann", "Ben"} {
		c, _, err := websocket.Dial(ctx, url+name, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer c.CloseNow()
		var m Message
		if err := wsjson.Read(ctx, c, &m); err != nil || m.Type != "welcome" {
			t.Fatalf("%s was not welcomed: %v %+v", name, err, m)
		}
		conns = append(conns, c)
	}
	room := hub.find(code)

	// The code is accepted in small letters too, as everywhere else.
	status, body := ask(hub.Handler(), "DELETE", "/admin/rooms/"+strings.ToLower(code), testToken)
	if status != 200 || body["people"].(float64) != 2 {
		t.Fatalf("closing: %d %v", status, body)
	}
	if hub.find(code) != nil || hub.find(other["code"].(string)) == nil {
		t.Fatal("the wrong rooms are left")
	}
	// Everybody's connection ends by itself.
	for i, c := range conns {
		for {
			var m Message
			if err := wsjson.Read(ctx, c, &m); err != nil {
				if ctx.Err() != nil {
					t.Fatalf("connection %d was still open after the room closed", i)
				}
				break
			}
		}
	}
	// The room is gone for the website, cannot be joined by somebody who was already on the way in, and cannot be closed twice.
	if status, _ := ask(hub.Handler(), "GET", "/rooms/"+code, ""); status != 404 {
		t.Fatalf("the closed room still answers: %d", status)
	}
	if _, ok := room.Join("Late"); ok || !room.wasClosed() {
		t.Fatal("somebody joined a closed room")
	}
	if _, res, err := websocket.Dial(ctx, url+"Cat", nil); err == nil || res.StatusCode != 404 {
		t.Fatalf("a new connection to the closed room: %v", err)
	}
	if status, _ := ask(hub.Handler(), "DELETE", "/admin/rooms/"+code, testToken); status != 404 {
		t.Fatalf("closing twice: %d", status)
	}
	if list := hub.list(); len(list) != 1 {
		t.Fatalf("the list after closing: %+v", list)
	}
}
