package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

type clock struct{ t time.Time }

func (c *clock) now() time.Time      { return c.t }
func (c *clock) add(d time.Duration) { c.t = c.t.Add(d) }

func last(m *member, kind string) (found *Message) {
	for {
		select {
		case x := <-m.out:
			if x.Type == kind {
				found = &x
			}
		default:
			return
		}
	}
}

func setup(t *testing.T) (*clock, *Room, *member, *member) {
	t.Helper()
	c := &clock{time.UnixMilli(1_000_000)}
	r := NewRoom("Q1", c.now)
	ann, _ := r.Join("Ann")
	ben, _ := r.Join("Ben")
	return c, r, ann, ben
}

func TestTheFilmMovesOnWithTheClock(t *testing.T) {
	c, r, ann, ben := setup(t)
	r.Handle(ann.ID, Request{Type: "play", Position: 60})
	c.add(10 * time.Second)
	if got := r.position(); got != 70 {
		t.Fatalf("position %v, want 70", got)
	}
	late, _ := r.Join("Cat")
	w := last(late, "welcome")
	if w == nil || !w.State.Playing || w.State.Position != 60 || w.Now-w.State.At != 10_000 {
		t.Fatalf("someone arriving late cannot work out the moment: %+v", w)
	}
	r.Handle(ben.ID, Request{Type: "pause", Position: 71})
	c.add(time.Minute)
	if s := last(ann, "state"); r.position() != 71 || s.State.By != "Ben" {
		t.Fatalf("paused at %v by %q", r.position(), s.State.By)
	}
}

func TestTheRoomWaitsForSomeoneWhoIsLoading(t *testing.T) {
	c, r, ann, ben := setup(t)
	r.Handle(ann.ID, Request{Type: "play", Position: 0})
	c.add(5 * time.Second)
	r.Handle(ben.ID, Request{Type: "stalled"})
	c.add(3 * time.Second)
	if !r.state.Holding || r.position() != 5 {
		t.Fatalf("the room did not wait: %+v", r.state)
	}
	r.Handle(ben.ID, Request{Type: "ready"})
	c.add(time.Second)
	if r.state.Holding || r.position() != 6 {
		t.Fatalf("the film did not carry on: %+v at %v", r.state, r.position())
	}
	// Someone who never comes back must not hold the room for ever.
	r.Handle(ben.ID, Request{Type: "stalled"})
	c.add(maxWait + time.Second)
	r.Handle(ann.ID, Request{Type: "ping"})
	if r.state.Holding || !r.state.Playing {
		t.Fatal("the room is still waiting")
	}
}

func TestPausingWhileTheRoomWaitsStaysPaused(t *testing.T) {
	_, r, ann, ben := setup(t)
	r.Handle(ann.ID, Request{Type: "play"})
	r.Handle(ben.ID, Request{Type: "stalled"})
	r.Handle(ann.ID, Request{Type: "pause", Position: 0})
	r.Handle(ben.ID, Request{Type: "ready"})
	if r.state.Playing {
		t.Fatal("the film started although somebody had paused it")
	}
	r.Handle(ann.ID, Request{Type: "play"})
	r.Handle(ben.ID, Request{Type: "stalled"})
	r.Leave(ben.ID)
	if !r.state.Playing {
		t.Fatal("the room kept waiting for someone who had left")
	}
}

