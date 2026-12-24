package httpapi

import (
	"net/http"

	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func (s *Server) shopList(w http.ResponseWriter, r *http.Request, p *player.Player) {
	out, err := s.Shop.List(p)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) shopBuy(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		Item string `json:"item"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	out, err := s.Shop.Buy(p, req.Item)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) fuse(w http.ResponseWriter, r *http.Request, p *player.Player) {
	out, err := s.Shop.Fuse(p)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) useItem(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		Item   string       `json:"item"`
		Target *world.Point `json:"target"`
		Aspect float64      `json:"aspect"` // 화면의 가로/세로 비율
	}
	if !readJSON(w, r, &req) {
		return
	}
	out, err := s.Shop.UseOnScreen(p, req.Item, req.Target, req.Aspect)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) restyle(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var look player.Look
	if !readJSON(w, r, &look) {
		return
	}
	out, err := s.Shop.Restyle(p, look)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
