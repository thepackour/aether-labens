package shop

import (
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/thepackour/aether-labens/backend/internal/apperr"
	"github.com/thepackour/aether-labens/backend/internal/crystal"
	"github.com/thepackour/aether-labens/backend/internal/event"
	"github.com/thepackour/aether-labens/backend/internal/movement"
	"github.com/thepackour/aether-labens/backend/internal/player"
	"github.com/thepackour/aether-labens/backend/internal/realtime"
	"github.com/thepackour/aether-labens/backend/internal/world"
)

type fixture struct {
	w      *world.World
	field  *crystal.Field
	repo   *player.Repository
	psvc   *player.Service
	move   *movement.Service
	events *event.Service
	svc    *Service
	me     *player.Player
}

func pt(x, y int) world.Point { return world.Point{X: x, Y: y} }

// 빈 3x3 청크 맵의 (40,40)에 재화 1000개를 가진 플레이어를 둔다. 하루 블록 이동은 6회다.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	w, q, b := world.New(3, 3), world.NewQueue(), realtime.NewBroadcaster()
	t.Cleanup(q.Close)
	repo, field := player.NewRepository(), crystal.NewField()
	psvc := &player.Service{Players: repo, World: w, Crystals: field, Queue: q, Broadcaster: b,
		Location: time.UTC, DailyMoves: 6, ViewRadius: 10}
	events := &event.Service{Only: "crystals", PlayerSvc: psvc, World: w, Crystals: field, Players: repo, Queue: q, Broadcaster: b}
	csvc := &crystal.Service{Field: field, World: w, Queue: q, Broadcaster: b, Location: time.UTC, PerCell: 0.017,
		Occupied: func(p world.Point) bool { _, ok := repo.OnlineAt(p); return ok }}
	f := &fixture{events: events, w: w, field: field, repo: repo, psvc: psvc,
		move: &movement.Service{World: w, Crystals: field, Events: events, Players: repo, PlayerSvc: psvc, Queue: q, Broadcaster: b, ViewRadius: 10, DailyMoves: 6},
		svc:  &Service{World: w, Crystals: field, Events: events, Players: repo, PlayerSvc: psvc, Queue: q, Broadcaster: b, ViewRadius: 10, CrystalSvc: csvc, WorldSeed: 1}}
	f.me = f.join(t, "p1", pt(40, 40))
	f.me.AddCrystals(1000)
	return f
}

func (f *fixture) join(t *testing.T, id string, at world.Point) *player.Player {
	t.Helper()
	p := player.New(id, player.HashToken(id), id, 0, at)
	f.repo.Save(p)
	if err := f.psvc.Connect(p); err != nil {
		t.Fatal(err)
	}
	return p
}

func expect(t *testing.T, err error, want apperr.Code) {
	t.Helper()
	var ae *apperr.Error
	if !errors.As(err, &ae) || ae.Code != want {
		t.Fatalf("err %v, want %s", err, want.Name)
	}
}

