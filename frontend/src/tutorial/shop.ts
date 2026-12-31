import { ApiError, type ShopApi } from '../api/client'
import type { MyPlayer, ShopData } from '../api/types'
import { atomOf } from '../game/atom'
import { ITEMS } from '../shop/items'

/** 가격은 백엔드 internal/shop/catalog.go 의 첫 가격과 맞춘다 */
const PRICES: Record<string, number> = {
  proton: 10,
  neutron: 5,
  electron: 30,
  radio: 100,
  microwave: 90,
  infrared: 25,
  visible: 8,
  ultraviolet: 45,
  xray: 80,
  gamma: 50,
}

/** 양성자와 중성자는 살 때마다 이만큼 곱해진다(백엔드 internal/player/atom.go) */
const PARTICLE_GROWTH = 1.3
const particlePrice = (id: string, bought: number) => Math.round(PRICES[id] * PARTICLE_GROWTH ** bought)

/** 헬륨까지 필요한 양성자와 중성자 */
export const NEEDED = { proton: 1, neutron: atomOf(2).neutrons - atomOf(1).neutrons } as const
export const DARK_ENERGY_PRICE = 20
/** 클러스터에서 나오는 결정 수. 본 게임(8~16개)의 가운데 값이다 */
export const CLUSTER_YIELD = 12

/** 헬륨까지 필요한 입자를 다 사는 값 */
export const FUSION_COST = Object.entries(NEEDED).reduce((sum, [id, count]) => {
  for (let i = 0; i < count; i++) sum += particlePrice(id, i)
  return sum
}, 0)

/** 상점이 바꾸는 플레이어 상태. 게임이 들고 있다. */
export interface Wallet {
  get(): MyPlayer
  set(me: MyPlayer): void
}

/** 서버 없이 튜토리얼에서만 쓰는 상점. 배우는 상품만 팔아 결정이 모자라 막히는 일이 없게 한다. */
export class TutorialShop implements ShopApi {
  readonly owned = { proton: 0, neutron: 0 }
  expanded = false

  constructor(
    private readonly wallet: Wallet,
    private readonly on: { fused: () => void; expanded: () => void },
  ) {}

  /** 아직 덜 산 입자 */
  get missing(): ('proton' | 'neutron')[] {
    if (this.wallet.get().element > 1) return []
    return (['proton', 'neutron'] as const).filter((id) => this.owned[id] < NEEDED[id])
  }

  async shop(): Promise<ShopData> {
    const me = this.wallet.get()
    return {
      me,
      offers: ITEMS.filter((i) => PRICES[i.id]).map(({ id }) => {
        const particle = id === 'proton' || id === 'neutron'
        const owned = particle ? this.owned[id] : 0
        const max = particle ? NEEDED[id] : id === 'electron' ? me.element : null
        return { id, price: particlePrice(id, owned), owned, max, onSale: true }
      }),
      // 나 말고 두 사람이 이미 보탠 모금함
      expansion: {
        price: DARK_ENERGY_PRICE,
        funded: this.expanded ? 3 : 2,
        goal: 3,
        joined: this.expanded,
        needsGoogle: false,
        widthChunks: 2,
        heightChunks: 1,
        nextWidthChunks: 3,
        nextHeightChunks: 1,
      },
    }
  }

  async buy(item: string): Promise<ShopData> {
    if (item === 'darkenergy' && !this.expanded) {
      this.pay(DARK_ENERGY_PRICE)
      this.expanded = true
      this.on.expanded()
      return this.shop()
    }
    const id = this.missing.find((m) => m === item)
    if (!id) throw new ApiError(400, 'TUTORIAL', '튜토리얼에서는 살 수 없습니다.')
    this.pay(particlePrice(id, this.owned[id]))
    this.owned[id]++
    return this.shop()
  }

  async fuse(): Promise<ShopData> {
    if (this.missing.length || this.wallet.get().element > 1) {
      throw new ApiError(400, 'TUTORIAL', '입자가 모자랍니다.')
    }
    this.wallet.set({ ...this.wallet.get(), element: 2 })
    this.owned.proton = this.owned.neutron = 0
    this.on.fused()
    return this.shop()
  }

  private pay(price: number) {
    const me = this.wallet.get()
    if (me.crystals < price) throw new ApiError(400, 'TUTORIAL', '에테르 결정이 모자랍니다.')
    this.wallet.set({ ...me, crystals: me.crystals - price })
  }
}