func TestPlayingOrSeekingStillWaitsForSomeoneWhoIsLoading(t *testing.T) {
	c, r, ann, ben := setup(t)
	r.Handle(ann.ID, Request{Type: "play", Position: 10})
	r.Handle(ben.ID, Request{Type: "stalled"})
	// Ann skips ahead while the room waits for Ben. The room moves, and goes on waiting.
	r.Handle(ann.ID, Request{Type: "seek", Position: 90})
	c.add(2 * time.Second)
	if s := last(ann, "state"); r.state.Playing || !r.state.Holding || r.position() != 90 || s == nil || !s.State.Holding {
		t.Fatalf("a seek ended the wait for Ben: %+v", r.state)
	}
	// She pauses and presses play again before his film has loaded: still waiting, not playing without him.
	r.Handle(ann.ID, Request{Type: "pause", Position: 90})
	r.Handle(ann.ID, Request{Type: "play", Position: 90})
	if r.state.Playing || !r.state.Holding || r.state.By != "Ann" {
		t.Fatalf("play did not wait for Ben: %+v", r.state)
	}
	r.Handle(ben.ID, Request{Type: "ready"})
	c.add(time.Second)
	if !r.state.Playing || r.state.Holding || r.position() != 91 {
		t.Fatalf("the film did not start once Ben had loaded: %+v at %v", r.state, r.position())
	}
	// A seek while the film is paused stays paused, and nobody is waited for after twenty seconds.
	r.Handle(ann.ID, Request{Type: "pause", Position: 95})
	r.Handle(ben.ID, Request{Type: "stalled"})
	r.Handle(ann.ID, Request{Type: "seek", Position: 30})
	if r.state.Playing || r.state.Holding || r.position() != 30 {
		t.Fatalf("a seek while paused changed more than the place: %+v", r.state)
	}
	c.add(maxWait + time.Second)
	r.Handle(ann.ID, Request{Type: "play", Position: 30})
	if !r.state.Playing || r.state.Holding {
		t.Fatalf("the room waited for someone who has been loading too long: %+v", r.state)
	}
}

func TestNamesAndMessagesAreCleaned(t *testing.T) {
	_, r, ann, _ := setup(t)
	odd, _ := r.Join("  \u202eevil\n name " + strings.Repeat("x", 100))
	if len([]rune(odd.Name)) > 24 || strings.ContainsAny(odd.Name, "\n\u202e") {
		t.Fatalf("name %q", odd.Name)
	}
	r.Handle(ann.ID, Request{Type: "chat", Text: " \n\t "})
	r.Handle(ann.ID, Request{Type: "chat", Text: strings.Repeat("é", 900)})
	if len(r.chat) != 1 || len([]rune(r.chat[0].Text)) != 300 {
		t.Fatalf("chat %d", len(r.chat))
	}
	r.Handle(ann.ID, Request{Type: "seek", Position: -50})
	if r.state.Position != 0 {
		t.Fatalf("position %v", r.state.Position)
	}
}

func TestPeopleWithoutANameCanBeToldApart(t *testing.T) {
	r := NewRoom("Q1", time.Now)
	first, _ := r.Join("")
	second, _ := r.Join("  ")
	third, _ := r.Join("Guest 3")
	fourth, _ := r.Join("")
	if got := []string{first.Name, second.Name, third.Name, fourth.Name}; !slices.Equal(got, []string{"Guest", "Guest 2", "Guest 3", "Guest 4"}) {
		t.Fatal(got)
	}
	r.Leave(first.ID)
	if again, _ := r.Join(""); again.Name != "Guest" {
		t.Fatal(again.Name)
	}
}

func TestRoomsFillUpAndOneSlowPersonDoesNotBlockTheRest(t *testing.T) {
	_, r, ann, _ := setup(t)
	for i := 0; i < maxPeople-2; i++ {
		if _, ok := r.Join("x"); !ok {
			t.Fatal("full too early")
		}
	}
	if _, ok := r.Join("one too many"); ok {
		t.Fatal("no limit")
	}
	done := make(chan bool)
	go func() { // nobody reads any of the messages
		for i := 0; i < 200; i++ {
			r.Handle(ann.ID, Request{Type: "chat", Text: "hello"})
		}
		done <- true
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("blocked")
	}
}

