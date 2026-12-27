import { describe, expect, it, vi } from 'vitest'
import type { MyPlayer } from '../api/types'
import { DARK_ENERGY_PRICE, FUSION_COST, TutorialShop } from './shop'

function open(crystals: number) {
  let me = { crystals, score: 5, element: 1 } as MyPlayer
  const on = { fused: vi.fn(), expanded: vi.fn() }
  return { shop: new TutorialShop({ get: () => me, set: (next) => (me = next) }, on), on, me: () => me }
}

describe('튜토리얼 상점', () => {
  it('필요한 입자를 사서 핵융합하면 헬륨이 된다', async () => {
    const { shop, on, me } = open(FUSION_COST)
    await expect(shop.fuse()).rejects.toThrow()
    for (const id of ['proton', 'neutron', 'neutron']) await shop.buy(id)
    expect(shop.missing).toEqual([])
    await shop.fuse()
    expect(me()).toMatchObject({ element: 2, crystals: 0 })
    expect(on.fused).toHaveBeenCalledOnce()
  })

  it('배우지 않는 상품은 팔지 않아 결정이 모자라지 않는다', async () => {
    const { shop, me } = open(200)
    await expect(shop.buy('radio')).rejects.toThrow()
    expect(me().crystals).toBe(200)
  })

  it('암흑 에너지를 하나 보태면 모금함이 2/3 에서 3/3 이 된다', async () => {
    const { shop, on } = open(DARK_ENERGY_PRICE)
    expect((await shop.shop()).expansion).toMatchObject({ funded: 2, goal: 3 })
    expect((await shop.buy('darkenergy')).expansion).toMatchObject({ funded: 3, joined: true })
    expect(on.expanded).toHaveBeenCalledOnce()
  })
})
