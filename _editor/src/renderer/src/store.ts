import { useSyncExternalStore } from 'react'
import { ensureIds, merge3, same } from '../../core/merge'
import { endTime, type Cfg, layout, outTime, type Placed, round, srcTime, totalOf } from '../../core/timeline'
import { api, onJobEvent } from './api'

export type Kind = 'items' | 'captions' | 'overlays' | 'sfx' | 'vfx' | 'comments' | '_stamps'
export interface Sel { kind: Kind; id: string }
export interface Info { ass: string; warp?: string; caps: [number, number, number, number, string][]; missing: string[]; pending: boolean; items: any[]; bubbles: any[] }
export interface Job { id: string; label: string; stage: string; progress?: number }
interface State {
  project: { spec: string; base: string; stem: string } | null
  cfg: Cfg; info: Info | null; infoFor: Cfg | null; fps: number[]; sel: Sel | null
  undo: Cfg[]; redo: Cfg[]; jobs: Job[]; toasts: { id: number; text: string; bad?: boolean; path?: string }[]; saving: boolean
}
const empty: Cfg = { items: [], captions: [], sfx: [] }
export let S: State = { project: null, cfg: empty, info: null, infoFor: null, fps: [], sel: null, undo: [], redo: [], jobs: [], toasts: [], saving: false }
const subs = new Set<() => void>()
export const set = (p: Partial<State>) => { S = { ...S, ...p }; subs.forEach(f => f()) }
export function useStore<T>(pick: (s: State) => T): T { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => pick(S)) }

export const placed = (): Placed[] => layout(S.cfg, S.fps)
export const total = () => totalOf(placed())
export const width = () => (S.cfg.size ?? [1080, 1920])[0] as number
export const height = () => (S.cfg.size ?? [1080, 1920])[1] as number

let tid = 0
export function toast(text: string, bad = false, path?: string) {
  const id = ++tid
  set({ toasts: [...S.toasts, { id, text, bad, path }] })
  setTimeout(() => set({ toasts: S.toasts.filter(t => t.id !== id) }), bad || path ? 12000 : 5000)
}
export const fail = (e: any) => toast(String(e?.message ?? e), true)

// ---------------------------------------------------------------- 자막 그림 (Python 이 만든다)
let asking = false, again = false
export async function refresh() {
  if (!S.project) return
  if (asking) { again = true; return }
  asking = true
  const cfg = S.cfg, base = S.project.base
  try {
    const info: Info = await api.ask('ass', { cfg, base })
    if (S.project?.base === base) {
      const fps = info.items.map((i: any) => i.fps)
      set({ info, infoFor: cfg, ...(same(fps, S.fps) ? {} : { fps }) })
      if (info.pending) alignSoon()
    }
  } catch (e) { fail(e) } finally { asking = false; if (again) { again = false; refresh() } }
}
let aligning = false, alignTimer: any, alignFailed: string | null = null
function alignSoon() {
  clearTimeout(alignTimer)
  alignTimer = setTimeout(async () => {
    const p = S.project
    if (aligning || !p || alignFailed === p.spec) return
    aligning = true
    try { await runJob('align', '목소리에 자막 맞추는 중', { cfg: S.cfg, base: p.base }) } catch (e) { alignFailed = p.spec; fail(e) } finally { aligning = false; refresh() }
  }, 600)
}

