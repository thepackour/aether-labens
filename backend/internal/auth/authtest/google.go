// Package authtest 는 테스트에서 쓰는 가짜 구글이다. 직접 만든 키로 ID 토큰을 서명한다.
package authtest

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type Google struct {
	CertsURL string
	key      *rsa.PrivateKey
}

func NewGoogle(t testing.TB) *Google {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": "test", "kty": "RSA", "alg": "RS256",
			"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(srv.Close)
	return &Google{CertsURL: srv.URL, key: key}
}

// Claims 는 정상 토큰의 내용이다. 테스트에서 일부를 바꿔 쓴다.
func Claims(clientID, sub string) jwt.MapClaims {
	return jwt.MapClaims{"iss": "https://accounts.google.com", "aud": clientID, "sub": sub,
		"iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix()}
}

func (g *Google) Sign(t testing.TB, kid string, claims jwt.MapClaims) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = kid
	s, err := tok.SignedString(g.key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

// Token 은 clientID 앱에 발급된 정상 토큰이다.
func (g *Google) Token(t testing.TB, clientID, sub string) string {
	return g.Sign(t, "test", Claims(clientID, sub))
}
