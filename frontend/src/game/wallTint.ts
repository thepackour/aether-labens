import { Filter, GlProgram } from 'pixi.js'

/**
 * 벽 네온 선 색. 선은 흰색으로 그려 두고, 이 필터가 군데군데 무지개 빛을 얹는다.
 * 색은 월드 좌표에 붙어 있어 카메라가 움직여도 벽과 함께 움직이고,
 * 시간이 지나며 무지개 얼룩이 천천히 흐르고 색상도 그라데이션으로 바뀐다.
 */

const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vScreen;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    vScreen = position;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`

const fragment = `
in vec2 vTextureCoord;
in vec2 vScreen;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTime;
uniform vec2 uWorldOffset;
uniform float uScale;

float hash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

vec3 hsv2rgb(vec3 c) {
    vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
    return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

void main(void)
{
    vec4 src = texture(uTexture, vTextureCoord);
    // 화면 좌표 -> 월드 칸 좌표(1칸 = 32px)
    vec2 cell = (vScreen - uWorldOffset) / uScale / 32.0;
    float t = uTime * 0.001;

    // 대부분은 흰색, 군데군데만 무지개가 번진다
    float n = noise(cell * 0.11 + vec2(t * 0.05, -t * 0.03)) * 0.65
            + noise(cell * 0.27 - vec2(t * 0.04, t * 0.06)) * 0.35;
    float patch = smoothstep(0.56, 0.8, n);

    // 무지개 색은 공간을 따라 이어지고 시간에 따라 흘러간다
    float hue = fract(cell.x * 0.022 + cell.y * 0.015 + n * 0.35 + t * 0.045);
    vec3 rainbow = hsv2rgb(vec3(hue, 0.72, 1.0));
    vec3 tint = mix(vec3(1.0), rainbow, patch * 0.9);

    finalColor = vec4(src.rgb * tint, src.a);
}
`

export class WallTint {
  readonly filter = new Filter({
    glProgram: GlProgram.from({ vertex, fragment, name: 'wall-tint' }),
    resources: {
      wallTintUniforms: {
        uTime: { value: 0, type: 'f32' },
        uWorldOffset: { value: new Float32Array(2), type: 'vec2<f32>' },
        uScale: { value: 1, type: 'f32' },
      },
    },
  })

  update(time: number, worldX: number, worldY: number, scale: number) {
    const u = this.filter.resources.wallTintUniforms.uniforms
    u.uTime = time
    u.uWorldOffset[0] = worldX
    u.uWorldOffset[1] = worldY
    u.uScale = scale
  }
}
