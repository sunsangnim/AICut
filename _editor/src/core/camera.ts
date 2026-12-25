// 구도: 원본 화면에서 완성본에 보일 네모(큰 화면)와, 따로 잘라 얹는 네모(장면 캡처의 작은 화면)
export type View = [number, number, number] // 원본에서 가운데 x, 가운데 y, 보이는 폭 (px)
export interface Cam { crop: [number, number, number, number]; x: number; y: number; w: number; feather?: number }
export interface Cell { W: number; band: number; vh: number } // 완성본에서 영상이 들어가는 칸
export const cellOf = (cfg: any): Cell => { const [W, H] = cfg.size ?? [1080, 1920], band = cfg.title_band ?? 300; return { W, band, vh: cfg.video_h ?? H - band } }
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b)), r1 = (n: number) => Math.round(n * 10) / 10, even = (n: number) => Math.round(n / 2) * 2
export const widest = (c: Cell, sw: number, sh: number) => Math.min(sw, sh * c.W / c.vh)
/** 원본 밖으로 나가지 않게 */
export function fitView([x, y, w]: View, c: Cell, sw: number, sh: number): View {
  const s = clamp(w, sw * 0.08, widest(c, sw, sh)), h = s * c.vh / c.W
  return [r1(clamp(x, s / 2, sw - s / 2)), r1(clamp(y, h / 2, sh - h / 2)), r1(s)]
}
/** 소스 시각 t 에 보이는 구도. 카메라가 움직이는 컷이면 그때 향하는 곳 */
export function viewAt(it: any, t: number, c: Cell, sw: number, sh: number): View {
  if (it.views) return ((it.views.moves ?? []).filter((m: any) => m[0] <= t).at(-1)?.[2] ?? it.views.base) as View
  const [y0, y1] = it.crop_y ?? [0, sh], w = Math.min(sw, (y1 - y0) * c.W / c.vh), f = (it.focus_moves ?? []).filter((m: any) => m[0] <= t).at(-1)?.[2] ?? it.focus_x ?? 0.5
  return fitView([f * sw, (y0 + y1) / 2, w], c, sw, sh)
}
/** 그 구도로 바꾸는 값. 움직이는 컷은 시각 t 에 해당하는 구도만 바꾼다 */
export function setView(it: any, v: View, t: number, c: Cell, sw: number, sh: number): any {
  const same = { layout: 'fill', track: false, crop_y: undefined, focus_moves: undefined }
  const moves = it.views?.moves ?? (it.focus_moves ?? []).map(([a, b]: number[]) => [a, b, viewAt(it, a, c, sw, sh)])
  if (moves.length) {
    const n = moves.findLastIndex((m: any) => m[0] <= t), base = it.views?.base ?? viewAt(it, -Infinity, c, sw, sh)
    return { ...same, views: { ...it.views, base: n < 0 ? v : base, moves: moves.map((m: any, k: number) => k === n ? [m[0], m[1], v] : m) } }
  }
  // 원본 높이를 다 쓰면 가로 위치만 적는다 (옆 칸의 "가로 위치" 막대로도 계속 고칠 수 있게)
  if (v[2] >= widest(c, sw, sh) - 1 && widest(c, sw, sh) < sw - 1) return { ...same, focus_x: Math.round(v[0] / sw * 1e4) / 1e4, views: undefined }
  return { ...same, focus_x: Math.round(v[0] / sw * 1e4) / 1e4, views: { base: v } }
}
export const camH = (m: Cam) => even(m.w * m.crop[3] / m.crop[2])
/** 처음 자리: 원본 오른쪽 아래를 잘라 영상 칸 오른쪽 아래 모서리에 */
export function newCam(c: Cell, sw: number, sh: number, rate: number[] = [0.701, 0.42, 0.257, 0.58]): Cam {
  const crop = fitCrop([rate[0] * sw, rate[1] * sh, rate[2] * sw, rate[3] * sh], sw, sh), w = even(Math.min(c.W * 0.448, c.vh * 0.51 * crop[2] / crop[3])), m: Cam = { crop, x: 0, y: 0, w, feather: Math.round(sh * 0.065) }
  return fitCam({ ...m, x: c.W, y: 1e5 }, c)
}
export function fitCrop([x, y, w, h]: number[], sw: number, sh: number): Cam['crop'] {
  const W = even(clamp(w, 40, sw)), H = even(clamp(h, 40, sh))
  return [Math.floor(clamp(x, 0, sw - W) / 2) * 2, Math.floor(clamp(y, 0, sh - H) / 2) * 2, W, H]
}
/** 영상 칸 밖으로 나가지 않게 */
export function fitCam(m: Cam, c: Cell): Cam {
  const w = even(clamp(m.w, 60, Math.min(c.W, c.vh * m.crop[2] / m.crop[3]) - 1)), h = camH({ ...m, w })
  return { ...m, w, x: even(clamp(m.x, 0, c.W - w)), y: even(clamp(m.y, c.band, c.band + c.vh - h)) }
}
/** 잘라 올 곳이나 폭이 바뀌어도 화면에서 붙어 있던 오른쪽 아래 모서리는 그대로 */
export function keepCorner(old: Cam, m: Cam, c: Cell): Cam {
  const n = fitCam(m, c)
  return fitCam({ ...n, x: old.x + old.w - n.w, y: old.y + camH(old) - camH(n) }, c)
}
