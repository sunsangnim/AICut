import type { Cfg } from './timeline'

const LISTS = ['items', 'captions', 'sfx', 'vfx', 'comments', '_stamps']
const newId = () => Math.random().toString(36).slice(2, 10)
const eq = (a: any, b: any): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const k = Object.keys(a)
  return k.length === Object.keys(b).length && k.every(x => x in b && eq(a[x], b[x]))
}
export { eq as same }

/** 항목마다 _id 를 붙인다 (AI 수정 합치기용. 엔진은 안 쓴다). 겹치는 _id 는 새로 뽑는다. */
export function ensureIds(cfg: Cfg): Cfg {
  const c = structuredClone(cfg), seen = new Set<string>()
  const fix = (x: any) => { if (!x._id || seen.has(x._id)) x._id = newId(); seen.add(x._id) }
  for (const k of LISTS) for (const x of c[k] ?? []) { fix(x); if (k === 'items') (x.overlays ?? []).forEach(fix) }
  return c
}
export function stripIds(cfg: any): any {
  if (Array.isArray(cfg)) return cfg.map(stripIds)
  if (cfg && typeof cfg === 'object') return Object.fromEntries(Object.entries(cfg).filter(([k]) => k !== '_id').map(([k, v]) => [k, stripIds(v)]))
  return cfg
}

/** base 에서 갈라진 mine(사용자)과 theirs(AI)를 합친다. 같은 값을 둘 다 바꿨으면 mine 을 남긴다. */
export function merge3(base: Cfg, mine: Cfg, theirs: Cfg): { cfg: Cfg; conflicts: string[] } {
  const conflicts: string[] = []
  const name = (x: any) => x?.text ?? x?.src ?? x?.video ?? x?.img ?? '항목'
  // 컷 번호(item)는 목록 순서에 따라 바뀌므로 합치는 동안은 컷의 _id 로 가리킨다
  const pin = (c: Cfg) => {
    const r = structuredClone(c)
    for (const k of LISTS.slice(1)) for (const x of r[k] ?? []) if (x.item != null) x.item = r.items[x.item]?._id ?? null
    return r
  }
  const obj = (b: any, m: any, t: any, path: string): any => {
    const r: any = {}
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      const v = val(b?.[k], m[k], t[k], k, path)
      if (v !== undefined) r[k] = v
    }
    return r
  }
  const val = (b: any, m: any, t: any, key: string, path: string): any => {
    if (eq(m, t) || eq(b, t)) return m
    if (eq(b, m)) return t
    if ((LISTS.includes(key) || key === 'overlays') && Array.isArray(m ?? []) && Array.isArray(t ?? [])) return list(b ?? [], m ?? [], t ?? [])
    if ([m, t].every(x => x && typeof x === 'object' && !Array.isArray(x))) return obj(b, m, t, path)
    conflicts.push(`${path} · ${key}`.replace(/^ · /, ''))
    return m
  }
  const list = (b: any[], m: any[], t: any[]): any[] => {
    const by = (l: any[]) => new Map(l.map(x => [x._id, x])), B = by(b), M = by(m), T = by(t)
    const out: any[] = []
    // 순서는 AI 가 바꿨으면 AI 순서, 아니면 내 순서
    const common = (l: any[]) => l.map(x => x._id).filter(id => B.has(id) && M.has(id) && T.has(id))
    const lead = eq(common(b), common(t)) ? m : t, other = lead === m ? t : m
    const take = (id: string) => {
      const x = B.get(id), y = M.get(id), z = T.get(id)
      if (y && z) return obj(x, y, z, name(y))
      if (!x) return y ?? z
      const left = y ?? z
      if (eq(left, x)) return null // 한쪽이 지웠고 다른 쪽은 안 건드림
      conflicts.push(`${name(x)} · ${y ? 'AI가 지웠지만 직접 고친 내용이 있어 남김' : '직접 지운 항목이라 AI 수정은 버림'}`)
      return y ?? null
    }
    for (const x of lead) { const r = take(x._id); if (r) out.push(r) }
    other.forEach((x, i) => {
      if (lead.some(y => y._id === x._id)) return
      const r = take(x._id); if (!r) return
      const prev = i ? out.findIndex(y => y._id === other[i - 1]._id) : -1
      out.splice(prev >= 0 ? prev + 1 : i ? out.length : 0, 0, r)
    })
    return out
  }
  const cfg = obj(pin(base), pin(mine), pin(theirs), '') as Cfg
  const at = new Map(cfg.items.map((x, i) => [x._id, i]))
  for (const k of LISTS.slice(1)) if (cfg[k]) cfg[k] = cfg[k].filter((x: any) => {
    if (x.item === undefined) return true
    if (!at.has(x.item)) { conflicts.push(`${name(x)} · 붙어 있던 컷이 없어져 뺌`); return false }
    x.item = at.get(x.item); return true
  })
  return { cfg, conflicts }
}
