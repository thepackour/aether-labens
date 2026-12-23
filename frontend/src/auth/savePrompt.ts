import { atomOf } from '../game/atom'
import type { MyPlayer } from '../api/types'

const DISMISSED_KEY = 'aether-labens.save-prompt-dismissed'

/** 진행도를 저장하라고 먼저 권할지. 게스트가 헬륨 이상이 되면 한 번만 권한다. */
export function shouldOfferSave(me: MyPlayer, dismissedId: string | null): boolean {
  return !me.googleLinked && atomOf(me.score).number >= 2 && dismissedId !== me.id
}

/** "나중에"를 누른 플레이어를 기억한다. */
export const dismissedStore = {
  get: (): string | null => localStorage.getItem(DISMISSED_KEY),
  set: (playerId: string) => localStorage.setItem(DISMISSED_KEY, playerId),
}
