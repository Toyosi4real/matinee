package main

import (
	"encoding/json"
	"os"
	"sort"
	"sync"
)

const (
	maxEchoes     = 600 // per film
	maxEchoFilms  = 5000
	echoSaveEvery = 20
)

// Reactions are a fixed set, so nothing a stranger types is ever shown to a later audience.
var reactions = map[string]bool{"laugh": true, "love": true, "wow": true, "scare": true, "cry": true, "clap": true}

// Echo is a reaction somebody had at one moment of a film. It carries no name.
type Echo struct {
	T    float64 `json:"t"` // seconds into the film
	Kind string  `json:"k"`
}

// Echoes remembers how earlier audiences reacted, film by film, so a later viewer can watch with them.
type Echoes struct {
	mu      sync.Mutex
	films   map[string][]Echo
	file    string
	unsaved int
}

func NewEchoes(file string) *Echoes {
	e := &Echoes{films: map[string][]Echo{}, file: file}
	if file != "" {
		if data, err := os.ReadFile(file); err == nil {
			e.load(data)
		}
	}
	return e
}

// load takes what is usable from a saved file. The file may have been damaged or edited, and it is shown to every later audience,
// so it has to pass the same rules as a reaction that arrives over the network.
func (e *Echoes) load(data []byte) {
	var kept map[string][]Echo
	if json.Unmarshal(data, &kept) != nil {
		return
	}
	for film, list := range kept {
		if !filmID.MatchString(film) || len(e.films) >= maxEchoFilms {
			continue
		}
		good := make([]Echo, 0, len(list))
		for _, echo := range list {
			if reactions[echo.Kind] && echo.T >= 0 {
				good = append(good, echo)
			}
		}
		if len(good) > maxEchoes {
			good = good[len(good)-maxEchoes:]
		}
		if len(good) > 0 {
			e.films[film] = good
		}
	}
}

func (e *Echoes) Add(film string, t float64, kind string) {
	if !reactions[kind] || t < 0 {
		return
	}
	e.mu.Lock()
	defer e.mu.Unlock()
	list, known := e.films[film]
	if !known && len(e.films) >= maxEchoFilms {
		return
	}
	list = append(list, Echo{T: float64(int(t*10)) / 10, Kind: kind})
	if len(list) > maxEchoes {
		list = list[len(list)-maxEchoes:] // the oldest reactions make way
	}
	e.films[film] = list
	if e.unsaved++; e.unsaved >= echoSaveEvery {
		e.save()
	}
}

// For returns a film's reactions in the order they happen in the film.
func (e *Echoes) For(film string) []Echo {
	e.mu.Lock()
	defer e.mu.Unlock()
	list := append([]Echo{}, e.films[film]...)
	sort.SliceStable(list, func(i, j int) bool { return list[i].T < list[j].T })
	return list
}

func (e *Echoes) Save() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.save()
}

func (e *Echoes) save() {
	e.unsaved = 0
	if e.file == "" {
		return
	}
	if data, err := json.Marshal(e.films); err == nil {
		// Written beside the file and then moved over it, so a crash never leaves half a file.
		if os.WriteFile(e.file+".tmp", data, 0o600) == nil {
			_ = os.Rename(e.file+".tmp", e.file)
		}
	}
}
