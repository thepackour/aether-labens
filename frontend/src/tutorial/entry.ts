/** 튜토리얼에 들어갈지 정한다. 게임 본체에 들어가므로 튜토리얼 코드를 끌어오지 않는다. */
export const TUTORIAL_PATH = '/tutorial'
const KEY = 'aether-labens.tutorial'

export const isTutorialPath = (path: string): boolean => path.replace(/\/+$/, '') === TUTORIAL_PATH

export const tutorialStore = {
  /** 새 플레이어를 만들었다. 이 기기에서 이미 끝낸 적이 있으면 false */
  start(): boolean {
    if (localStorage.getItem(KEY) === 'done') return false
    localStorage.setItem(KEY, 'pending')
    return true
  },
  pending: (): boolean => localStorage.getItem(KEY) === 'pending',
  finish: () => localStorage.setItem(KEY, 'done'),
}
