package httpapi

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/auth"
	"github.com/thepackour/aether-labens/backend/internal/player"
)

// authConfig 는 프론트가 구글 버튼을 그릴 때 쓰는 client ID 다. 비어 있으면 버튼을 숨긴다.
func (s *Server) authConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"googleClientId": s.GoogleClientID})
}

// googleLogin 은 구글 계정에 저장된 진행도를 불러온다. 처음 온 계정이면 name 으로 새로 만든다.
func (s *Server) googleLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Credential string `json:"credential"`
		Name       string `json:"name"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	name := ""
	if req.Name != "" {
		var ok bool
		if name, ok = player.ValidName(req.Name); !ok {
			writeError(w, apperr.New(apperr.InvalidInput))
			return
		}
	}
	sub, ok := s.verifyGoogle(w, r, req.Credential)
	if !ok {
		return
	}
	out, err := s.PlayerSvc.LoginGoogle(sub, name)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

// googleLink 는 지금 게스트의 진행도를 구글 계정에 저장한다.
func (s *Server) googleLink(w http.ResponseWriter, r *http.Request, p *player.Player) {
	var req struct {
		Credential string `json:"credential"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	sub, ok := s.verifyGoogle(w, r, req.Credential)
	if !ok {
		return
	}
	out, err := s.PlayerSvc.LinkGoogle(p, sub)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request, p *player.Player) {
	if err := s.PlayerSvc.Logout(p, bearerToken(r)); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) verifyGoogle(w http.ResponseWriter, r *http.Request, credential string) (string, bool) {
	if s.Google == nil {
		writeError(w, apperr.New(apperr.GoogleUnavailable))
		return "", false
	}
	sub, err := s.Google.Verify(r.Context(), credential)
	if err != nil {
		// 토큰 원문은 남기지 않는다
		slog.Warn("구글 로그인 확인 실패", "err", err)
		code := apperr.InvalidGoogleToken
		if errors.Is(err, auth.ErrUnavailable) {
			code = apperr.GoogleUnavailable
		}
		writeError(w, apperr.New(code))
		return "", false
	}
	return sub, true
}
