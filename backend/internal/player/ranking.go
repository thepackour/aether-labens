package player

import (
	"cmp"
	"slices"
)

// RankingSize 는 순위 화면에 한 번에 보여 주는 사람 수다.
const RankingSize = 100

// RankEntry 는 순위 한 줄이다. 원소와 Earned 가 모두 같으면 Rank 도 같다.
type RankEntry struct {
	Rank       int    `json:"rank"`
	Name       string `json:"name"`
	ColorIndex int    `json:"colorIndex"`
	Element    int    `json:"element"`
	Earned     int    `json:"earned"` // 지금까지 얻은 재화. 써도 줄지 않는다
	Mine       bool   `json:"mine"`

	id string
}

// RankingResponse 의 Me 는 내 줄이다. 아직 순위에 들지 않았으면 nil 이다.
type RankingResponse struct {
	Top   []RankEntry `json:"top"`
	Me    *RankEntry  `json:"me"`
	Total int         `json:"total"` // 순위에 든 사람 수
}

// Ranking 은 접속하지 않은 사람까지 모두 견준 순위다. 줄 세우기는 큐 밖에서 해서 이동 처리를 막지 않는다.
func (s *Service) Ranking(me *Player) (RankingResponse, error) {
	var entries []RankEntry
	err := s.Queue.Run(func() error {
		for _, p := range s.Players.All() { // AI 플레이어는 여기에 없다
			// 이름만 넣고 나간 게스트는 세지 않는다
			if p.Element() == 1 && p.achievements.Earned == 0 {
				continue
			}
			entries = append(entries, RankEntry{Name: p.Name, ColorIndex: p.ColorIndex,
				Element: p.Element(), Earned: p.achievements.Earned, Mine: p == me, id: p.ID})
		}
		return nil
	})
	if err != nil {
		return RankingResponse{}, err
	}
	return rank(entries), nil
}

func rank(entries []RankEntry) RankingResponse {
	slices.SortFunc(entries, func(a, b RankEntry) int {
		return cmp.Or(cmp.Compare(b.Element, a.Element), cmp.Compare(b.Earned, a.Earned),
			cmp.Compare(a.Name, b.Name), cmp.Compare(a.id, b.id))
	})
	out := RankingResponse{Total: len(entries)}
	for i := range entries {
		e := &entries[i]
		e.Rank = i + 1
		if i > 0 && entries[i-1].Element == e.Element && entries[i-1].Earned == e.Earned {
			e.Rank = entries[i-1].Rank
		}
		if e.Mine {
			mine := *e
			out.Me = &mine
		}
	}
	out.Top = append([]RankEntry{}, entries[:min(RankingSize, len(entries))]...)
	return out
}
