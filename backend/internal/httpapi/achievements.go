package httpapi

import (
	"net/http"

	"github.com/thepackour/aether-labens/backend/internal/player"
)

func (s *Server) achievements(w http.ResponseWriter, r *http.Request, p *player.Player) {
	out, err := s.PlayerSvc.Achievements(p)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// seeAchievements 는 화면에 알린 업적을 기록한다.
func (s *Server) seeAchievements(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		IDs []string `json:"ids"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	if err := s.PlayerSvc.SeeAchievements(p, req.IDs); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
