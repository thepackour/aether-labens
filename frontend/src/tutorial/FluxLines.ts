import { Container, Filter, GlProgram, Sprite, Texture } from 'pixi.js'
import type { Backdrop, CameraFrame } from '../game/GameScene'

/**
 * 맵을 확장하면 열리는 벽 없는 공간의 배경. 자성 유체처럼 일렁이는 가는 빛의 선이 흐르고,
 * 캐릭터가 자석이 되어 가까운 선을 드러내고 휘감는다.
 * 느낌은 Vue Bits 의 Flux Lines(calm, #ffffff·#d9d7ff·#e1bcff)를 참고했고, 셰이더는 새로 썼다.
 */

// dFdx 를 쓰려면 GLSL 3.00 이어야 한다
const vertex = `#version 300 es
in vec2 aPosition;
out vec2 vScreen;

uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    vScreen = position;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
}
`

const fragment = `#version 300 es
in vec2 vScreen;
out vec4 finalColor;

uniform float uTime;
uniform vec2 uOrigin;
uniform float uCell;
uniform vec2 uMe;
uniform float uEdge;
uniform float uReveal;

const float SPEED = 0.25;
const float TURBULENCE = 0.85;
const float GLOW = 1.6;
const float LINE_WIDTH = 1.7;
const float MAGNET = 1.85;
const float MAGNET_RADIUS = 4.6;

float hash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fluid(vec2 p, float t) {
    p.y -= t * 0.5;
    vec2 warp = vec2(noise(p * 0.9 + vec2(t * 0.35, 4.7)), noise(p * 0.9 + vec2(9.2, -t * 0.3))) - 0.5;
    p += warp * 2.2 * TURBULENCE;
    return noise(p + vec2(0.0, t * 0.2)) * 0.72 + noise(p * 2.1 - vec2(t * 0.25, 0.0)) * 0.28;
}

void main(void)
{
    vec2 cell = (vScreen - uOrigin) / uCell;
    float inside = smoothstep(uEdge - 0.5, uEdge + 2.5, cell.x) * uReveal;
    if (inside <= 0.0) {
        finalColor = vec4(0.0);
        return;
    }
    float t = uTime * 0.001 * SPEED;

    // 캐릭터 둘레의 선은 소용돌이처럼 휜다
    vec2 toMe = cell - uMe;
    float pull = exp(-dot(toMe, toMe) / (MAGNET_RADIUS * MAGNET_RADIUS));
    float angle = pull * MAGNET * 0.9;
    float c = cos(angle);
    float s = sin(angle);
    vec2 p = (uMe + mat2(c, s, -s, c) * toMe) * 0.21;

    float f = fluid(p, t);
    float level = f - 0.5;
    // 화면 픽셀로 잰, 가장 가까운 선까지의 거리
    float d = abs(level) / max(length(vec2(dFdx(f), dFdy(f))), 1e-5);
    float core = 1.0 - smoothstep(LINE_WIDTH * 0.35, LINE_WIDTH, d);
    // 빛은 선의 한쪽으로만 번진다
    float rim = pow(max(0.0, 1.0 - abs(level) / 0.055), 2.5) * step(0.0, level);

    float shimmer = smoothstep(0.42, 0.78, noise(p * 1.3 + vec2(-t * 0.6, 17.0)));
    float strength = clamp(shimmer * 0.75 + pull * MAGNET * 0.6, 0.0, 1.2);

    float hue = noise(p * 0.7 + vec2(31.0, t * 0.4)) * 2.0;
    vec3 color = mix(mix(vec3(1.0), vec3(0.851, 0.843, 1.0), min(hue, 1.0)), vec3(0.882, 0.737, 1.0), max(hue - 1.0, 0.0));
    float light = (core * 0.62 + rim * 0.26) * strength * GLOW * inside;
    finalColor = vec4(color * min(light, 1.0), 0.0); // 알파 0: 뒤의 별빛 위에 빛만 더한다
}
`

const REVEAL_MS = 1400

export class FluxLines implements Backdrop {
  readonly root = new Container()
  private readonly screen = new Sprite(Texture.WHITE)
  private readonly filter = new Filter({
    glProgram: GlProgram.from({ vertex, fragment, name: 'flux-lines' }),
    resources: {
      fluxUniforms: {
        uTime: { value: 0, type: 'f32' },
        uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' },
        uCell: { value: 32, type: 'f32' },
        uMe: { value: new Float32Array(2), type: 'vec2<f32>' },
        uEdge: { value: 0, type: 'f32' },
        uReveal: { value: 0, type: 'f32' },
      },
    },
  })
  private openedAt: number | null = null

  /** edge: 공간이 시작되는 열 */
  constructor(edge: number) {
    this.filter.resources.fluxUniforms.uniforms.uEdge = edge
    this.screen.filters = [this.filter]
    this.root.addChild(this.screen)
  }

  update(time: number, camera: CameraFrame) {
    this.openedAt ??= time
    this.screen.setSize(camera.width, camera.height)
    const u = this.filter.resources.fluxUniforms.uniforms
    u.uTime = time
    u.uOrigin[0] = camera.x
    u.uOrigin[1] = camera.y
    u.uCell = camera.cell
    u.uMe[0] = camera.center.x + 0.5
    u.uMe[1] = camera.center.y + 0.5
    u.uReveal = Math.min(1, (time - this.openedAt) / REVEAL_MS)
  }
}