func TestOverTheNetwork(t *testing.T) {
	hub := NewHub([]string{"http://site.test"})
	s := httptest.NewServer(hub.Handler())
	defer s.Close()
	post := func(origin, body string) (*http.Response, map[string]string) {
		q, _ := http.NewRequest("POST", s.URL+"/rooms", strings.NewReader(body))
		q.Header.Set("Origin", origin)
		res, err := http.DefaultClient.Do(q)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var out map[string]string
		json.NewDecoder(res.Body).Decode(&out)
		return res, out
	}
	if res, _ := post("http://evil.test", `{"film":"Q1"}`); res.StatusCode != 403 {
		t.Fatalf("another website got %d", res.StatusCode)
	}
	if res, _ := post("http://site.test", `{"film":"../x"}`); res.StatusCode != 400 {
		t.Fatalf("a bad film got %d", res.StatusCode)
	}
	_, made := post("http://site.test", `{"film":"Q1"}`)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	url := "ws" + strings.TrimPrefix(s.URL, "http") + "/rooms/" + strings.ToLower(made["code"]) + "/live?name="
	if _, res, err := websocket.Dial(ctx, url+"x", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"http://evil.test"}}}); err == nil || res.StatusCode != 403 {
		t.Fatal("another website joined the room")
	}
	join := func(name string) *websocket.Conn {
		c, _, err := websocket.Dial(ctx, url+name, nil)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	wait := func(c *websocket.Conn, kind string) Message {
		for {
			var m Message
			if err := wsjson.Read(ctx, c, &m); err != nil {
				t.Errorf("waiting for %s: %v", kind, err)
				return m
			}
			if m.Type == kind {
				return m
			}
		}
	}
	ann, ben := join("Ann"), join("Ben")
	defer ann.CloseNow()
	wait(ann, "welcome")
	wait(ben, "welcome")
	wsjson.Write(ctx, ann, Request{Type: "play", Position: 12})
	var both sync.WaitGroup
	for _, c := range []*websocket.Conn{ann, ben} {
		both.Add(1)
		go func() {
			defer both.Done()
			if m := wait(c, "state"); m.State == nil || !m.State.Playing || m.State.Position != 12 {
				t.Errorf("state %+v", m.State)
			}
		}()
	}
	both.Wait()
	ben.CloseNow()
	for m := wait(ann, "people"); len(m.People) != 1; m = wait(ann, "people") {
		if ctx.Err() != nil {
			t.Fatal("Ben never left")
		}
	}
}

func TestReactionsReachTheRoomAndAreRemembered(t *testing.T) {
	now := time.Unix(1000, 0)
	echoes := NewEchoes(filepath.Join(t.TempDir(), "echoes.json"))
	room := NewRoom("Q1", func() time.Time { return now })
	room.echoes = echoes
	a, _ := room.Join("Ada")
	b, _ := room.Join("Ben")
	room.Handle(a.ID, Request{Type: "play", Position: 40})
	now = now.Add(2 * time.Second)
	room.Handle(a.ID, Request{Type: "react", Text: "laugh"})
	room.Handle(a.ID, Request{Type: "react", Text: "laugh"})            // too soon after the first
	room.Handle(a.ID, Request{Type: "react", Text: "<script>alert(1)"}) // not a reaction we know
	var got *Message
	for len(b.out) > 0 {
		if m := <-b.out; m.Type == "react" {
			if got != nil {
				t.Fatal("the second reaction should have been dropped")
			}
			got = &m
		}
	}
	if got == nil || got.Echo.Kind != "laugh" || got.Echo.T != 42 || got.Name != "Ada" {
		t.Fatalf("Ben should see Ada laugh at 42 s, got %+v", got)
	}
	echoes.Save()
	again := NewEchoes(echoes.file).For("Q1")
	if len(again) != 1 || again[0].T != 42 || again[0].Kind != "laugh" {
		t.Fatalf("the reaction should survive a restart, got %+v", again)
	}
}

func TestADamagedFileOfReactionsIsReadWithCare(t *testing.T) {
	file := filepath.Join(t.TempDir(), "echoes.json")
	for _, text := range []string{"null", "", "[]", `{"Q1":null}`, `{"Q1":[{"t":5,"k":"<b>"},{"t":-4,"k":"wow"}],"x":[{"t":1,"k":"wow"}]}`} {
		os.WriteFile(file, []byte(text), 0o600)
		e := NewEchoes(file)
		if n := len(e.For("Q1")) + len(e.For("x")); n != 0 {
			t.Fatalf("%q: kept %d reactions nobody could have sent", text, n)
		}
		e.Add("Q1", 3, "wow") // writing to what "null" left behind used to stop the whole server
		if len(e.For("Q1")) != 1 {
			t.Fatalf("%q: a new reaction was not kept", text)
		}
	}
}

