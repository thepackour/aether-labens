// Package auth 는 소셜 로그인이 준 신원 증명을 확인한다. 지금은 구글만 쓴다.
package auth

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// GoogleCertsURL 은 구글이 ID 토큰 서명에 쓰는 공개 키 목록(JWK)이다.
const GoogleCertsURL = "https://www.googleapis.com/oauth2/v3/certs"

const (
	keysTTL         = time.Hour        // 이만큼 지나면 공개 키를 다시 받는다
	keysMinInterval = 30 * time.Second // 모르는 키로 요청이 몰려도 이보다 자주 받지 않는다
	clockLeeway     = time.Minute
)

var (
	// ErrInvalidToken 은 토큰이 위조·만료됐거나 우리 앱에 발급된 것이 아닐 때다.
	ErrInvalidToken = errors.New("invalid google id token")
	// ErrUnavailable 은 구글 공개 키를 받지 못해 확인할 수 없을 때다.
	ErrUnavailable = errors.New("google keys unavailable")
)

// GoogleVerifier 는 "Google 계정으로 로그인" 버튼이 준 ID 토큰을 확인한다.
type GoogleVerifier struct {
	clientID string
	certsURL string
	client   *http.Client

	mu        sync.Mutex
	keys      map[string]*rsa.PublicKey
	fetchedAt time.Time
	triedAt   time.Time
}

func NewGoogleVerifier(clientID, certsURL string) *GoogleVerifier {
	return &GoogleVerifier{clientID: clientID, certsURL: certsURL, client: &http.Client{Timeout: 5 * time.Second}}
}

// Verify 는 서명·발급자·대상(client ID)·만료를 확인하고 구글 계정 고유 번호(sub)를 돌려준다.
// 이메일은 바뀔 수 있어 계정을 구분하는 데 쓰지 않는다.
func (v *GoogleVerifier) Verify(ctx context.Context, credential string) (string, error) {
	var claims jwt.RegisteredClaims
	_, err := jwt.ParseWithClaims(credential, &claims, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		return v.key(ctx, kid)
	},
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithAudience(v.clientID),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(clockLeeway),
	)
	if errors.Is(err, ErrUnavailable) {
		return "", err
	}
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrInvalidToken, err)
	}
	if claims.Issuer != "https://accounts.google.com" && claims.Issuer != "accounts.google.com" {
		return "", fmt.Errorf("%w: issuer", ErrInvalidToken)
	}
	if claims.Subject == "" || len(claims.Subject) > 255 {
		return "", fmt.Errorf("%w: subject", ErrInvalidToken)
	}
	return claims.Subject, nil
}

func (v *GoogleVerifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	k, known := v.keys[kid]
	if known && time.Since(v.fetchedAt) < keysTTL {
		return k, nil
	}
	if time.Since(v.triedAt) >= keysMinInterval {
		v.triedAt = time.Now()
		keys, err := v.fetch(ctx)
		if err != nil {
			v.triedAt = time.Time{} // 잠깐의 통신 오류면 다음 요청에서 바로 다시 받는다
			return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
		}
		v.keys, v.fetchedAt = keys, time.Now()
		k, known = keys[kid]
	}
	if !known {
		return nil, errors.New("unknown key id")
	}
	return k, nil
}

func (v *GoogleVerifier) fetch(ctx context.Context) (map[string]*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.certsURL, nil)
	if err != nil {
		return nil, err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New(resp.Status)
	}
	var set struct {
		Keys []struct{ Kid, Kty, N, E string }
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&set); err != nil {
		return nil, err
	}
	keys := map[string]*rsa.PublicKey{}
	for _, k := range set.Keys {
		n, err1 := base64.RawURLEncoding.DecodeString(k.N)
		e, err2 := base64.RawURLEncoding.DecodeString(k.E)
		if k.Kty != "RSA" || err1 != nil || err2 != nil || len(n) == 0 || len(e) == 0 || len(e) > 4 {
			continue
		}
		keys[k.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: int(new(big.Int).SetBytes(e).Int64())}
	}
	if len(keys) == 0 {
		return nil, errors.New("no usable keys")
	}
	return keys, nil
}