/** 엔진은 align 자막을 렌더할 때 다시 맞춘다. 사용자가 고치기 시작하면 지금 보이는 시각으로 굳혀서 완성본과 같게 한다. */
function settle(before: Cfg, next: Cfg): Cfg {
  const caps = before.captions ?? []
  if (!caps.some((c: any) => c.align || c.follow || c.until_next)) return next
  if (!S.info || S.info.pending || S.infoFor !== before || before.group_hold) { // 아직 못 굳히면 시각을 직접 바꾼 자막만이라도 고정한다
    const was = new Map(caps.map((c: any) => [c._id, c]))
    return { ...next, captions: (next.captions ?? []).map((x: any) => {
      const o: any = was.get(x._id)
      if (!o || (x.s === o.s && x.e === o.e) || !(x.align || x.follow || x.until_next)) return x
      const { align, align_text, follow, until_next, ...r } = x
      return r
    }) }
  }
  const p = layout(before, S.fps), shown = new Map(S.info.caps.map(c => [caps[c[0]]?._id, c]))
  const c = { ...next }
  c.captions = (next.captions ?? []).map((x: any) => {
    const o = caps.find((y: any) => y._id === x._id), v = shown.get(x._id)
    if (!o || !v || !(o.align || o.follow || o.until_next)) return x
    const { align, align_text, follow, until_next, ...r } = x
    if (x.s === o.s) r.s = srcAt(p, o.item, v[1])
    if (x.e === o.e) r.e = srcAt(p, o.item, v[2])
    return r
  })
  return c
}
/** 완성본 시각 → 그 컷의 소스 시각 */
export const srcAt = (p: Placed[], item: number, T: number) => round(T - p[item].off - p[item].lead + p[item].a, 4)

// ---------------------------------------------------------------- 고치기·되돌리기·저장
let saved: Cfg = empty, saveTimer: any, held: Cfg | null = null
function apply(cfg: Cfg) { set({ cfg }); refresh(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 500) }
export function commit(cfg: Cfg) {
  if (cfg === S.cfg || same(cfg, S.cfg)) return
  const before = S.cfg
  const next = ensureIds(settle(before, cfg))
  set({ undo: [...S.undo.slice(-199), before], redo: [] })
  apply(next)
}
/** 끄는 동안은 화면에만 반영하고 (live), 놓을 때 한 번에 되돌릴 수 있게 남긴다 (drop) */
export function hold() { const base = S.cfg, now = settle(base, base); held = base; if (now !== base) set({ cfg: now }) }
export function live(cfg: Cfg) { set({ cfg }); refresh() }
export function drop() {
  const h = held; held = null
  if (!h) return
  if (same(stripAlign(h), stripAlign(S.cfg))) { set({ cfg: h }); refresh(); return }
  set({ undo: [...S.undo.slice(-199), h], redo: [] }); apply(ensureIds(settle(h, S.cfg)))
}
const stripAlign = (c: Cfg) => { const s = settle(c, c); return s }
export const holding = () => held !== null
export function undo() { const c = S.undo.at(-1); if (!c || held) return; set({ undo: S.undo.slice(0, -1), redo: [...S.redo, S.cfg] }); apply(c) }
export function redo() { const c = S.redo.at(-1); if (!c || held) return; set({ redo: S.redo.slice(0, -1), undo: [...S.undo, S.cfg] }); apply(c) }

export async function save() {
  clearTimeout(saveTimer)
  const p = S.project, cfg = S.cfg
  if (!p || held || cfg === saved) return
  set({ saving: true })
  try {
    const r = await api.save(p.spec, cfg)
    if (r.theirs) { outside(r.theirs); return }
    saved = cfg
  } catch (e) { fail(e) } finally { set({ saving: false }) }
}
/** 프로그램 밖(채팅 등)에서 편집 파일을 고쳤을 때 */
function outside(theirs: Cfg) {
  const m = merge3(saved, S.cfg, ensureIds(theirs))
  set({ undo: [...S.undo, S.cfg], redo: [] }); saved = theirs; apply(ensureIds(m.cfg))
  toast('밖에서 편집 파일이 바뀌어서 합쳤어요' + (m.conflicts.length ? `. 겹친 ${m.conflicts.length}곳은 여기서 고친 값을 남겼어요` : ''))
}
export async function checkOutside() { const p = S.project; if (!p || held) return; const r = await api.check(p.spec).catch(() => ({})); if (r.theirs) outside(r.theirs) }

