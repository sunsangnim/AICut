import { useTime } from './Preview'
import { Icon } from './Icon'
import { useEffect, useMemo, useRef, useState } from 'react'
import { closeGap, round, spans, trimItem } from '../../core/timeline'
import { moveKin } from '../../core/card'
import { api, clock, fileName, join } from './api'
import { addCaption, dropFiles, dropped } from './actions'
import { player } from './player'
import { capTimes, commit, drop, fail, hold, live, patch, placed, S, type Sel, set, srcAt, toast, useStore } from './store'

const ROWS = [['영상', 38], ['자막', 30], ['짤', 30], ['효과음', 30], ['소리', 44]] as const
const TOP = 26, Y = ROWS.reduce<number[]>((a, r) => [...a, a.at(-1)! + r[1]], [TOP])
interface Bar { s: Sel; a: number; b: number; row: number; label: string; cls?: string; edges: boolean }

function Position() { return <b className="position">{clock(useTime())}</b> }

export function Timeline({ range, setRange }: { range: [number, number] | null; setRange: (r: [number, number] | null) => void }) {
  const cfg = useStore(s => s.cfg), sel = useStore(s => s.sel), info = useStore(s => s.info), base = useStore(s => s.project?.base)
  const labels = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), [z, setZ] = useState(18), [durs, setDurs] = useState<Record<string, number>>({})
  // 컷의 왼쪽 끝을 끄는데 뒤 컷이 밀리거나 당겨질 때: 끄는 동안은 by 초만큼 옮겨 그려서 왼쪽 끝이 마우스를 따라오게 한다
  const [slide, setSlide] = useState<{ n: number; at: number; by: number } | null>(null), [settle, setSettle] = useState(false)
  const px = (t: number, n?: number) => (slide && (n != null ? n >= slide.n : t >= slide.at - 1e-3) ? t + slide.by : t) * z
  const p = placed(), tot = p.length ? p.at(-1)!.off + p.at(-1)!.dd : 0, miss = new Set(info?.missing ?? [])
  useEffect(() => player?.onTime(t => {
    if (!head.current || !wrap.current) return
    head.current.style.transform = `translateX(${t * z}px)`
    const w = wrap.current, x = t * z
    if (player.playing && (x > w.scrollLeft + w.clientWidth - 90 || x < w.scrollLeft)) w.scrollLeft = x - 80
  }), [z, cfg.items.length > 0])
  const srcs = useMemo(() => [...new Set([...cfg.sfx ?? [], ...cfg.vfx ?? []].map((x: any) => x.src as string))].sort().join('|'), [cfg.sfx, cfg.vfx])
  useEffect(() => { if (base) for (const s of srcs.split('|')) if (s && durs[s] == null) api.ask('probe', { src: join(base, s) }).then(m => setDurs(d => ({ ...d, [s]: m.dur }))).catch(() => {}) }, [srcs, base])

  const bars: Bar[] = [], T = capTimes(p)
  cfg.items.forEach((it, n) => {
    bars.push({ s: { kind: 'items', id: it._id }, a: p[n].off, b: p[n].off + p[n].dd, row: 0, label: fileName(it.src), cls: miss.has(it.src) ? 'miss' : it.kind, edges: true })
    for (const o of it.overlays ?? []) { const f = (t: number) => p[n].off + p[n].lead + Math.min(Math.max(t, p[n].a), p[n].b) - p[n].a; bars.push({ s: { kind: 'overlays', id: o._id }, a: f(o.t[0]), b: o.span ? Math.min(p[n].off + p[n].lead + o.t[1] - p[n].a, tot) : f(o.t[1]), row: 2, label: fileName(o.video ?? o.img), cls: miss.has(o.video ?? o.img) ? 'miss' : '', edges: true }) }
  })
  for (const c of cfg.captions ?? []) { const t = T.get(c._id); if (t) bars.push({ s: { kind: 'captions', id: c._id }, a: t[0], b: t[1], row: 1, label: c.text.replaceAll('\\N', ' ').replaceAll('*', ''), cls: c.pos ? 'free' : '', edges: true }) }
  for (const m of cfg.comments ?? []) if (p[m.item]) { const f = (t: number) => p[m.item].off + p[m.item].lead + t - p[m.item].a; bars.push({ s: { kind: 'comments', id: m._id }, a: f(m.s), b: f(m.e), row: 2, label: m.text.replaceAll('\\N', ' '), edges: true }) }
  for (const k of ['sfx', 'vfx'] as const) for (const x of cfg[k] ?? []) {
    const a = x.at ?? (p[x.item ?? 0] ? p[x.item ?? 0].off + p[x.item ?? 0].lead + x.t - p[x.item ?? 0].a : 0)
    bars.push({ s: { kind: k, id: x._id }, a, b: a + Math.max((x.dur || (durs[x.src] ?? 0.5) - (x.from ?? 0)) / (x.speed ?? 1), 0.1), row: k === 'sfx' ? 3 : 2, label: fileName(x.src), cls: miss.has(x.src) ? 'miss' : x._lost ? 'lost' : '', edges: k === 'sfx' })
  }
  // 같은 줄에서 겹치는 것은 반 높이로 나눠 놓는다
  const lane = new Map<string, number>(), ends: Record<string, number> = {}
  for (const b of [...bars].sort((x, y) => x.a - y.a)) { let l = 0; while (l < 3 && (ends[`${b.row}/${l}`] ?? -1) > b.a + 0.01) l++; ends[`${b.row}/${l}`] = b.b; lane.set(b.s.id, l) }
  const lanes = ROWS.map((_, r) => Math.max(1, ...bars.filter(b => b.row === r).map(b => lane.get(b.s.id)! + 1)))

  const rawX = (e: { clientX: number }) => (e.clientX - wrap.current!.getBoundingClientRect().left + wrap.current!.scrollLeft) / z, X = (e: { clientX: number }) => Math.max(rawX(e), 0)
  const near = (t: number, skip: string, free: boolean) => { // 재생 위치·스탬프·다른 항목 끝에 붙는다 (Alt 는 자유롭게)
    if (free) return t
    const pts = [player.T, 0, tot, ...(cfg._stamps ?? []).filter((m: any) => p[m.item]).map((m: any) => p[m.item].off + p[m.item].lead + m.t - p[m.item].a), ...bars.filter(b => b.s.id !== skip).flatMap(b => [b.a, b.b])]
    const n = pts.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a, Infinity); return Math.abs(n - t) * z < 7 ? n : t
  }
  const grab = (e: React.PointerEvent, b: Bar, edge: -1 | 0 | 1) => {
    if (e.button) return
    e.stopPropagation(); e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); set({ sel: b.s })
    const x0 = X(e); let on = false, base = S.cfg, lost: string[] = []
    const move = (m: PointerEvent) => {
      const d = (b.s.kind === 'items' && edge < 0 ? rawX(m) : X(m)) - x0 // 첫 컷의 잘린 앞부분도 왼쪽으로 끌어 되살릴 수 있게
      if (!on) { if (Math.abs(d) * z < 3) return; on = true; hold(); base = S.cfg }
      const f = m.altKey, len = b.b - b.a
      let a = b.a, z1 = b.b
      if (edge < 0) a = Math.min(near(b.a + d, b.s.id, f), b.b - 0.05)
      else if (edge > 0) z1 = Math.max(near(b.b + d, b.s.id, f), b.a + 0.05)
      else { a = near(b.a + d, b.s.id, f); if (a === b.a + d) { const q = near(b.b + d, b.s.id, f); a = q - len } a = Math.max(a, 0); z1 = a + len }
      const o = (base[b.s.kind] ?? []).find((x: any) => x._id === b.s.id)
      if (b.s.kind === 'items') {
        if (!edge) return
        const n = base.items.findIndex(i => i._id === b.s.id), it = base.items[n]
        const r = edge < 0 ? trimItem(base, n, Math.max(it.in + a - b.a, 0), it.out) : trimItem(base, n, it.in, Math.max(it.out + z1 - b.b, it.in + 0.05)); lost = r.lost; live(r.cfg)
        if (edge < 0) { const q = placed()[n], by = p[n].off + q.a - p[n].a - q.off; setSlide(Math.abs(by) > 1e-3 && (by > 0 || n) ? { n, at: q.off, by } : null) }
      } else if (b.s.kind === 'captions' || b.s.kind === 'comments') {
        const e = srcAt(p, o.item, z1), span = b.s.kind === 'captions' && (edge > 0 || o.span || o.e <= p[o.item].b + p[o.item].tail + 1e-3) ? spans(p, o.item, e) : undefined
        live(patch(base, b.s, { s: srcAt(p, o.item, a), e, span }))
      }
      else if (b.s.kind === 'overlays') {
        const n = base.items.findIndex(i => (i.overlays ?? []).some((q: any) => q._id === b.s.id)), q = base.items[n].overlays.find((v: any) => v._id === b.s.id)
        const t0 = edge > 0 ? q.t[0] : srcAt(p, n, a), t1 = edge < 0 ? q.t[1] : edge ? srcAt(p, n, Math.min(z1, tot)) : round(q.t[1] + t0 - q.t[0], 4), by = t0 - q.t[0]
        if (t0 >= p[n].b || t1 <= p[n].a) return
        // 컷 끝을 넘기면 다음 컷까지 이어서 보인다. 끝이 컷 뒤에 가려져 있던 짤은 옮기기만 해서는 드러나지 않는다
        const span = edge > 0 || q.span || q.t[1] <= p[n].b + 1e-3 ? spans(p, n, t1) : undefined
        const mv = (l: any[]) => l.map(k => [round(k[0] + by, 4), ...k.slice(1)])
        live(moveKin(patch(base, b.s, { t: [t0, t1], span, ...(!edge && q.video ? { video_t0: round((q.video_t0 ?? 0) + by, 4) } : {}), ...(!edge && q.track ? { track: mv(q.track) } : {}), ...(!edge && q.w_track ? { w_track: mv(q.w_track) } : {}) }), b.s.id, by, t1 - q.t[1], !edge))
      } else if (edge > 0) live(patch(base, b.s, { dur: round(z1 - b.a) }))
      else if (edge < 0) live(patch(base, b.s, { at: round(a), t: undefined, item: undefined, from: round(Math.max((o.from ?? 0) + a - b.a, 0)), ...(o.dur ? { dur: round(o.dur - (a - b.a)) } : {}), _lost: undefined }))
      else live(patch(base, b.s, { at: round(a), t: undefined, item: undefined, _lost: undefined }))
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (on) { if (edge < 0 && b.s.kind === 'items') { setSlide(null); setSettle(true); setTimeout(() => setSettle(false), 220) } drop(); if (lost.length) toast(`장면이 잘려 나간 항목이 있어요: ${lost.join(', ')}`) } }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const scrub = (e: React.PointerEvent) => {
    if (e.button) return
    set({ sel: null }); const s = X(e), sh = e.shiftKey
    if (!sh) player.seek(s)
    const move = (m: PointerEvent) => sh ? setRange([Math.min(s, X(m)), Math.min(Math.max(s, X(m)), tot)]) : player.seek(X(m))
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  useEffect(() => { // Ctrl+휠 확대: 마우스 자리를 붙잡아 둔다
    const w = wrap.current!, f = (e: WheelEvent) => {
      if (e.ctrlKey) { e.preventDefault(); const t = X(e), n = Math.min(Math.max(z * (e.deltaY < 0 ? 1.25 : 0.8), 2), 400), px = e.clientX - w.getBoundingClientRect().left; setZ(n); requestAnimationFrame(() => { w.scrollLeft = t * n - px }) }
      else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && w.scrollHeight <= w.clientHeight) w.scrollLeft += e.deltaY
    }
    w.addEventListener('wheel', f, { passive: false }); return () => w.removeEventListener('wheel', f)
  }, [z])
  useEffect(() => { if (tot && wrap.current) setZ(Math.min(Math.max((wrap.current.clientWidth - 40) / tot, 2), 60)) }, [base, tot > 0])

  // 시간 배율은 그대로 두고 빈 공간에도 눈금을 그린다.
  const [viewport, setViewport] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setViewport(entry.contentRect.width))
    observer.observe(wrap.current!)
    return () => observer.disconnect()
  }, [])
  const step = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 300].find(s => s * z > 60) ?? 600, full = Math.max((tot + Math.max(slide?.by ?? 0, 0)) * z + 200, 400, viewport)
  return <div className="timeline">
    <div className="rows" ref={labels}><Position />{ROWS.map((r, i) => <div key={r[0]} style={{ top: Y[i], height: r[1] }}><Icon name={(['video','caption','image','music','sound'] as const)[i]} size={15} /><span>{r[0]}</span></div>)}</div>
    <div className="tracks" ref={wrap} onScroll={e => {
      if (labels.current) labels.current.style.transform = `translateY(-${e.currentTarget.scrollTop}px)`
    }} onDragOver={e => e.preventDefault()} onDrop={e => { const y = e.clientY - wrap.current!.getBoundingClientRect().top, t = Math.min(X(e), Math.max(tot - 0.05, 0)); dropFiles(dropped(e), t, undefined, y < Y[1]) }}>
      <div className={settle ? 'inner settle' : 'inner'} style={{ width: full, height: Y[5] }} onPointerDown={scrub} onDoubleClick={e => { const y = e.clientY - wrap.current!.getBoundingClientRect().top; if (e.target === e.currentTarget && y > Y[1] && y < Y[2]) addCaption(X(e)) }}>
        {Array.from({ length: Math.ceil(full / z / step) }, (_, i) => <span key={i} className="tick" style={{ left: i * step * z, width: Math.min(step * z, full - i * step * z), '--minor': `${step * z / 10}px` } as React.CSSProperties}>{step < 1 ? (i * step).toFixed(1) : clock(i * step).replace(/\.00$/, '')}</span>)}
        {ROWS.map((r, i) => <div key={i} className="lane" style={{ top: Y[i], height: r[1] }} />)}
        {base && tot > 0 && !cfg.captions?.length && <span className="laneHint" style={{ top: Y[1] }}>두 번 눌러 자막을 넣거나 자막 초안을 만들어 보세요.</span>}
        {range && <div className="range" style={{ left: range[0] * z, width: (range[1] - range[0]) * z }} />}
        {bars.map(b => { const n = lanes[b.row], h = (ROWS[b.row][1] - 4) / n; return <div key={b.s.id} title={b.label} className={`bar k-${b.s.kind} ${b.cls ?? ''}${sel?.id === b.s.id ? ' on' : ''}`}
          style={{ left: px(b.a, b.s.kind === 'items' ? cfg.items.findIndex(i => i._id === b.s.id) : undefined), width: Math.max((b.b - b.a) * z - 1, 4), top: Y[b.row] + 2 + lane.get(b.s.id)! * h, height: h - 1, fontSize: n > 1 ? 9 : 11, lineHeight: `${Math.min(17, h - 3)}px` }}
          onPointerDown={e => grab(e, b, 0)} onDoubleClick={() => player.seek(b.a)}>
          {b.edges && (b.b - b.a) * z > 14 && <><i className="l" onPointerDown={e => grab(e, b, -1)} /><i className="r" onPointerDown={e => grab(e, b, 1)} /></>}<span>{(b.b - b.a) * z >= 27 && h >= 12 ? b.label : null}</span></div> })}
        {p.map(i => i.gap > 0 && !slide && <div key={cfg.items[i.n]._id} className="gap" title={`빈 곳 ${i.gap.toFixed(1)}초 (완성본에서는 검은 화면이에요)`} style={{ left: (i.off - i.gap) * z, width: i.gap * z - 1, top: Y[0] + 2, height: ROWS[0][1] - 5 }}>
          {i.gap * z > 18 && <button title="빈 곳을 없애고 앞으로 붙여요" aria-label="빈 곳 없애기" onPointerDown={e => e.stopPropagation()} onClick={() => commit(closeGap(S.cfg, i.n))}>{i.gap * z > 56 ? '붙이기' : <Icon name="close" size={12} />}</button>}</div>)}
        {base && cfg.items.map((it, n) => <Wave key={it._id} src={join(base, it.src)} a={p[n].a} b={p[n].b} x={px(p[n].off + p[n].lead, n)} z={z} y={Y[4]} h={ROWS[4][1]} />)}
        {(cfg._stamps ?? []).map((m: any, n: number) => p[m.item] && <div key={m._id} className={'stamp' + (sel?.id === m._id ? ' on' : '')} style={{ left: px(p[m.item].off + p[m.item].lead + m.t - p[m.item].a), height: Y[5] }}
          onPointerDown={e => { e.stopPropagation(); set({ sel: { kind: '_stamps', id: m._id } }); player.seek(p[m.item].off + p[m.item].lead + m.t - p[m.item].a) }}><span>{n + 1}</span></div>)}
        <div className="playhead" ref={head} style={{ height: Y[5] }} />
      </div>
    </div>
  </div>
}
const cache = new Map<string, Promise<number[]>>()
function Wave({ src, a, b, x, z, y, h }: { src: string; a: number; b: number; x: number; z: number; y: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null), [pk, set] = useState<number[] | null>(null), w = Math.min(Math.max(Math.round((b - a) * z), 1), 16000)
  useEffect(() => { let on = true; if (!cache.has(src)) cache.set(src, api.ask('peaks', { src })); cache.get(src)!.then(v => on && set(v)).catch(e => { cache.delete(src); if (!/없|No such|Errno 2/.test(String(e))) fail(e) }); return () => { on = false } }, [src])
  useEffect(() => {
    const c = ref.current?.getContext('2d'); if (!c || !pk) return
    c.clearRect(0, 0, w, h); c.fillStyle = '#80d8bb'
    for (let i = 0; i < w; i++) { const p0 = Math.floor((a + i / w * (b - a)) * 50), p1 = Math.max(Math.floor((a + (i + 1) / w * (b - a)) * 50), p0 + 1); let m = 0; for (let q = p0; q < p1; q++) m = Math.max(m, pk[q] ?? 0); const v = m / 255 * h; c.fillRect(i, (h - v) / 2, 1, Math.max(v, 1)) }
  }, [pk, a, b, w, h])
  return <canvas ref={ref} className="wave" width={w} height={h} style={{ left: x, top: y, width: (b - a) * z, height: h }} />
}
