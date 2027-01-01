package main

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

// Made up for these tests. The website's tests use the same key and make the same pass: Ann, room ABC234, good until 1120000.
const testPassKey = "a-rooms-key-for-these-tests-only-0123456789"
const testPass = "eyJyb29tIjoiQUJDMjM0IiwibmFtZSI6IkFubiIsInVudGlsIjoxMTIwMDAwfQ.hwD7y306WVUQbgoNT0ojuXTCxNE3Yk_pV3r0w7F1aPw"

func TestAPassIsGoodForOneNameInOneRoomForAShortTime(t *testing.T) {
	now := int64(1_000_000)
	hub := NewHub(nil)
	hub.now = func() time.Time { return time.UnixMilli(now) }
	if _, ok := hub.vouched(testPass, "ABC234"); ok {
		t.Fatal("a server without a key took a pass")
	}
	hub.passKey = passKey(" " + testPassKey + "\n")
	if name, ok := hub.vouched(testPass, "abc234"); !ok || name != "Ann" {
		t.Fatalf("the website's pass was not understood: %q %v", name, ok)
	}
	body, sign, _ := strings.Cut(testPass, ".")
	for what, bad := range map[string]string{"nothing": "", "no signature": body, "an empty signature": body + ".", "another signature": body + "." + strings.Repeat("A", len(sign)), "another name": "x" + body[1:] + "." + sign, "something long": strings.Repeat("a", 2000) + "." + sign} {
		if _, ok := hub.vouched(bad, "ABC234"); ok {
			t.Fatalf("%s was taken for a pass", what)
		}
	}
	if _, ok := hub.vouched(testPass, "ABC235"); ok {
		t.Fatal("the pass opened another room")
	}
	now = 1_120_000
	if _, ok := hub.vouched(testPass, "ABC234"); ok {
		t.Fatal("the pass did not run out")
	}
	if passKey("too short") != "" {
		t.Fatal("a short key was accepted")
	}
}

func TestAGuestCannotGoByTheNameOfSomebodySignedIn(t *testing.T) {
	c := &clock{time.UnixMilli(1_000_000)}
	r := NewRoom("Q1", c.now)
	early, _ := r.Join("ann")
	ann, _ := r.JoinSignedIn("Ann")
	late, _ := r.Join(" ANN ")
	if early.Name != "ann (guest)" || late.Name != "ANN (guest)" || ann.Name != "Ann" || early.SignedIn || late.SignedIn || !ann.SignedIn {
		t.Fatalf("%+v %+v %+v", early.Person, late.Person, ann.Person)
	}
	r.Handle(late.ID, Request{Type: "chat", Text: "I am Ann"})
	r.Handle(ann.ID, Request{Type: "chat", Text: "No, I am"})
	if r.chat[0].SignedIn || r.chat[0].Name == "Ann" || !r.chat[1].SignedIn {
		t.Fatalf("the chat does not tell them apart: %+v", r.chat)
	}
}

func TestABrowserThatOnlyClaimsANameIsAGuest(t *testing.T) {
	hub := NewHub([]string{"http://site.test"})
	hub.passKey = testPassKey
	hub.now = func() time.Time { return time.UnixMilli(1_000_000) }
	hub.rooms["ABC234"] = NewRoom("Q7", hub.now)
	s := httptest.NewServer(hub.Handler())
	defer s.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	join := func(query string) Person {
		t.Helper()
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/rooms/ABC234/live?"+query, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.CloseNow() })
		var m Message
		if err := wsjson.Read(ctx, c, &m); err != nil {
			t.Fatal(err)
		}
		for _, p := range m.People {
			if p.ID == m.You {
				return p
			}
		}
		t.Fatal("not in the room")
		return Person{}
	}
	if p := join("name=Somebody&pass=" + testPass); p.Name != "Ann" || !p.SignedIn {
		t.Fatalf("the pass decides the name: %+v", p)
	}
	for _, query := range []string{"name=Ann", "name=Ann&signedIn=true", "name=Ann&pass=x" + testPass} {
		if p := join(query); p.SignedIn || p.Name != "Ann (guest)" {
			t.Fatalf("%s: %+v", query, p)
		}
	}
}
