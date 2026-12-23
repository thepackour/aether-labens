package auth_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/thepackour/aether-labens/backend/internal/auth"
	"github.com/thepackour/aether-labens/backend/internal/auth/authtest"
)

func TestVerify(t *testing.T) {
	g := authtest.NewGoogle(t)
	v := auth.NewGoogleVerifier("app", g.CertsURL)
	sub, err := v.Verify(context.Background(), g.Token(t, "app", "123"))
	if err != nil || sub != "123" {
		t.Fatalf("got %q %v", sub, err)
	}

	with := func(key string, value any) string {
		c := authtest.Claims("app", "123")
		if value == nil {
			delete(c, key)
		} else {
			c[key] = value
		}
		return g.Sign(t, "test", c)
	}
	hs, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, authtest.Claims("app", "123")).SignedString([]byte("x"))
	none, _ := jwt.NewWithClaims(jwt.SigningMethodNone, authtest.Claims("app", "123")).SignedString(jwt.UnsafeAllowNoneSignatureType)
	for name, token := range map[string]string{
		"다른 앱에 발급": with("aud", "other"),
		"aud 없음":   with("aud", nil),
		"다른 발급자":   with("iss", "https://evil.example"),
		"만료":       with("exp", time.Now().Add(-time.Hour).Unix()),
		"exp 없음":   with("exp", nil),
		"sub 없음":   with("sub", nil),
		"모르는 키":    g.Sign(t, "unknown", authtest.Claims("app", "123")),
		"다른 키로 서명": authtest.NewGoogle(t).Token(t, "app", "123"),
		"HS256":    hs,
		"none":     none,
		"JWT 가 아님": "hello",
	} {
		if _, err := v.Verify(context.Background(), token); !errors.Is(err, auth.ErrInvalidToken) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestVerifyKeysUnavailable(t *testing.T) {
	g := authtest.NewGoogle(t)
	v := auth.NewGoogleVerifier("app", "http://127.0.0.1:1")
	if _, err := v.Verify(context.Background(), g.Token(t, "app", "1")); !errors.Is(err, auth.ErrUnavailable) {
		t.Fatalf("got %v", err)
	}
}
