package shop

import (
	"strconv"
	"testing"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

func TestDarkEnergyExpandsWorldWhenGoalIsMet(t *testing.T) {
	f := newFixture(t)
	buy := func(p *player.Player) Response { return must[Response](t)(f.svc.Buy(p, DarkEnergy)) }

	r := buy(f.me)
	// 튜토리얼과 챌린지 업적의 보상으로 25개를 돌려받는다
	if e := r.Expansion; r.Me.Crystals != 980+5+20 || e.Funded != 1 || e.Goal != 3 || !e.Joined || e.WidthChunks != 3 {
		t.Fatalf("got %+v", r)
	}
	if done := f.me.Achievements().Unlocked; done[player.Expanding].IsZero() || done[player.EtherMerch].IsZero() {
		t.Fatalf("업적 %v", done)
	}
	// 한 확장에 한 번만 살 수 있다
	_, err := f.svc.Buy(f.me, DarkEnergy)
	expect(t, err, apperr.AlreadyFunded)

	poor := f.join(t, "poor", pt(10, 10))
	_, err = f.svc.Buy(poor, DarkEnergy)
	expect(t, err, apperr.NotEnoughCrystals)

	for i := range 2 {
		p := f.join(t, "friend"+strconv.Itoa(i), pt(20+i, 20))
		p.AddCrystals(20)
		r = buy(p)
	}
	// 다 모이면 바로 넓어지고, 모금함이 비고, 가격과 목표가 오른다
	want := Expansion{Price: 27, Goal: 4, WidthChunks: 4, HeightChunks: 3, NextWidthChunks: 4, NextHeightChunks: 4}
	if r.Expansion != want {
		t.Fatalf("got %+v", r.Expansion)
	}
	if f.me.Position() != pt(40, 40) {
		t.Fatal("플레이어가 움직였습니다")
	}
	if f.field.Len() == 0 {
		t.Fatal("새 구역에 재화가 없습니다")
	}
	for _, c := range f.field.Snapshot() {
		if c.X < 95 || f.w.TypeAt(c) != world.Empty {
			t.Fatalf("재화가 새 구역의 빈칸에 있어야 합니다: %v", c)
		}
	}
	// 다시 살 수 있다
	if r := buy(f.me); r.Me.Crystals != 953+5+20 || r.Expansion.Funded != 1 {
		t.Fatalf("got %+v", r)
	}
}

func TestDarkEnergyCanRequireGoogle(t *testing.T) {
	f := newFixture(t)
	f.svc.ExpansionNeedsGoogle = true
	_, err := f.svc.Buy(f.me, DarkEnergy)
	expect(t, err, apperr.GoogleRequired)
	f.repo.LinkGoogle(f.me, "sub")
	must[Response](t)(f.svc.Buy(f.me, DarkEnergy))
}
