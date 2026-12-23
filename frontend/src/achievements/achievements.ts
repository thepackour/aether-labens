import { atomOf, MAX_ATOMIC_NUMBER } from '../game/atom'

/** 이름(id)과 달성 조건은 백엔드 internal/player/achievements.go 와 맞춘다. 달성 여부는 서버가 정한다. */
export interface AchievementInfo {
  id: string
  category: AchievementCategory
  /** 별표로 감싼 글자만 굵게 쓴다. 예: `*E*ther` */
  name: string
  description: string
  /** 에테르 결정을 이만큼 주워야 하는 업적 */
  crystals?: number
  /** 에너지를 이만큼 종류별로 얻어야 하는 업적 */
  energies?: number
  /** 달성하기 전에는 이름과 조건을 숨긴다 */
  hidden?: boolean
  /** 아직 게임에 없는 기능이라 달성할 수 없다 */
  pending?: boolean
}

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'tutorial', name: '튜토리얼' },
  { id: 'challenge', name: '챌린지' },
  { id: 'element', name: '원소' },
] as const

export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number]['id']

export interface AchievementReward {
  score: number
  crystals: number
}

/** 달성하면 서버가 주는 보상. 백엔드 internal/player/achievements.go 의 rewardOf 와 맞춘다. */
export const ACHIEVEMENT_REWARDS: Record<AchievementCategory, AchievementReward> = {
  tutorial: { score: 5, crystals: 5 },
  challenge: { score: 10, crystals: 20 },
  element: { score: 0, crystals: 10 },
}

/** 받침이 없거나 ㄹ 받침이면 "로", 아니면 "으로". 한글로 끝나는 말만 받는다. */
export function withRo(word: string): string {
  const final = (word.charCodeAt(word.length - 1) - 0xac00) % 28
  return `${word}${final === 0 || final === 8 ? '로' : '으로'}`
}

/** 원소마다 하나씩: 수소 핵융합(헬륨), 헬륨 핵융합(리튬) … */
const fusions: AchievementInfo[] = Array.from({ length: MAX_ATOMIC_NUMBER - 1 }, (_, i) => {
  const number = i + 2
  const before = atomOf(number - 1)
  const after = atomOf(number)
  return {
    id: `fusion-${number}`,
    category: 'element',
    name: `${before.name} 핵융합`,
    description: `${withRo(after.name)} 업그레이드`,
  }
})

export const ACHIEVEMENTS: readonly AchievementInfo[] = [
  { id: 'first-goal', category: 'tutorial', name: '시작', description: '색 블록을 색 칸으로 이동' },
  { id: 'coin-picker', category: 'tutorial', name: '동전 줍기', description: '에테르 결정 10개 이상 수집', crystals: 10 },
  // E=mc² 이 보이도록 E, m, c, ² 만 굵게 쓴다
  { id: 'ether-merch', category: 'tutorial', name: '*E*ther=*m*er*c*h*²*', description: '상점에서 아이템 구매' },
  { id: 'interference', category: 'tutorial', name: '간섭', description: '이벤트에 참여', pending: true },
  { id: 'stabilization', category: 'tutorial', name: '안정화', description: '전자를 구매' },
  { id: 'contraction', category: 'challenge', name: '길이 수축', description: '50칸 이상의 거리를 한 번에 이동' },
  { id: 'chain-reaction', category: 'challenge', name: '연쇄 반응', description: '1분 안에 색 블록 3개를 색 칸으로 이동' },
  { id: 'spectrum', category: 'challenge', name: '전자기 스펙트럼', description: '일곱 가지 에너지를 모두 한 번씩 획득', energies: 7 },
  { id: 'schrodinger', category: 'challenge', name: '슈뢰딩거의 고양이', description: '사방이 막혀 움직일 수 없는 곳에 갇히기', hidden: true },
  { id: 'quantum-leap', category: 'challenge', name: '양자 도약', description: 'X선 에너지를 소모하여 순간이동' },
  { id: 'excited', category: 'challenge', name: '들뜬 상태', description: '가시광선 에너지를 소모하여 커스터마이징' },
  { id: 'expanding', category: 'challenge', name: '우주 팽창', description: '암흑 에너지를 구매' },
  { id: 'to-the-sun', category: 'challenge', name: '수소 모아 태양까지', description: '에테르 결정 100개 이상 수집', crystals: 100 },
  ...fusions,
]

export const achievementInfo = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)

/** 업적 이름을 굵게 쓸 부분과 아닌 부분으로 나눈다. */
export function nameParts(name: string): { text: string; bold: boolean }[] {
  return name
    .split('*')
    .map((text, i) => ({ text, bold: i % 2 === 1 }))
    .filter((p) => p.text)
}