export async function load(open: Promise<any>) {
  try {
    await save()
    const r = await open, cfg = ensureIds(r.cfg)
    saved = cfg; alignFailed = null
    set({ project: { spec: r.spec, base: r.base, stem: r.stem }, cfg, info: null, infoFor: null, fps: [], sel: null, undo: [], redo: [] })
    await refresh()
    if (S.info?.missing.length) toast(`파일 ${S.info.missing.length}개를 찾지 못했어요. 빨간 항목을 눌러 다시 골라 주세요`, true)
  } catch (e) { fail(e) }
}

// ---------------------------------------------------------------- 항목 찾기·바꾸기
export function find(cfg: Cfg, s: Sel | null): any {
  if (!s) return null
  if (s.kind === 'overlays') { for (const i of cfg.items) { const o = (i.overlays ?? []).find((x: any) => x._id === s.id); if (o) return o } return null }
  return (cfg[s.kind] ?? []).find((x: any) => x._id === s.id) ?? null
}
export function patch(cfg: Cfg, s: Sel, change: any): Cfg {
  const f = (l: any[] = []) => l.map(x => {
    if (x._id !== s.id) return x
    const r = { ...x, ...change }
    for (const k in change) if (change[k] === undefined) delete r[k]
    return r
  })
  return s.kind === 'overlays' ? { ...cfg, items: cfg.items.map(i => i.overlays ? { ...i, overlays: f(i.overlays) } : i) } : { ...cfg, [s.kind]: f(cfg[s.kind]) }
}
export function without(cfg: Cfg, s: Sel): Cfg {
  const f = (l: any[] = []) => l.filter(x => x._id !== s.id)
  return s.kind === 'overlays' ? { ...cfg, items: cfg.items.map(i => i.overlays ? { ...i, overlays: f(i.overlays) } : i) } : { ...cfg, [s.kind]: f(cfg[s.kind]) }
}
export const add = (cfg: Cfg, kind: Kind, x: any): Cfg => ({ ...cfg, [kind]: [...(cfg[kind] ?? []), x] })
export const newId = () => Math.random().toString(36).slice(2, 10)
export const itemOfOverlay = (cfg: Cfg, id: string) => cfg.items.findIndex(i => (i.overlays ?? []).some((o: any) => o._id === id))

/** 화면에 보이는 자막 시각 (완성본 기준) */
export function capTimes(p = placed()): Map<string, [number, number, number, string]> {
  const m = new Map<string, [number, number, number, string]>(), caps = S.cfg.captions ?? []
  const fresh = S.infoFor === S.cfg ? S.info : null
  const old = new Map((S.info?.caps ?? []).map(c => [S.infoFor?.captions?.[c[0]]?._id, c]))
  caps.forEach((c: any) => {
    if (!p[c.item]) return
    const v = old.get(c._id)
    if (v && (fresh || c.align || c.follow || c.until_next)) m.set(c._id, [v[1], v[2], v[3], v[4]])
    else m.set(c._id, [outTime(p, c.item, c.s), endTime(p, c), v?.[3] ?? c.size ?? S.cfg.caption_size ?? 84, v?.[4] ?? c.text])
  })
  return m
}
export const at = (T: number) => srcTime(placed(), T)

// ---------------------------------------------------------------- 오래 걸리는 일
export async function runJob(name: string, label: string, args: object, dur = 0): Promise<any> {
  const id = newId(), up = (c: Partial<Job>) => set({ jobs: S.jobs.map(j => j.id === id ? { ...j, ...c } : j) })
  set({ jobs: [...S.jobs, { id, label, stage: '' }] })
  onJobEvent(id, e => up({ ...(e.stage ? { stage: e.stage } : {}), ...(e.progress != null && dur ? { progress: Math.min(e.progress / dur, 1) } : {}) }))
  try { return await api.job(id, name, args) } finally { set({ jobs: S.jobs.filter(j => j.id !== id) }) }
}
