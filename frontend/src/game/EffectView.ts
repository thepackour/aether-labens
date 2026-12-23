import { Container, Graphics } from 'pixi.js'

type Draw = (t: number) => void

/** 캐릭터 주변 이펙트. 모양은 한 번만 그리고 매 프레임 옮기고 흐리게만 한다. */
export class EffectView {
  readonly root = new Container()
  readonly update: Draw

  constructor(effect: number, color: number) {
    const make = [null, this.sparkle, this.ripple, this.aurora, this.comet][effect]
    this.update = make?.call(this, color) ?? (() => {})
  }

  private add(g: Graphics): Graphics {
    g.blendMode = 'add'
    return this.root.addChild(g)
  }

  private sparkle(color: number): Draw {
    const stars = Array.from({ length: 9 }, (_, i) => ({
      star: this.add(
        new Graphics()
          .poly([0, -6, 1.1, -1.1, 6, 0, 1.1, 1.1, 0, 6, -1.1, 1.1, -6, 0, -1.1, -1.1])
          .fill(i % 3 ? color : 0xffffff),
      ),
      offset: i * 0.37,
      seed: i * 2.4,
    }))
    return (t) => {
      for (const { star, offset, seed } of stars) {
        const life = t / 1500 + offset
        const turn = Math.floor(life)
        const glow = Math.sin((life - turn) * Math.PI)
        // 한 번 반짝일 때마다 자리를 옮긴다
        const angle = seed + turn * 2.399
        const radius = 19 + ((turn * 7 + seed * 5) % 15)
        star.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius)
        star.scale.set(0.35 + 0.65 * glow)
        star.alpha = glow ** 2
      }
    }
  }

  private ripple(color: number): Draw {
    const rings = [0, 1, 2].map(() =>
      this.add(
        new Graphics()
          .circle(0, 0, 30)
          .stroke({ width: 4, color, alpha: 0.25 })
          .circle(0, 0, 30)
          .stroke({ width: 1.4, color }),
      ),
    )
    return (t) =>
      rings.forEach((ring, i) => {
        const k = (t / 3000 + i / rings.length) % 1
        ring.scale.set(0.4 + 0.85 * k)
        ring.alpha = 0.75 * (1 - k) * Math.min(1, k * 6)
      })
  }

  private aurora(color: number): Draw {
    const petals = [color, 0x7ff3ff, 0xc77dff].map((c) => {
      const g = new Graphics()
      for (let i = 1; i <= 20; i++) g.ellipse(13, 0, 1.04 * i, 0.68 * i).fill({ color: c, alpha: 0.02 })
      return this.add(g)
    })
    return (t) =>
      petals.forEach((petal, i) => {
        petal.rotation = t * 0.0007 + (i * Math.PI * 2) / petals.length + 0.35 * Math.sin(t * 0.0011 + i)
        petal.scale.set(1.15 + 0.2 * Math.sin(t * 0.0016 + i * 2))
      })
  }

  private comet(color: number): Draw {
    const count = 16
    const dots = Array.from({ length: count }, (_, i) => {
      const k = 1 - i / count
      return this.add(
        new Graphics().circle(0, 0, 3.4 * k).fill(i ? { color, alpha: 0.6 * k * k } : { color: 0xffffff }),
      )
    })
    return (t) =>
      dots.forEach((dot, i) => {
        const a = t * 0.0019 - i * 0.085
        dot.position.set(Math.cos(a) * 33, Math.sin(a) * 33)
      })
  }
}
