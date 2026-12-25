// 썸네일 같은 이미지 한 장: 아래에서 위로 쌓이는 레이어들. 좌표는 완성본 픽셀, x·y 는 레이어 가운데.
import { ensureIds, merge3 } from './merge'
export interface Layer { _id: string; type: 'image' | 'text'; x: number; y: number; [k: string]: any }
export interface Doc { size: [number, number]; bg: string; layers: Layer[]; [k: string]: any }
export type Crop = [number, number, number, number] // 잘라 낸 비율: 왼쪽, 위, 오른쪽, 아래

// 영상 편집본의 합치기를 그대로 쓴다 (레이어를 컷 자리에 넣어서)
const wrap = ({ layers, ...r }: Doc) => ({ ...r, items: layers }) as any
const unwrap = ({ items, ...r }: any): Doc => ({ ...r, layers: items })
export const imageIds = (d: Doc) => unwrap(ensureIds(wrap(d)))
export function mergeDoc(base: Doc, mine: Doc, theirs: Doc) { const r = merge3(wrap(base), wrap(mine), wrap(theirs)); return { doc: unwrap(r.cfg), conflicts: r.conflicts } }
export const isDoc = (d: any) => Array.isArray(d?.size) && d.size.every((n: any) => n >= 16 && n <= 8000) && Array.isArray(d.layers)
  && d.layers.every((l: any) => l && Number.isFinite(l.x) && Number.isFinite(l.y) && (l.type === 'text' ? typeof l.text === 'string' && l.size > 0 : l.type === 'image' && typeof l.img === 'string' && l.w > 0))

export const cropOf = (l: Layer): Crop => l.crop ?? [0, 0, 0, 0]
export function imageHeight(l: Layer, nw: number, nh: number) { const [a, b, c, d] = cropOf(l); return l.w * (nh * (1 - b - d)) / (nw * (1 - a - c)) }

const turn = (x: number, y: number, deg: number): [number, number] => { const a = deg * Math.PI / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] }
/** 화면에서 움직인 만큼을 레이어가 돌아간 방향 기준으로 */
export const toLocal = (dx: number, dy: number, rot = 0) => turn(dx, dy, -rot)
/** 변을 끌어 자르기. d 는 그 변이 안쪽(+)·바깥쪽(-)으로 움직인 완성본 픽셀. 반대쪽 변은 제자리에 있다. */
export function cropEdge(l: Layer, side: 0 | 1 | 2 | 3, d: number, nw: number, nh: number): Partial<Layer> {
  const c = [...cropOf(l)] as Crop, k = l.w / (nw * (1 - c[0] - c[2])), full = side % 2 ? nh * k : nw * k // 안 잘랐을 때의 길이
  const s = l.flip && side % 2 === 0 ? (2 - side) as 0 | 2 : side // 뒤집혀 있으면 보이는 왼쪽이 그림의 오른쪽
  const was = c[s], next = Math.min(Math.max(was + d / full, 0), 1 - c[(s + 2) % 4] - 0.02)
  c[s] = next
  const moved = (next - was) * full * (side < 2 ? 1 : -1) / 2, [x, y] = side % 2 ? turn(0, moved, l.rot ?? 0) : turn(moved, 0, l.rot ?? 0)
  return { crop: c, w: nw * k * (1 - c[0] - c[2]), x: l.x + x, y: l.y + y }
}
/** *별표* 로 감싼 곳을 강조색으로. 줄마다 [글, 강조] 조각들 */
export function runs(text: string): [string, boolean][][] {
  let on = false
  return text.split('\n').map(line => line.split('*').flatMap((s, i) => { if (i) on = !on; return s ? [[s, on] as [string, boolean]] : [] }))
}
/** 가운데에 오도록 붙인다. 붙었으면 두 번째 값이 true */
export const snap = (v: number, to: number, near: number): [number, boolean] => Math.abs(v - to) < near ? [to, true] : [Math.round(v), false]
