/** 클수록 처음이 더 빠르고 더 급하게 느려진다 */
const SHARPNESS = 100

/**
 * 벽 없는 공간으로 나갈 때의 움직임. 속도가 1/x 모양이라 순간이동처럼 튀어 나갔다가 급히 느려지고,
 * 0 이 되지는 않아 끝까지 조금씩 떠간다. 거리는 속도 1/(1 + SHARPNESS·k) 를 적분한 로그다.
 */
export const exitEase = (k: number): number => Math.log1p(SHARPNESS * k) / Math.log1p(SHARPNESS)
