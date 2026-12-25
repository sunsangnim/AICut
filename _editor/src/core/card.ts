// 도네카드: 카드 그림(overlay.card)과 그 위에 얹는 짤(overlay.card_of = 카드의 _id) 한 쌍
import type { Cfg } from './timeline'
export interface Card { name?: string; amount?: string; text?: string; mosaic?: boolean }
export const BACK = { sigma: 22, dim: 0.45 } // 카드가 떠 있는 동안 뒤 화면을 흐리고 어둡게
/** 짤을 칸 안에 비율대로 가득 */
export function inSlot([x0, y0, x1, y1]: number[], w: number, h: number) {
  const s = Math.min((x1 - x0) / (w || 1), (y1 - y0) / (h || 1)), W = Math.round(w * s)
  return { x: Math.round((x0 + x1 - W) / 2), y: Math.round((y0 + y1 - h * s) / 2), w: W }
}
/** 익명은 가릴 이름이 없다 */
export const hides = (name = '') => !!name.trim() && !/^익명(의 ?후원자)?$/.test(name.trim())
/** 저장할 카드. mosaic 은 기본과 다르게 고른 때만 남기고, 이름이 바뀌었는데 mosaic 이 그대로면 새 이름으로 다시 정한다 (옛 선택 때문에 새 이름이 드러나지 않게) */
export function tidy(card: Card, was?: Card): Card {
  const { mosaic: m, ...c } = card
  return m == null || m === hides(c.name) || (was && was.name !== c.name && was.mosaic === m) ? c : { ...c, mosaic: m }
}
const eq = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b)
/** AI가 새로 넣거나 고쳐서 그림을 다시 그려야 하는 카드: [컷 번호, overlay] */
export function stale(before: Cfg, after: Cfg): [number, any][] {
  const was = new Map(before.items.flatMap(i => (i.overlays ?? []).map((o: any) => [o._id, o])))
  return after.items.flatMap((i, n) => (i.overlays ?? []).filter((o: any) => o.card && (!o.img || o.meme || !eq((was.get(o._id) as any)?.card, o.card))).map((o: any) => [n, o] as [number, any]))
}
/** 카드를 옮기거나 줄이면 짤도 같이. d0·d1 = 시작과 끝이 움직인 초, move = 통째로 옮기는 중 */
export function moveKin(cfg: Cfg, id: string, d0: number, d1: number, move: boolean): Cfg {
  const r = (v: number) => Number(v.toFixed(4))
  const span = cfg.items.flatMap(i => i.overlays ?? []).find((o: any) => o._id === id)?.span // 카드가 다음 컷까지 이어지면 짤도
  const kin = ({ span: _, ...o }: any) => ({ ...o, ...(span ? { span } : {}), t: [r(o.t[0] + d0), r(o.t[1] + d1)], ...(o.video && (move || d0) ? { video_t0: r((o.video_t0 ?? 0) + d0) } : {}) })
  return { ...cfg, items: cfg.items.map(i => (i.overlays ?? []).some((o: any) => o.card_of === id) ? { ...i, overlays: i.overlays.map((o: any) => o.card_of === id ? kin(o) : o) } : i) }
}
export const dropKin = (cfg: Cfg, id: string): Cfg => ({ ...cfg, items: cfg.items.map(i => (i.overlays ?? []).some((o: any) => o.card_of === id) ? { ...i, overlays: i.overlays.filter((o: any) => o.card_of !== id) } : i) })

/** 카드 그림 안에서 후원 줄과 메시지 상자가 차지하는 높이 (py/card.py places 와 같은 비율). w = 화면에 놓인 카드 폭 */
export function parts(w: number, wide: boolean) {
  const k = w / (wide ? 1520 : 860)
  return { k, line: (wide ? 103 : 106) * k, text: 280 * k }
}
/** 고친 글로 바꾼 카드. 이름이 바뀌면 모자이크는 새 이름에 맞춰 다시 정한다 */
export function rewrite(old: Card, to: { name: string; amount: string; text: string }): Card {
  const name = to.name.trim() || '익명의 후원자', { mosaic, ...rest } = old
  return tidy({ ...rest, name, amount: to.amount.trim(), text: to.text.trim(), ...(mosaic != null && name === old.name ? { mosaic } : {}) })
}
/** 카드 그림의 세로/가로. 그림을 다 읽기 전에도 누를 자리를 맞게 잡는다 */
export const cardRatio = (card: Card, wide: boolean) => { const p = parts(1, wide); return p.line + (String(card.text ?? '').trim() ? p.text : 0) }