func TestEchoesKeepOnlyTheNewest(t *testing.T) {
	e := NewEchoes("")
	for i := 0; i < maxEchoes+50; i++ {
		e.Add("Q1", float64(i), "wow")
	}
	e.Add("Q1", -1, "wow")
	if list := e.For("Q1"); len(list) != maxEchoes || list[0].T != 50 {
		t.Fatalf("want the newest %d starting at 50, got %d starting at %v", maxEchoes, len(list), list[0].T)
	}
}

func TestTheListOfWebsitesForgivesSpacesAndSlashes(t *testing.T) {
	hub := NewHub(parseOrigins(" http://localhost:4800/ , http://127.0.0.1:4800,, "))
	if len(hub.origins) != 2 {
		t.Fatalf("want two websites, got %q", hub.origins)
	}
	for origin, want := range map[string]bool{"http://localhost:4800": true, "http://127.0.0.1:4800": true, "http://evil.test": false, "": false} {
		if hub.allowed(origin) != want {
			t.Errorf("allowed(%q) = %v, want %v", origin, !want, want)
		}
	}
}

func TestAnEmptyRoomMakesWayWhenEveryRoomIsInUse(t *testing.T) {
	c := &clock{time.UnixMilli(1_000_000)}
	hub := NewHub(nil)
	hub.now = c.now
	ask := func() (int, string) {
		w := httptest.NewRecorder()
		hub.Handler().ServeHTTP(w, httptest.NewRequest("POST", "/rooms", strings.NewReader(`{"film":"Q1"}`)))
		var v map[string]string
		json.Unmarshal(w.Body.Bytes(), &v)
		return w.Code, v["code"]
	}
	_, first := ask()
	hub.find(first).Join("Ann")
	c.add(time.Second)
	_, second := ask()
	c.add(time.Second)
	for i := 2; i < maxRooms; i++ {
		ask()
	}
	if status, _ := ask(); status != 503 {
		t.Fatalf("a room opened a moment ago was taken from the people about to join it (status %d)", status)
	}
	c.add(spareFor)
	if status, _ := ask(); status != 201 {
		t.Fatalf("rooms nobody ever joined kept a new audience out (status %d)", status)
	}
	if hub.find(first) == nil || hub.find(second) != nil || len(hub.rooms) != maxRooms {
		t.Fatal("the room that made way has to be the one that stood empty the longest, never one with people in it")
	}
}

func TestARoomClosesHalfAnHourAfterTheLastPersonLeaves(t *testing.T) {
	c := &clock{time.UnixMilli(1_000_000)}
	hub := NewHub(nil)
	hub.now = c.now
	ask := func(method, path, body string) (int, map[string]any) {
		w := httptest.NewRecorder()
		hub.Handler().ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		var v map[string]any
		json.Unmarshal(w.Body.Bytes(), &v)
		return w.Code, v
	}
	_, made := ask("POST", "/rooms", `{"film":"Q1"}`)
	code, _ := made["code"].(string)
	room := hub.find(code)
	if room == nil {
		t.Fatalf("no room was opened: %v", made)
	}
	ann, _ := room.Join("Ann")
	c.add(2 * keepFor)
	hub.sweep()
	if hub.find(code) == nil {
		t.Fatal("a room closed while somebody was in it")
	}
	room.Leave(ann.ID)
	c.add(keepFor - time.Minute)
	hub.sweep()
	if status, _ := ask("GET", "/rooms/"+code, ""); status != 200 {
		t.Fatalf("the room closed early: %d", status)
	}
	c.add(2 * time.Minute)
	// Opening a room is when old ones are cleared away.
	if status, _ := ask("POST", "/rooms", `{"film":"Q2"}`); status != 201 {
		t.Fatalf("a new room could not be opened: %d", status)
	}
	if status, _ := ask("GET", "/rooms/"+code, ""); status != 404 {
		t.Fatalf("an empty room was kept: %d", status)
	}
}
