package httpapi

import (
	"net/http"

	"github.com/thepackour/aether-labens/backend/internal/player"
)

func (s *Server) ranking(w http.ResponseWriter, r *http.Request, p *player.Player) {
	out, err := s.PlayerSvc.Ranking(p)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
