import type { BlockMovedEvent, BlockScoredEvent, CellChange, CrystalsAddedEvent, PlayerInfo, PlayerMovedEvent, PlayerTeleportedEvent } from '../api/types'
import type { ChunkStore } from './ChunkStore'
import type { GameScene } from './GameScene'

/** 다른 플레이어와 블록의 변화를 맵 상태와 화면에 반영한다. 게임과 시작 화면의 구경이 함께 쓴다. */
export function applyWorldEvent(store: ChunkStore, scene: GameScene, type: string, id: number, data: unknown) {
  const setCell = (c: CellChange) => {
    if (!store.isStale(c, id) && store.setCell(c.x, c.y, c.cell)) scene.cellChanged(c.x, c.y)
  }
  switch (type) {
    case 'player-joined':
    case 'player-updated': {
      const p = data as PlayerInfo
      store.players.set(p.id, p)
      scene.syncPlayers()
      break
    }
    case 'player-left':
      store.players.delete((data as { id: string }).id)
      scene.syncPlayers()
      break
    case 'player-teleported': {
      const { from, collected, ...p } = data as PlayerTeleportedEvent
      for (const c of collected) store.takeCrystal(c.x, c.y)
      scene.syncCrystals()
      store.players.set(p.id, p)
      scene.teleport(p.id, from, p)
      break
    }
    case 'player-moved': {
      const { from, to, collected, ...info } = data as PlayerMovedEvent
      for (const c of collected) store.takeCrystal(c.x, c.y)
      scene.syncCrystals()
      if (!store.players.has(info.id)) {
        store.players.set(info.id, { ...info, ...from })
        scene.syncPlayers()
      }
      store.players.set(info.id, { ...info, ...to })
      scene.animateMove(info.id, from, to)
      break
    }
    case 'cell-changed':
      setCell(data as CellChange)
      break
    case 'crystals-added':
      for (const p of (data as CrystalsAddedEvent).added) store.addCrystal(p, id)
      scene.syncCrystals()
      break
    case 'block-moved': {
      const e = data as BlockMovedEvent
      setCell({ ...e.from, cell: e.left })
      setCell({ ...e.to, cell: e.cell })
      break
    }
    case 'block-scored': {
      const e = data as BlockScoredEvent
      scene.playGoal(e.at, e.color)
      const player = store.players.get(e.by)
      if (player) {
        store.players.set(e.by, { ...player, score: e.score })
        scene.syncPlayers()
      }
      break
    }
  }
}
