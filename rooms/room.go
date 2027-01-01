package main

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	maxPeople = 12
	maxChat   = 100
	// A stalled viewer holds the room, but not for ever.
	maxWait = 20 * time.Second
)

// State is the one truth about where the film is. Everyone works out the current moment from it.
type State struct {
	Film     string  `json:"film"`
	Playing  bool    `json:"playing"`
	Position float64 `json:"position"` // seconds into the film at the moment At
	At       int64   `json:"at"`       // server time in milliseconds
	By       string  `json:"by"`
	Holding  bool    `json:"holding"` // paused by the room because somebody's video is loading
}

type Person struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Ready bool   `json:"ready"`
	// The website vouched for the name. Anybody else is a guest, whatever they call themself.
	SignedIn bool `json:"signedIn"`
}

type Chat struct {
	Name     string  `json:"name"`
	SignedIn bool    `json:"signedIn"`
	Text     string  `json:"text"`
	Film     float64 `json:"film"` // where the film was when it was said
	At       int64   `json:"at"`
}

type Message struct {
	Type   string   `json:"type"`
	State  *State   `json:"state,omitempty"`
	People []Person `json:"people,omitempty"`
	Chat   []Chat   `json:"chat,omitempty"`
	You    int      `json:"you,omitempty"`
	Sent   float64  `json:"sent,omitempty"` // the client's own clock, returned untouched
	Now    int64    `json:"now,omitempty"`
	Text   string   `json:"text,omitempty"`
	Echo   *Echo    `json:"echo,omitempty"`
	Name   string   `json:"name,omitempty"`
}

type member struct {
	Person
	out     chan Message
	stalled time.Time
	reacted time.Time
}

type Room struct {
	mu      sync.Mutex
	now     func() time.Time
	state   State
	members map[int]*member
	chat    []Chat
	next    int
	empty   time.Time
	opened  time.Time
	closed  bool // the owner closed it: nobody may join again
	echoes  *Echoes
}

func NewRoom(film string, now func() time.Time) *Room {
	return &Room{now: now, state: State{Film: film, At: now().UnixMilli()}, members: map[int]*member{}, empty: now(), opened: now()}
}

// clean keeps names and messages short, single-line and visible.
func clean(s string, most int) string {
	s = strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.Is(unicode.C, r) }), " ")
	if r := []rune(s); len(r) > most {
		s = strings.TrimSpace(string(r[:most]))
	}
	return s
}

func (r *Room) position() float64 {
	if !r.state.Playing {
		return r.state.Position
	}
	return r.state.Position + float64(r.now().UnixMilli()-r.state.At)/1000
}

func (r *Room) send(m Message) {
	for id, p := range r.members {
		select {
		case p.out <- m:
		default: // This connection has stopped reading. Dropping it keeps the others in time.
			delete(r.members, id)
			close(p.out)
		}
	}
}

