package persistence

import (
	"strings"
	"testing"
)

func TestDSNFromJDBCURL(t *testing.T) {
	got, err := DSN("jdbc:mysql://10.0.1.5:3306/aether_labens?serverTimezone=UTC", "app", "p@ss:word")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"app:p@ss:word@tcp(10.0.1.5:3306)/aether_labens", "parseTime=true", "tls=preferred"} {
		if !strings.Contains(got, want) {
			t.Fatalf("%q does not contain %q", got, want)
		}
	}
	if strings.Contains(got, "serverTimezone") {
		t.Fatalf("JDBC 옵션이 남았습니다: %q", got)
	}
}

func TestDSNDefaultsPortAndHonorsSSLOff(t *testing.T) {
	got, _ := DSN("jdbc:mysql://db.internal/game?useSSL=false", "u", "p")
	if !strings.Contains(got, "tcp(db.internal:3306)/game") || !strings.Contains(got, "tls=false") {
		t.Fatalf("got %q", got)
	}
}

func TestDSNAcceptsGoFormat(t *testing.T) {
	got, err := DSN("u:old@tcp(127.0.0.1:3306)/game", "", "new")
	if err != nil || !strings.HasPrefix(got, "u:new@tcp(127.0.0.1:3306)/game") {
		t.Fatalf("got %q %v", got, err)
	}
}
