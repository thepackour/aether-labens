package persistence

import (
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
)

// DSN 은 DB_URL 을 go-sql-driver 형식으로 바꾼다.
// Spring 버전 때 넣어 둔 Secret(jdbc:mysql://host:3306/db?...)을 그대로 쓸 수 있게 한다.
// 이미 user:pass@tcp(host)/db 형식이면 그대로 쓰고, 사용자·비밀번호만 채운다.
func DSN(rawURL, user, password string) (string, error) {
	var cfg *mysql.Config
	trimmed := strings.TrimPrefix(strings.TrimSpace(rawURL), "jdbc:")
	if strings.HasPrefix(trimmed, "mysql://") {
		u, err := url.Parse(trimmed)
		if err != nil {
			return "", fmt.Errorf("DB_URL 을 읽을 수 없습니다: %w", err)
		}
		cfg = mysql.NewConfig()
		cfg.Net = "tcp"
		host := u.Host
		if u.Port() == "" {
			host += ":3306"
		}
		cfg.Addr = host
		cfg.DBName = strings.TrimPrefix(u.Path, "/")
		if u.User != nil {
			cfg.User = u.User.Username()
			cfg.Passwd, _ = u.User.Password()
		}
		// JDBC 전용 옵션(serverTimezone 등)은 버리고 TLS 설정만 옮긴다.
		// Connector/J 기본값처럼 서버가 TLS 를 지원하면 쓰고(preferred), 꺼 달라고 했을 때만 끈다.
		q := u.Query()
		switch {
		case strings.EqualFold(q.Get("sslMode"), "DISABLED") || strings.EqualFold(q.Get("useSSL"), "false"):
			cfg.TLSConfig = "false"
		case strings.EqualFold(q.Get("sslMode"), "REQUIRED") || strings.EqualFold(q.Get("useSSL"), "true"):
			cfg.TLSConfig = "skip-verify"
		default:
			cfg.TLSConfig = "preferred"
		}
	} else {
		var err error
		cfg, err = mysql.ParseDSN(trimmed)
		if err != nil {
			return "", fmt.Errorf("DB_URL 을 읽을 수 없습니다: %w", err)
		}
	}
	if user != "" {
		cfg.User = user
	}
	if password != "" {
		cfg.Passwd = password
	}
	cfg.ParseTime = true
	cfg.Loc = time.UTC
	cfg.Timeout = 10 * time.Second
	cfg.ReadTimeout = 30 * time.Second
	cfg.WriteTimeout = 30 * time.Second
	return cfg.FormatDSN(), nil
}