func (r *Room) people() []Person {
	list := make([]Person, 0, len(r.members))
	for _, p := range r.members {
		list = append(list, p.Person)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	return list
}

func (r *Room) set(playing bool, position float64, by string) {
	if math.IsNaN(position) || math.IsInf(position, 0) {
		position = r.position()
	}
	r.state.Playing, r.state.Position, r.state.At, r.state.By = playing, math.Max(0, math.Min(position, 24*3600)), r.now().UnixMilli(), by
}

func (r *Room) announce() {
	s := r.state
	r.send(Message{Type: "state", State: &s, Now: r.now().UnixMilli()})
}

// guest is the first of "Guest", "Guest 2", "Guest 3" that nobody here is called, so people who gave no name can be told apart.
func (r *Room) guest() string {
	taken := map[string]bool{}
	for _, m := range r.members {
		taken[m.Name] = true
	}
	name := "Guest"
	for n := 2; taken[name]; n++ {
		name = fmt.Sprintf("Guest %d", n)
	}
	return name
}

// Join lets a guest in, under whatever name they give.
func (r *Room) Join(name string) (*member, bool) { return r.join(name, false) }

// JoinSignedIn lets in somebody whose name the website vouched for.
func (r *Room) JoinSignedIn(name string) (*member, bool) { return r.join(name, true) }

// notAlike keeps a guest from going by the name of somebody here who is signed in. Who came first makes no difference.
func (r *Room) notAlike() {
	for _, guest := range r.members {
		for _, m := range r.members {
			if !guest.SignedIn && m.SignedIn && strings.EqualFold(guest.Name, m.Name) {
				guest.Name += " (guest)"
				break
			}
		}
	}
}

func (r *Room) join(name string, signedIn bool) (*member, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed || len(r.members) >= maxPeople {
		return nil, false
	}
	r.next++
	if name = clean(name, 24); name == "" {
		name = r.guest()
	}
	m := &member{Person: Person{ID: r.next, Name: name, Ready: true, SignedIn: signedIn}, out: make(chan Message, 32)}
	r.members[m.ID] = m
	r.notAlike()
	s := r.state
	m.out <- Message{Type: "welcome", You: m.ID, State: &s, People: r.people(), Chat: append([]Chat(nil), r.chat...), Now: r.now().UnixMilli()}
	r.send(Message{Type: "people", People: r.people()})
	return m, true
}

func (r *Room) Leave(id int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if m, ok := r.members[id]; ok {
		delete(r.members, id)
		close(m.out)
	}
	r.release()
	r.send(Message{Type: "people", People: r.people()})
	if len(r.members) == 0 {
		// Nobody is watching, so the film waits where it was.
		r.set(false, r.position(), r.state.By)
		r.state.Holding = false
		r.empty = r.now()
	}
}

// loading says whether somebody's film is still loading, and has not been for too long to wait for.
func (r *Room) loading() bool {
	for _, m := range r.members {
		if !m.Ready && r.now().Sub(m.stalled) < maxWait {
			return true
		}
	}
	return false
}

// start plays the film from a position, unless somebody is still loading: then the room waits there for them.
func (r *Room) start(position float64, by string) {
	r.set(!r.loading(), position, by)
	r.state.Holding = !r.state.Playing
}

// release starts the film again once nobody is loading any more, or has been for too long.
func (r *Room) release() {
	if !r.state.Holding || r.loading() {
		return
	}
	r.state.Holding = false
	r.set(true, r.state.Position, r.state.By)
	r.announce()
}

type Request struct {
	Type     string  `json:"type"`
	Position float64 `json:"position"`
	Text     string  `json:"text"`
	Sent     float64 `json:"sent"`
}

func (r *Room) Handle(id int, q Request) {
	r.mu.Lock()
	defer r.mu.Unlock()
	m, ok := r.members[id]
	if !ok {
		return
	}
	switch q.Type {
	case "ping":
		// The client compares these times to learn how far its clock is from ours.
		select {
		case m.out <- Message{Type: "pong", Sent: q.Sent, Now: r.now().UnixMilli()}:
		default:
		}
		r.release()
	case "play":
		r.start(q.Position, m.Name)
		r.announce()
	case "pause":
		r.state.Holding = false
		r.set(false, q.Position, m.Name)
		r.announce()
	case "seek":
		// A film that was playing, or waiting to, goes on from the new place; a paused one stays paused there.
		if r.state.Playing || r.state.Holding {
			r.start(q.Position, m.Name)
		} else {
			r.set(false, q.Position, m.Name)
		}
		r.announce()
	case "stalled":
		if !m.Ready {
			return
		}
		m.Ready, m.stalled = false, r.now()
		r.send(Message{Type: "people", People: r.people()})
		if r.state.Playing {
			r.set(false, r.position(), r.state.By)
			r.state.Holding = true
			r.announce()
		}
	case "ready":
		if m.Ready {
			return
		}
		m.Ready = true
		r.send(Message{Type: "people", People: r.people()})
		r.release()
	case "chat":
		text := clean(q.Text, 300)
		if text == "" {
			return
		}
		c := Chat{Name: m.Name, SignedIn: m.SignedIn, Text: text, Film: r.position(), At: r.now().UnixMilli()}
		if r.chat = append(r.chat, c); len(r.chat) > maxChat {
			r.chat = r.chat[len(r.chat)-maxChat:]
		}
		r.send(Message{Type: "chat", Chat: []Chat{c}})
	case "react":
		// One reaction every third of a second is plenty for one person.
		if !reactions[q.Text] || r.now().Sub(m.reacted) < 300*time.Millisecond {
			return
		}
		m.reacted = r.now()
		echo := Echo{T: r.position(), Kind: q.Text}
		r.send(Message{Type: "react", Echo: &echo, Name: m.Name})
		if r.echoes != nil {
			r.echoes.Add(r.state.Film, echo.T, echo.Kind)
		}
	}
}

func (r *Room) idle() time.Duration {
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(r.members) > 0 {
		return 0
	}
	return r.now().Sub(r.empty)
}

func (r *Room) wasClosed() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.closed
}
