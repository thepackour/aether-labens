package app

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/auth/authtest"
	"github.com/thepackour/aether-labens/backend/internal/config"
)

func googleConfig(t *testing.T) (config.Config, func(sub string) string) {
	g := authtest.NewGoogle(t)
	cfg := testConfig()
	cfg.GoogleClientID, cfg.GoogleCertsURL = "app", g.CertsURL
	return cfg, func(sub string) string { return g.Token(t, "app", sub) }
}

func TestGoogleAccount(t *testing.T) {
	cfg, google := googleConfig(t)
	a, srv := newServer(t, cfg)
	post := func(path, token, body string) (int, map[string]any) {
		t.Helper()
		return call(t, "POST", srv.URL+path, token, body)
	}
	cred := func(sub string) string { return fmt.Sprintf(`{"credential":%q}`, google(sub)) }

	if _, body := call(t, "GET", srv.URL+"/api/auth/config", "", ""); body["googleClientId"] != "app" {
		t.Fatalf("config %v", body)
	}
	_, guest := post("/api/players", "", `{"name":"게스트"}`)
	guestToken := guest["token"].(string)
	if guest["googleLinked"] != false {
		t.Fatalf("guest %v", guest)
	}
	p, _ := a.Players.ByID(guest["id"].(string))
	_ = a.Queue.Run(func() error { p.AddCrystals(7); return nil })

	if status, body := post("/api/auth/google/login", "", cred("g1")); status != 404 || body["code"] != "GOOGLE_ACCOUNT_NOT_FOUND" {
		t.Fatalf("unknown account %d %v", status, body)
	}
	if status, _ := post("/api/auth/google/link", "", cred("g1")); status != 401 {
		t.Fatalf("link without token %d", status)
	}
	if status, body := post("/api/auth/google/link", guestToken, `{"credential":"nope"}`); status != 400 || body["code"] != "INVALID_GOOGLE_TOKEN" {
		t.Fatalf("bad credential %d %v", status, body)
	}

	// 게스트를 연결하면 재화와 토큰이 그대로다. 두 번 눌러도 괜찮다.
	for range 2 {
		if status, body := post("/api/auth/google/link", guestToken, cred("g1")); status != 200 || body["googleLinked"] != true || body["crystals"] != 7.0 || body["id"] != guest["id"] {
			t.Fatalf("link %d %v", status, body)
		}
	}
	if status, body := post("/api/auth/google/link", guestToken, cred("g2")); status != 409 || body["code"] != "ALREADY_LINKED" {
		t.Fatalf("relink %d %v", status, body)
	}

	// 다른 기기에서 같은 계정으로 로그인하면 같은 플레이어다
	status, second := post("/api/auth/google/login", "", cred("g1"))
	if status != 200 || second["id"] != guest["id"] || second["crystals"] != 7.0 || second["token"] == guestToken {
		t.Fatalf("login %d %v", status, second)
	}
	secondToken := second["token"].(string)

	// 이미 쓰이는 계정은 다른 게스트에 연결할 수 없다
	_, other := post("/api/players", "", `{"name":"다른"}`)
	if status, body := post("/api/auth/google/link", other["token"].(string), cred("g1")); status != 409 || body["code"] != "GOOGLE_ACCOUNT_IN_USE" {
		t.Fatalf("in use %d %v", status, body)
	}

	// 로그아웃은 그 기기에만 적용된다. 처음 토큰도 로그아웃할 수 있다.
	me := func(token string) int {
		status, _ := call(t, "GET", srv.URL+"/api/players/me", token, "")
		return status
	}
	post("/api/auth/logout", secondToken, "")
	if me(secondToken) != 401 || me(guestToken) != 200 {
		t.Fatal("second device logout")
	}
	post("/api/auth/logout", guestToken, "")
	if me(guestToken) != 401 {
		t.Fatal("first device logout")
	}
	if status, body := post("/api/auth/google/login", "", cred("g1")); status != 200 || body["crystals"] != 7.0 {
		t.Fatalf("login again %d %v", status, body)
	}

	// 처음부터 구글로 시작
	if status, _ := post("/api/auth/google/login", "", fmt.Sprintf(`{"credential":%q,"name":"  "}`, google("g3"))); status != 400 {
		t.Fatalf("blank name %d", status)
	}
	status, fresh := post("/api/auth/google/login", "", fmt.Sprintf(`{"credential":%q,"name":"새별"}`, google("g3")))
	if status != 200 || fresh["name"] != "새별" || fresh["googleLinked"] != true {
		t.Fatalf("new account %d %v", status, fresh)
	}
}

func TestGoogleDisabled(t *testing.T) {
	_, srv := newServer(t, testConfig())
	if status, body := call(t, "POST", srv.URL+"/api/auth/google/login", "", `{"credential":"x"}`); status != 503 || body["code"] != "GOOGLE_UNAVAILABLE" {
		t.Fatalf("%d %v", status, body)
	}
}

func TestOldestSessionIsDropped(t *testing.T) {
	a, _ := newServer(t, testConfig())
	first, err := a.PlayerSvc.LoginGoogle("g", "이름")
	if err != nil {
		t.Fatal(err)
	}
	var tokens []string
	for range 11 {
		r, err := a.PlayerSvc.LoginGoogle("g", "")
		if err != nil {
			t.Fatal(err)
		}
		tokens = append(tokens, *r.Token)
	}
	for i, token := range append([]string{*first.Token}, tokens...) {
		_, err := a.PlayerSvc.Authenticate(token)
		if wantOK := i != 1; (err == nil) != wantOK {
			t.Fatalf("token %d: %v", i, err)
		}
	}
}

func TestGoogleAccountPersistence(t *testing.T) {
	dsn := os.Getenv("MYSQL_TEST_DSN")
	if dsn == "" {
		t.Skip("MYSQL_TEST_DSN 이 없어 건너뜁니다")
	}
	cfg := testConfig()
	cfg.DBURL, cfg.DBUsername, cfg.DBPassword = dsn, os.Getenv("MYSQL_TEST_USER"), os.Getenv("MYSQL_TEST_PASSWORD")
	open := func() *App {
		a, err := New(context.Background(), cfg)
		if err != nil {
			t.Fatal(err)
		}
		return a
	}

	a := open()
	guest, err := a.PlayerSvc.Create("연결")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.Snapshotter.Flush(); err != nil { // 게스트로 먼저 저장된 뒤에 연결한다
		t.Fatal(err)
	}
	p, _ := a.Players.ByID(guest.ID)
	sub := "sub-" + guest.ID
	if _, err := a.PlayerSvc.LinkGoogle(p, sub); err != nil {
		t.Fatal(err)
	}
	kept, _ := a.PlayerSvc.LoginGoogle(sub, "")
	gone, _ := a.PlayerSvc.LoginGoogle(sub, "")
	if _, err := a.Snapshotter.Flush(); err != nil {
		t.Fatal(err)
	}
	_ = a.PlayerSvc.Logout(p, *gone.Token)
	_ = a.PlayerSvc.Logout(p, *guest.Token)
	a.Close()

	b := open()
	defer b.Close()
	if q, ok := b.Players.ByGoogleSub(sub); !ok || q.ID != guest.ID {
		t.Fatal("google account not restored")
	}
	if _, err := b.PlayerSvc.Authenticate(*kept.Token); err != nil {
		t.Fatal("session lost")
	}
	for _, token := range []string{*gone.Token, *guest.Token} {
		if _, err := b.PlayerSvc.Authenticate(token); err == nil {
			t.Fatal("revoked token still works")
		}
	}
}
