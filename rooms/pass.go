package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"strings"
)

// The website knows who is signed in and this server does not. So the website writes a pass: a name, the one room it is good for
// and when it runs out, signed with a key that only the two servers have. A browser cannot make one or change one.
const minPassKey = 32

func passKey(key string) string {
	if key = strings.TrimSpace(key); len(key) < minPassKey {
		return ""
	}
	return key
}

// vouched reads a pass for a room. The name in it can be trusted only when the second answer is true.
func (h *Hub) vouched(pass, code string) (string, bool) {
	body, sign, whole := strings.Cut(pass, ".")
	if h.passKey == "" || !whole || len(pass) > 1024 {
		return "", false
	}
	given, err := base64.RawURLEncoding.DecodeString(sign)
	if err != nil {
		return "", false
	}
	mac := hmac.New(sha256.New, []byte(h.passKey))
	mac.Write([]byte("matinee room pass " + body))
	if !hmac.Equal(given, mac.Sum(nil)) {
		return "", false
	}
	var p struct {
		Room  string `json:"room"`
		Name  string `json:"name"`
		Until int64  `json:"until"`
	}
	text, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil || json.Unmarshal(text, &p) != nil {
		return "", false
	}
	return p.Name, clean(p.Name, 24) != "" && p.Room == strings.ToUpper(code) && p.Until > h.now().UnixMilli()
}