func must[T any](t *testing.T) func(T, error) T {
	return func(v T, err error) T {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
}

func offer(r Response, id string) Offer {
	for _, o := range r.Offers {
		if o.ID == id {
			return o
		}
	}
	return Offer{}
}

func TestElectronPriceGrowsAndStopsAtAtomicNumber(t *testing.T) {
	f := newFixture(t)
	r := must[Response](t)(f.svc.Buy(f.me, Electron))
	if o := offer(r, Electron); r.Me.Crystals != 970+2*5 || o.Price != 45 || o.Owned != 1 || *o.Max != 1 || r.Me.ViewRadius <= 10 {
		t.Fatalf("got %+v", r)
	}
	_, err := f.svc.Buy(f.me, Electron)
	expect(t, err, apperr.ElectronLimit)
	f.me.RestoreElement(2) // 헬륨
	if r := must[Response](t)(f.svc.Buy(f.me, Electron)); r.Me.Crystals != 925+2*5 || r.Me.Electrons != 2 {
		t.Fatalf("got %+v", r)
	}
}

func TestBuyRejectsPoorAndUnknown(t *testing.T) {
	f := newFixture(t)
	f.me.AddCrystals(-901)
	_, err := f.svc.Buy(f.me, Radio)
	expect(t, err, apperr.NotEnoughCrystals)
	_, err = f.svc.Buy(f.me, "sun")
	expect(t, err, apperr.InvalidInput)
	if f.me.Crystals != 99 {
		t.Fatalf("crystals %d", f.me.Crystals)
	}
}

func TestGammaRaisesLimitAndRadioRefillsWithinIt(t *testing.T) {
	f := newFixture(t)
	if r := must[Response](t)(f.svc.Buy(f.me, Gamma)); r.Me.ColorMovesMax != 7 || r.Me.ColorMovesLeft != 7 || offer(r, Gamma).Price != 75 {
		t.Fatalf("got %+v", r)
	}
	_, err := f.svc.Use(f.me, Radio, nil)
	expect(t, err, apperr.EnergyNotOwned)
	must[Response](t)(f.svc.Buy(f.me, Radio))
	_, err = f.svc.Use(f.me, Radio, nil)
	expect(t, err, apperr.MovesAlreadyFull)
	for range 7 {
		f.me.UseColorMove(f.psvc.Today())
	}
	if r := must[UseResponse](t)(f.svc.Use(f.me, Radio, nil)); r.Me.ColorMovesLeft != 5 || r.Me.Energy[Radio] != 0 {
		t.Fatalf("got %+v", r)
	}
	must[Response](t)(f.svc.Buy(f.me, Radio))
	if r := must[UseResponse](t)(f.svc.Use(f.me, Radio, nil)); r.Me.ColorMovesLeft != 7 {
		t.Fatalf("최대 횟수를 넘으면 안 됩니다: %+v", r)
	}
}

func TestInfraredAddsUpThermalTime(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(Infrared, 2)
	if r := must[UseResponse](t)(f.svc.Use(f.me, Infrared, nil)); r.Me.ThermalMs < 59_000 || r.Me.ThermalMs > 60_000 {
		t.Fatalf("got %d", r.Me.ThermalMs)
	}
	if r := must[UseResponse](t)(f.svc.Use(f.me, Infrared, nil)); r.Me.ThermalMs < 119_000 || r.Me.ThermalMs > 120_000 {
		t.Fatalf("got %d", r.Me.ThermalMs)
	}
}

func TestUltravioletBlockYieldsFiveTimes(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(Ultraviolet, 2)
	_, err := f.svc.Use(f.me, Ultraviolet, nil)
	expect(t, err, apperr.NoBlockNearby)

	f.w.Set(pt(42, 42), world.NewCell(world.Color, 1))
	f.w.Set(pt(42, 46), world.NewCell(world.Wall, 0))
	r := must[UseResponse](t)(f.svc.Use(f.me, Ultraviolet, nil))
	if len(r.Me.Glowing) != 1 || r.Me.Glowing[0] != pt(42, 42) || r.Me.Energy[Ultraviolet] != 1 {
		t.Fatalf("got %+v", r)
	}
	// 블록이 옮겨지면 빛도 따라간다
	m := must[movement.MoveResponse](t)(f.move.MoveBlock(f.me, pt(42, 42), movement.Direction{DY: 1}))
	if len(m.Me.Glowing) != 1 || m.Me.Glowing[0] != pt(42, 45) {
		t.Fatalf("got %+v", m)
	}
	f.w.Set(pt(45, 45), world.NewCell(world.Goal, 1))
	m = must[movement.MoveResponse](t)(f.move.MoveBlock(f.me, pt(42, 45), movement.Direction{DX: 1}))
	if m.Yield%movement.GlowingYield != 0 || m.Yield < 5*movement.MinYield || m.Yield > 5*movement.MaxYield || m.Me.Crystals != 1000+m.Yield+5 || len(m.Me.Glowing) != 0 {
		t.Fatalf("got %+v", m)
	}
}

func TestUltravioletIsRefundedWhenSomeoneElseTakesTheBlock(t *testing.T) {
	f := newFixture(t)
	other := f.join(t, "p2", pt(41, 40))
	f.me.AddEnergy(Ultraviolet, 1)
	f.w.Set(pt(42, 42), world.NewCell(world.Color, 1))
	f.w.Set(pt(44, 42), world.NewCell(world.Goal, 1))
	must[UseResponse](t)(f.svc.Use(f.me, Ultraviolet, nil))
	m := must[movement.MoveResponse](t)(f.move.MoveBlock(other, pt(42, 42), movement.Direction{DX: 1}))
	if m.Yield < movement.MinYield || m.Yield > movement.MaxYield || f.me.Energy(Ultraviolet) != 1 || len(f.me.Items().Glowing) != 0 {
		t.Fatalf("yield %d, items %+v", m.Yield, f.me.Items())
	}
}

func TestRestyleCostsOnePerChangeAndResetIsFree(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(Visible, 3)
	me := must[player.MyResponse](t)(f.svc.Restyle(f.me, player.Look{Proton: 2, Effect: 1}))
	if me.Energy[Visible] != 1 || me.Look != (player.Look{Proton: 2, Effect: 1}) {
		t.Fatalf("got %+v", me)
	}
	_, err := f.svc.Restyle(f.me, player.Look{Proton: 3, Orbit: 1, Effect: 1})
	expect(t, err, apperr.EnergyNotOwned)
	for _, bad := range []player.Look{{Proton: player.LookColors + 1}, {Trail: player.LookTrails + 1}} {
		_, err = f.svc.Restyle(f.me, bad)
		expect(t, err, apperr.InvalidInput)
	}
	// 그대로 두거나 기본으로 되돌리는 것은 공짜다
	me = must[player.MyResponse](t)(f.svc.Restyle(f.me, player.Look{Proton: 2}))
	if me.Energy[Visible] != 1 || me.Look != (player.Look{Proton: 2}) {
		t.Fatalf("got %+v", me)
	}
	me = must[player.MyResponse](t)(f.svc.Restyle(f.me, player.Look{Proton: 2, Trail: 1}))
	if me.Energy[Visible] != 0 || me.Look.Trail != 1 {
		t.Fatalf("got %+v", me)
	}
}

func TestXRayRangeFollowsScreenShape(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(XRay, 1)
	below, beside := pt(40, 61), pt(51, 40)
	for _, c := range []struct {
		to     world.Point
		aspect float64
	}{{below, 1}, {below, 2}, {beside, 0.5}, {pt(40, 62), 0.5}} {
		_, err := f.svc.UseOnScreen(f.me, XRay, &c.to, c.aspect)
		expect(t, err, apperr.TargetOutOfView)
	}
	if r := must[UseResponse](t)(f.svc.UseOnScreen(f.me, XRay, &below, 0.5)); r.Me.X != 40 || r.Me.Y != 61 {
		t.Fatalf("got %+v", r)
	}
}

func TestXRayTeleportsTwiceADay(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(XRay, 3)
	f.w.Set(pt(41, 40), world.NewCell(world.Wall, 0))
	f.field.Add(pt(45, 45))
	use := func(p world.Point) (UseResponse, error) { return f.svc.Use(f.me, XRay, &p) }

	_, err := use(pt(41, 40))
	expect(t, err, apperr.TargetBlocked)
	_, err = use(pt(51, 40))
	expect(t, err, apperr.TargetOutOfView)
	_, err = f.svc.Use(f.me, XRay, nil)
	expect(t, err, apperr.InvalidInput)

	r := must[UseResponse](t)(use(pt(45, 45)))
	if r.From != pt(40, 40) || r.Me.X != 45 || r.Me.Y != 45 || len(r.Collected) != 1 || r.Me.Crystals != 1001+20 || r.Me.XRayLeft != 1 {
		t.Fatalf("got %+v", r)
	}
	if _, ok := f.repo.OnlineAt(pt(45, 45)); !ok {
		t.Fatal("위치 색인이 갱신되지 않았습니다")
	}
	must[UseResponse](t)(use(pt(46, 45)))
	_, err = use(pt(47, 45))
	expect(t, err, apperr.XRayLimit)
	if f.me.Energy(XRay) != 1 {
		t.Fatalf("실패하면 에너지를 쓰지 않아야 합니다: %d", f.me.Energy(XRay))
	}
}

func TestMicrowaveOpensOneEventAndRefundsWhenCancelled(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(Microwave, 2)
	if r := must[UseResponse](t)(f.svc.Use(f.me, Microwave, nil)); r.Me.Energy[Microwave] != 1 {
		t.Fatalf("energy %v", r.Me.Energy)
	}
	if st, _, _ := f.events.Current(); st == nil || st.Phase != event.Gathering || st.Gathered != 1 {
		t.Fatalf("state %+v", st)
	}
	_, err := f.svc.Use(f.me, Microwave, nil)
	expect(t, err, apperr.EventInProgress)
	f.events.Close()
	if n := f.me.Energy(Microwave); n != 2 {
		t.Fatalf("energy %d, want 2", n)
	}
}

func TestShopAchievements(t *testing.T) {
	f := newFixture(t)
	got := must[Response](t)(f.svc.Buy(f.me, Electron)).Me.NewAchievements
	if !slices.Equal(got, []string{player.EtherMerch, player.Stabilization}) {
		t.Fatalf("got %v", got)
	}
	f.me.SeeAchievements(got)
	f.me.AddEnergy(Visible, 1)
	f.me.AddEnergy(XRay, 1)
	// 에너지를 쓰지 않는 꾸미기는 달성이 아니다
	if me := must[player.MyResponse](t)(f.svc.Restyle(f.me, player.Look{})); len(me.NewAchievements) != 0 {
		t.Fatalf("got %v", me.NewAchievements)
	}
	must[player.MyResponse](t)(f.svc.Restyle(f.me, player.Look{Proton: 1}))
	to := pt(45, 45)
	if r := must[UseResponse](t)(f.svc.Use(f.me, XRay, &to)); !slices.Equal(r.Me.NewAchievements, []string{player.Excited, player.QuantumLeap}) {
		t.Fatalf("got %v", r.Me.NewAchievements)
	}
}

func TestXRayCannotLeaveTheEventZone(t *testing.T) {
	f := newFixture(t)
	f.me.AddEnergy(XRay, 1)
	if err := f.events.Open(f.me.Position(), nil); err != nil {
		t.Fatal(err)
	}
	f.events.Tick(time.Now().Add(event.GatherTime))
	out, in := pt(49, 40), pt(48, 40)
	_, err := f.svc.Use(f.me, XRay, &out)
	expect(t, err, apperr.EventFence)
	must[UseResponse](t)(f.svc.Use(f.me, XRay, &in))
}

func TestFusionUsesBoughtParticles(t *testing.T) {
	f := newFixture(t)
	r := must[Response](t)(f.svc.Buy(f.me, Proton))
	if o := offer(r, Neutron); *o.Max != 2 || *offer(r, Proton).Max != 1 {
		t.Fatalf("got %+v", r.Offers)
	}
	_, err := f.svc.Buy(f.me, Proton)
	expect(t, err, apperr.FusionParticleLimit)
	must[Response](t)(f.svc.Buy(f.me, Neutron))
	_, err = f.svc.Fuse(f.me)
	expect(t, err, apperr.FusionNotReady) // 중성자가 하나 모자란다
	must[Response](t)(f.svc.Buy(f.me, Neutron))
	r = must[Response](t)(f.svc.Fuse(f.me))
	if r.Me.Element != 2 || r.Me.Crystals != 978+5+10 || offer(r, Proton).Price != 13 || offer(r, Neutron).Price != 8 || offer(r, Proton).Owned != 0 || *offer(r, Electron).Max != 2 {
		t.Fatalf("got %+v", r)
	}
	if !slices.Contains(r.Me.NewAchievements, player.FusionID(2)) {
		t.Fatalf("got %v", r.Me.NewAchievements)
	}
}
