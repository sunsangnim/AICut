// 완성본 시각 ↔ 소스 시각. 엔진(compose_short.py)의 resolve()·out_time() 과 같은 계산이다.
export type Cfg = Record<string, any> & { items: any[] }
export interface Placed { n: number; a: number; b: number; d: number; lead: number; tail: number; gap: number; dd: number; off: number }

const num = (v: any) => Number(v ?? 0)
export const round = (v: number, p = 3) => Number(v.toFixed(p))
const clone = <T>(v: T): T => structuredClone(v)

export function layout(cfg: Cfg, fps: number[] | number = 60): Placed[] {
  let total = 0
  return cfg.items.map((it, n) => {
    const f = Array.isArray(fps) ? (fps[n] ?? 60) : fps
    const a = Math.round(num(it.in) * f) / f, b = Math.round(num(it.out) * f) / f
    const lead = num(it.lead), tail = num(it.tail), d = b - a
    const xf = n ? num(it.xfade) : 0, gap = xf ? 0 : Math.round(num(it.gap) * f) / f // gap: 앞을 비워 둔 시간 (검은 화면)
    total += gap - xf
    const p = { n, a, b, d, lead, tail, gap, dd: d + lead + tail, off: total }
    total += p.dd
    return p
  })
}
export const totalOf = (p: Placed[]) => (p.length ? p[p.length - 1].off + p[p.length - 1].dd : 0)

export function outTime(p: Placed[], item: number, t: number) {
  const i = p[item]
  return i.off + i.lead + Math.min(Math.max(t, i.a - i.lead), i.b + i.tail) - i.a
}
/** 완성본 시각 T 가 있는 컷과 그 소스 시각 */
export function srcTime(p: Placed[], T: number) {
  let k = 0
  for (const i of p) if (T >= i.off - 1e-6) k = i.n
  const i = p[k]
  return { item: k, t: round(Math.min(Math.max(T - i.off - i.lead + i.a, i.a - i.lead), i.b + i.tail), 4) }
}

const ANCHORED = ['captions', 'comments', 'sfx', '_stamps'] // 컷 번호 + 소스 시각으로 적는 목록
const ABSOLUTE = ['sfx', 'vfx'] // 완성본 시각 at 으로 적는 목록
const label = (x: any) => x.text ?? String(x.src ?? '').split(/[\\/]/).pop() ?? '항목'

/** 컷이 바뀌기 전 at 이 가리키던 장면을 새 배치에서 찾아 at 을 옮긴다. map: 옛 (컷, 소스 시각) → 새 컷 번호 (잘려 나갔으면 -1) */
function follow(before: Cfg, after: Cfg, map: (item: number, t: number) => number, lost: string[]) {
  const p0 = layout(before), p1 = layout(after)
  for (const key of ABSOLUTE) for (const x of after[key] ?? []) {
    if (x.at == null) continue
    if (x.at > totalOf(p0)) { x.at = round(x.at + totalOf(p1) - totalOf(p0)); continue }
    const s = srcTime(p0, x.at), n = map(s.item, s.t)
    if (n >= 0 && s.t >= p1[n].a - p1[n].lead - 1e-3 && s.t <= p1[n].b + p1[n].tail + 1e-3) {
      const o = p0[s.item]
      x.at = Math.max(round(outTime(p1, n, s.t) + (x.at - outTime(p0, o.n, s.t))), 0)
    } else { x._lost = true; lost.push(label(x)) }
  }
  // 글자 점프(jump)는 자막 안에 완성본 시각으로 적혀 있다 → 자막이 옮겨진 만큼 같이 옮긴다
  const was = new Map((before.captions ?? []).map((c: any) => [c._id, c]))
  for (const c of after.captions ?? []) {
    const o: any = was.get(c._id)
    if (!c.jump || !o || !p1[c.item]) continue
    const by = outTime(p1, c.item, c.s) - outTime(p0, o.item, o.s)
    for (const j of c.jump) j.t = round(j.t + by)
  }
}

export function splitAt(cfg: Cfg, T: number): Cfg {
  const { item, t } = srcTime(layout(cfg), T), it = cfg.items[item]
  if (!it || t <= num(it.in) + 0.02 || t >= num(it.out) - 0.02) return cfg
  const c = clone(cfg), L = c.items[item], R = clone(it)
  delete R._id
  L.out = t; R.in = t
  for (const k of ['fade_out', 'afade_out', 'fade_out_color', 'blur_out', 'tail']) delete L[k]
  for (const k of ['fade_in', 'afade_in', 'fade_in_color', 'blur_in', 'lead', 'xfade', 'gap']) delete R[k]
  if (it.blur_out && it.blur_out.t < t) { L.blur_out = it.blur_out; }
  if (it.overlays) {
    L.overlays = L.overlays.filter((o: any) => o.t[0] < t)
    R.overlays = R.overlays.filter((o: any) => o.t[1] > t)
    for (const o of R.overlays) if (o.t[0] < t) delete o._id
  }
  c.items.splice(item + 1, 0, R)
  for (const key of ANCHORED) for (const x of c[key] ?? []) {
    if (x.item == null) continue
    if (x.item > item || (x.item === item && (x.s ?? x.t) >= t)) x.item++
  }
  return c
}

export function trimItem(cfg: Cfg, i: number, a: number, b: number): { cfg: Cfg; lost: string[] } {
  const c = clone(cfg), lost: string[] = []
  const it = c.items[i], next = c.items[i + 1], was = cfg.items[i]
  const gap = (x: any, by: number) => { const g = round(Math.max(num(x.gap) + by, 0), 4); if (g > 0.01) x.gap = g; else delete x.gap }
  it.in = round(a); it.out = round(b)
  // 줄인 만큼 빈 곳으로 남겨서 다른 컷이 움직이지 않게 한다. 늘리면 빈 곳부터 쓴다. 겹쳐 전환하는 자리는 붙어 있어야 해서 전처럼 당긴다
  if (!(i && num(it.xfade))) gap(it, it.in - num(was.in))
  if (next && !num(next.xfade)) gap(next, num(was.out) - it.out)
  follow(cfg, c, n => n, lost)
  return { cfg: c, lost }
}

/** 컷 앞의 빈 곳을 없애고 앞으로 붙인다 */
export function closeGap(cfg: Cfg, i: number): Cfg { const c = clone(cfg); delete c.items[i].gap; follow(cfg, c, n => n, []); return c }

/** 컷을 지운다. 그 컷의 자막·말풍선은 같이 없어지고 lost 로 알려 준다. 완성본 시각 효과음은 지우지 않고 _lost 로 표시한다. */
export function removeItem(cfg: Cfg, i: number): { cfg: Cfg; lost: string[] } {
  const c = clone(cfg), lost: string[] = []
  c.items.splice(i, 1)
  for (const key of ANCHORED) if (c[key]) {
    c[key] = c[key].filter((x: any) => {
      if (x.item !== i) return true
      if (key !== '_stamps') lost.push(label(x))
      return false
    })
    for (const x of c[key]) if (x.item > i) x.item--
  }
  if (c.items.length) follow(cfg, c, n => (n === i ? -1 : n > i ? n - 1 : n), lost)
  return { cfg: c, lost }
}
