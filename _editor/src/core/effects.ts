/** 자막 효과 모음(내 효과). 파일로 주고받을 수 있어서, 읽을 때 아는 값만 안전한 범위로 받는다. */
type Rule = 'on' | 'text' | [min: number, max: number]
const RULES: Record<string, Rule> = {
  yellow: 'on', pop: 'on', warp: 'on', underline: 'on', settle: 'on',
  shake: 'on', shake_amp: [0, 200], shake_step: [0.02, 5], shake_rot: [0, 90], shake_smooth: 'on', shake_letters: 'on',
  꼬물꼬물: 'on', boil: 'on', boil_amp: [0, 1], boil_block: [0, 1], boil_rot: [0, 90], boil_hold: [0.03, 5],
  wave: 'on', wave_amp: [0, 200], wave_period: [0.1, 10], wave_phase: [-10, 10], wave_rot: [0, 90], wave_dx: [0, 200],
  size: [10, 600], font: 'text',
}
export type Look = Record<string, any>
export interface Effect { name: string; look: Look }
export const limit = (k: string, v: number) => { const r = RULES[k]; return Array.isArray(r) ? Math.min(Math.max(v, r[0]), r[1]) : v }
const HEX = /^[0-9a-f]{6}$/i
export function cleanLook(v: any): Look {
  const out: Look = {}
  if (!v || typeof v !== 'object') return out
  for (const [k, r] of Object.entries(RULES)) {
    const x = v[k]
    if (r === 'on' ? x === true : r === 'text' ? typeof x === 'string' && x.trim() && x.length < 100 : typeof x === 'number' && Number.isFinite(x)) out[k] = r === 'text' ? x.trim() : typeof x === 'number' ? limit(k, x) : x
  }
  if (v.ring === true) out.ring = true
  else if (v.ring && typeof v.ring === 'object') { const c = Object.fromEntries(['fill', 'ring'].filter(k => HEX.test(v.ring[k])).map(k => [k, v.ring[k]])); out.ring = Object.keys(c).length ? c : true }
  return out
}
const plain = (t: string) => t.replaceAll('*', ''), gold = (t: string) => plain(t).split('\\N').map(l => l && `*${l}*`).join('\\N')
/** 자막에서 모습만 (글, 시각, 자리는 빼고) */
export const lookOf = (c: any): Look => cleanLook({ ...c, yellow: c.text && c.text === gold(c.text) })
/** 자막에 씌울 바뀔 값. 앞에 있던 효과는 걷어 낸다. */
export const wear = (c: any, look: Look) => {
  const { yellow, ...rest } = cleanLook(look), off = Object.fromEntries([...Object.keys(RULES), 'ring'].filter(k => k !== 'yellow').map(k => [k, undefined]))
  return { ...off, ...rest, text: yellow ? gold(c.text) : c.text === gold(c.text) ? plain(c.text) : c.text }
}
const flat = (l: Look) => JSON.stringify(Object.entries(l).sort(([a], [b]) => a < b ? -1 : 1))
export const wears = (c: any, look: Look) => flat(lookOf(c)) === flat(cleanLook(look))
export function readEffect(v: any): Effect {
  const look = cleanLook(v?.look), name = typeof v?.name === 'string' ? v.name.trim().slice(0, 40) : ''
  if (!name || !Object.keys(look).length) throw new Error('AICut 효과 파일이 아니에요')
  return { name, look }
}

/** AI 안내문에 넣을 글꼴 이름. 받은 글꼴의 이름에 지시문이 숨어 있을 수 있어서 평범한 이름만 짧게 남긴다. */
export const plainNames = (l: string[]) => JSON.stringify(l.filter(n => /^[\p{L}\p{M}\p{N} ._()+-]{1,64}$/u.test(n) && n.trim().split(/\s+/).length <= 6))

/** '자막 효과' 폴더의 예시 영상 → 그 효과. 이름으로 알아본다. look 이 없으면 한 번에 입힐 수 없는 효과 */
const SAMPLES: [RegExp, string, Look | null][] = [[/뒤틀/, '뒤틀기', { warp: true }], [/흔들/, '흔들림', { shake: true }], [/꼬물/, '꼬물꼬물', { 꼬물꼬물: true }], [/웨이브|출렁/, '웨이브', { wave: true }], [/톡|커짐/, '톡 커짐', { pop: true }], [/테두리/, '파랑 테두리', { ring: true }], [/점프/, '글자 점프', null]]
export function sampleOf(path: string): { name: string; look: Look | null } | null {
  const [file = '', dir = ''] = path.normalize('NFC').split(/[\\/]/).reverse()
  if (!/^자막 ?효과$/.test(dir) || !/\.(mp4|mov|webm|mkv|m4v|gif)$/i.test(file)) return null
  const s = SAMPLES.find(([r]) => r.test(file)); return s ? { name: s[1], look: s[2] } : null
}
