package player

import (
	"fmt"
	"testing"
)

func TestRankOrder(t *testing.T) {
	out := rank([]RankEntry{
		{Name: "다", Element: 1, Earned: 900},
		{Name: "나", Element: 2, Earned: 50},
		{Name: "라", Element: 3, Earned: 10},
		{Name: "가", Element: 2, Earned: 50, Mine: true},
		{Name: "마", Element: 2, Earned: 80},
	})
	got := ""
	for _, e := range out.Top {
		got += fmt.Sprintf("%d%s ", e.Rank, e.Name)
	}
	// 원소가 먼저, 다음이 결정. 둘 다 같으면 같은 순위이고 그다음 순위는 건너뛴다
	if want := "1라 2마 3가 3나 5다 "; got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	if out.Me == nil || out.Me.Rank != 3 || out.Total != 5 {
		t.Fatalf("me %+v total %d", out.Me, out.Total)
	}
}

func TestRankBeyondTop(t *testing.T) {
	var entries []RankEntry
	for i := range RankingSize + 20 {
		entries = append(entries, RankEntry{Element: 1, Earned: 1000 - i, Mine: i == RankingSize+4})
	}
	out := rank(entries)
	if len(out.Top) != RankingSize || out.Me == nil || out.Me.Rank != RankingSize+5 {
		t.Fatalf("top %d me %+v", len(out.Top), out.Me)
	}
	if empty := rank(nil); empty.Top == nil || empty.Me != nil {
		t.Fatalf("empty %+v", empty)
	}
}
