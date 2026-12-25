// 구도 잡기: 왼쪽 원본 전체에서 완성본에 보일 네모를 고르고, 오른쪽에서 결과를 바로 본다. 장면 캡처(작은 화면)도 여기서 켠다.
import { useEffect, useRef, useState } from 'react'
import { type Cam, camH, cellOf, fitCam, fitCrop, fitView, keepCorner, newCam, setView, type View, viewAt, widest } from '../../core/camera'
import { api, clock, fileName, join, mediaUrl } from './api'
import { Icon } from './Icon'
import { drawCam, player } from './player'
import { commit, height, placed, S, toast, useStore } from './store'

let show: (id: string | null) => void = () => {}
/** 고른 컷, 없으면 지금 보이는 컷의 구도를 잡는다 */
export function frameCut(id?: string) {
  const p = placed(), here = p.find(i => player.T < i.off + i.dd) ?? p.at(-1), it = id ?? (here && S.cfg.items[here.n]._id)
  if (it) { player.pause(); show(it) }
}
export function Camera() {
  const [id, set] = useState<string | null>(null), spec = useStore(s => s.project?.spec)
  useEffect(() => { show = set; return () => { show = () => {} } }, [])
  useEffect(() => set(null), [spec])
  const it = id && S.cfg.items.find(i => i._id === id)
  return it ? <Frame key={id} it={it} done={() => set(null)} /> : null
}

const KEYS = ['layout', 'track', 'focus_x', 'focus_moves', 'crop_y', 'views', 'cam']
const DIRS = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]
const camKey = (wide: boolean) => wide ? 'cam.wide' : 'cam'
const lastCam = (wide: boolean): { rate: number[]; out: number[] } | null => { try { return JSON.parse(localStorage.getItem(camKey(wide))!) } catch { return null } }

function Frame({ it, done }: { it: any; done: () => void }) {
  const video = useRef<HTMLVideoElement>(null), out = useRef<HTMLCanvasElement>(null), cell = cellOf(S.cfg), W = cell.W, H = height(), path = join(S.project!.base, it.src)
  const [size, setSize] = useState<[number, number] | null>(null), [d, setD] = useState<any>(it), [t, setT] = useState(it.in), [play, setPlay] = useState(false), [pick, setPick] = useState<'main' | 'cam' | 'out'>('main'), [all, setAll] = useState(false), [bad, setBad] = useState(false), [moving, setMoving] = useState(false)
  const [sw, sh] = size ?? [1920, 1080], view = viewAt(d, t, cell, sw, sh), cam: Cam | undefined = d.cam, vh = view[2] * cell.vh / W, others = S.cfg.items.filter(i => i._id !== it._id && i.src === it.src && i.kind === 'clip')
  const max = Math.max(it.out - 0.02, it.in), now = useRef({ view, cam, d, t }); now.current = { view, cam, d, t }
  const setMain = (v: View) => setD((o: any) => ({ ...o, ...setView(o, fitView(v, cell, sw, sh), now.current.t, cell, sw, sh) })), setCam = (m?: Cam) => setD((o: any) => ({ ...o, cam: m }))
  const zero: View = [sw / 2, sh / 2, widest(cell, sw, sh)]

  // ---- 영상
  useEffect(() => {
    const p = placed()[S.cfg.items.indexOf(it)], v = video.current!, src = p ? player.T - p.off - p.lead + p.a : it.in, at = Math.min(Math.max(src >= it.in && src <= max ? src : it.in, 0), max); let tried = false
    const proxy = () => { if (tried) return setBad(true); tried = true; api.proxy(path).then(f => { v.src = mediaUrl(f) }).catch(() => setBad(true)) }
    v.onerror = () => { if (v.getAttribute('src')) proxy() }
    v.onloadedmetadata = () => {
      const s: [number, number] = [v.videoWidth, v.videoHeight]; if (!s[0]) return setBad(true)
      setSize(s); setT(at); v.currentTime = at
      setD((o: any) => o.layout && o.layout !== 'fill' ? { ...o, ...setView(o, fitView([s[0] / 2, s[1] / 2, 1e9], cell, ...s), at, cell, ...s) } : { ...o, layout: 'fill', track: false })
    }
    if (/\.mov$/i.test(path)) proxy(); else v.src = mediaUrl(path)
    return () => { v.onerror = v.onloadedmetadata = null; v.removeAttribute('src'); v.load() }
  }, [])
  useEffect(() => { const v = video.current!; play ? v.play().catch(() => setPlay(false)) : v.pause() }, [play])
  useEffect(() => {
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const v = video.current, cv = out.current; if (!v || !cv || v.readyState < 2) return
      if (!v.paused) { if (v.currentTime >= max || v.ended) { v.currentTime = it.in; v.play().catch(() => {}) } else setT(v.currentTime) }
      const k = Math.min(720 / Math.max(W, H), 1), g = cv.getContext('2d')!, { view: q, cam: m } = now.current, z = W / q[2]
      if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(H * k) }
      g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.save(); g.beginPath(); g.rect(0, cell.band, W, cell.vh); g.clip()
      g.drawImage(v, W / 2 - q[0] * z, cell.band + cell.vh / 2 - q[1] * z, v.videoWidth * z, v.videoHeight * z); g.restore()
      if (m) drawCam(g, v, m, k)
      const subs = document.querySelector<HTMLCanvasElement>('.stage canvas.subs'); if (subs?.width) { g.drawImage(subs, 0, 0, W, H); player.paintWarp(g, W, H) } // 제목·자막 자리를 같이 본다
    }
    loop(); return () => cancelAnimationFrame(raf)
  }, [])
  const seek = (n: number) => { const v = Math.min(Math.max(n, it.in), max); setPlay(false); setT(v); video.current!.currentTime = v }

  // ---- 네모 끌기
  const drag = (e: React.PointerEvent, who: typeof pick, span: number, f: (dx: number, dy: number, near: (v: number, l: number[]) => number) => void) => {
    if (e.button) return
    e.stopPropagation(); e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); setPick(who); setMoving(true)
    const k = (e.currentTarget as HTMLElement).closest('.space')!.getBoundingClientRect().width / span, x0 = e.clientX, y0 = e.clientY
    // 화면에서 9px 안으로 다가오면 딱 붙는다 (Alt 를 누르면 안 붙음)
    const move = (m: PointerEvent) => f((m.clientX - x0) / k, (m.clientY - y0) / k, (v, l) => m.altKey ? v : l.find(q => Math.abs(q - v) < 9 / k) ?? v), up = () => { setMoving(false); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  /** 비율이 정해진 네모의 새 폭: 맞은편 모서리는 그대로 */
  const stretch = (w: number, r: number, hx: number, hy: number, dx: number, dy: number) => { const a = hx * dx, b = hy * dy / r; return w + (Math.abs(a) > Math.abs(b) ? a : b) }
  const main = (e: React.PointerEvent, hx = 0, hy = 0) => {
    const [cx, cy, w0] = view, r = cell.vh / W, h0 = w0 * r, ax = cx - hx * w0 / 2, ay = cy - hy * h0 / 2
    drag(e, 'main', sw, (dx, dy, near) => {
      if (!hx) return setMain([near(cx + dx, [sw / 2]), near(cy + dy, [sh / 2]), w0])
      const w = Math.min(Math.max(stretch(w0, r, hx, hy, dx, dy), sw * 0.08), hx > 0 ? sw - ax : ax, (hy > 0 ? sh - ay : ay) / r)
      setMain([ax + hx * w / 2, ay + hy * w * r / 2, w])
    })
  }
  const region = (e: React.PointerEvent, hx = 0, hy = 0) => {
    const m = cam!, [x, y, w, h] = m.crop
    drag(e, 'cam', sw, (dx, dy, near) => {
      if (!hx && !hy) return setCam({ ...m, crop: fitCrop([near(x + dx, [(sw - w) / 2]), near(y + dy, [(sh - h) / 2]), w, h], sw, sh) })
      const l = hx < 0 ? Math.min(Math.max(x + dx, 0), x + w - 40) : x, r = hx > 0 ? Math.max(Math.min(x + w + dx, sw), x + 40) : x + w, u = hy < 0 ? Math.min(Math.max(y + dy, 0), y + h - 40) : y, b = hy > 0 ? Math.max(Math.min(y + h + dy, sh), y + 40) : y + h
      const crop = fitCrop([l, u, r - l, b - u], sw, sh); setCam(keepCorner(m, { ...m, crop, w: m.w * crop[2] / w }, cell))
    })
  }
  const place = (e: React.PointerEvent, hx = 0, hy = 0) => {
    const m = cam!, h0 = camH(m), r = m.crop[3] / m.crop[2], bot = cell.band + cell.vh
    drag(e, 'out', W, (dx, dy, near) => {
      if (hx) { const w = Math.min(stretch(m.w, r, hx, hy, dx, dy), hx > 0 ? W - m.x : m.x + m.w, (hy > 0 ? bot - m.y : m.y + h0 - cell.band) / r), n = fitCam({ ...m, w }, cell); return setCam(fitCam({ ...n, x: hx > 0 ? m.x : m.x + m.w - n.w, y: hy > 0 ? m.y : m.y + h0 - camH(n) }, cell)) }
      setCam(fitCam({ ...m, x: near(m.x + dx, [0, W - m.w, (W - m.w) / 2]), y: near(m.y + dy, [cell.band, bot - h0, cell.band + (cell.vh - h0) / 2]) }, cell))
    })
  }
  const toggle = () => {
    if (cam) { setCam(undefined); return setPick('main') }
    const same = S.cfg.items.find(i => i.cam && i.src === it.src)?.cam ?? it.cam, l = lastCam(W > H); setPick('cam')
    if (same) return setCam(fitCam({ ...same, crop: fitCrop(same.crop, sw, sh) }, cell))
    const m = newCam(cell, sw, sh, l?.rate); setCam(l ? fitCam({ ...m, w: l.out[2] * W, x: l.out[0] * W, y: cell.band + l.out[1] * cell.vh, feather: Math.round(l.out[3] * sh) }, cell) : m)
  }
  const apply = () => {
    if (!size) return
    if (cam) localStorage.setItem(camKey(W > H), JSON.stringify({ rate: [cam.crop[0] / sw, cam.crop[1] / sh, cam.crop[2] / sw, cam.crop[3] / sh], out: [cam.x / W, (cam.y - cell.band) / cell.vh, cam.w / W, (cam.feather ?? 0) / sh] }))
    const wear = (x: any, v: any) => { const r = { ...x }; for (const k of KEYS) if (v[k] === undefined) delete r[k]; else r[k] = v[k]; return r }
    const flat = { ...setView({}, view, 0, cell, sw, sh), cam }, more = all ? others.map(i => i._id) : []
    commit({ ...S.cfg, items: S.cfg.items.map(i => i._id === it._id ? wear(i, d) : more.includes(i._id) ? wear(i, flat) : i) })
    if (more.length) toast(`컷 ${more.length + 1}개에 같은 구도를 넣었어요`)
    done()
  }
  const act = useRef<(e: KeyboardEvent) => void>(() => {})
  act.current = e => {
    if (e.key === 'Escape') { e.preventDefault(); return done() }
    const el = e.target as HTMLElement; if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) return
    if (e.code === 'Space') { e.preventDefault(); return setPlay(p => !p) }
    const x = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, y = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, by = e.shiftKey ? 20 : 2
    if (!x && !y) return
    e.preventDefault()
    if (pick === 'main') setMain([view[0] + x * by, view[1] + y * by, view[2]])
    else if (cam) setCam(pick === 'cam' ? { ...cam, crop: fitCrop([cam.crop[0] + x * by, cam.crop[1] + y * by, cam.crop[2], cam.crop[3]], sw, sh) } : fitCam({ ...cam, x: cam.x + x * by, y: cam.y + y * by }, cell))
  }
  useEffect(() => { const f = (e: KeyboardEvent) => act.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])

  const box = (x: number, y: number, w: number, h: number, aw: number, ah: number) => ({ left: `${x / aw * 100}%`, top: `${y / ah * 100}%`, width: `${w / aw * 100}%`, height: `${h / ah * 100}%` })
  const grips = (f: (e: React.PointerEvent, hx: number, hy: number) => void, n: number) => DIRS.slice(0, n).map(([x, y]) => <i key={`${x}${y}`} style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, cursor: !x ? 'ns-resize' : !y ? 'ew-resize' : x === y ? 'nwse-resize' : 'nesw-resize' }} onPointerDown={e => f(e, x, y)} />)
  // 원본 한가운데를 가로지르는 점선 십자. 끄는 네모가 가운데에 붙으면 그 줄이 실선이 된다
  const [mx, my] = pick === 'cam' && cam ? [cam.crop[0] + cam.crop[2] / 2, cam.crop[1] + cam.crop[3] / 2] : view, hit = (a: number, b: number) => moving && pick !== 'out' && Math.abs(a - b) < 1.5
  const zoom = zero[2] / view[2]
  return <div className="modal"><div className="framing" role="dialog" aria-label="구도 잡기"><h3>구도 잡기 <span className="mute">{fileName(it.src)}</span></h3>
    <div className="views"><section><small>원본 전체</small><div className="fitbox"><div className="space" style={{ aspectRatio: `${sw}/${sh}`, width: `min(100cqw, 100cqh * ${sw / sh})` }}>
      <video ref={video} muted playsInline preload="auto" />
      {bad && <div className="empty">영상을 열지 못했어요</div>}
      {size && <><div className={pick === 'main' ? 'pane main on' : 'pane main'} title="끌어서 옮기고 모서리로 크기를 바꿔요" style={box(view[0] - view[2] / 2, view[1] - vh / 2, view[2], vh, sw, sh)} onPointerDown={e => main(e)} onWheel={e => setMain([view[0], view[1], view[2] * (e.deltaY > 0 ? 1.04 : 1 / 1.04)])}><b>큰 화면</b>{grips(main, 4)}</div>
        {cam && <div className={pick === 'cam' ? 'pane small on' : 'pane small'} title="작은 화면으로 잘라 올 곳" style={box(...cam.crop, sw, sh)} onPointerDown={e => region(e)}><b>작은 화면</b>{grips(region, 8)}</div>}<u className={`cross${hit(mx, sw / 2) ? ' hx' : ''}${hit(my, sh / 2) ? ' hy' : ''}`} /></>}
    </div></div></section>
    <section className="result"><small>완성본</small><div className="fitbox"><div className="space" style={{ aspectRatio: `${W}/${H}`, width: `min(100cqw, 100cqh * ${W / H})` }}><canvas ref={out} />
      {size && cam && <div className={pick === 'out' ? 'pane small on' : 'pane small'} title="끌어서 자리를 옮기고 모서리로 크기를 바꿔요" style={box(cam.x, cam.y, cam.w, camH(cam), W, H)} onPointerDown={e => place(e)}>{grips(place, 4)}</div>}</div></div></section></div>
    <div className="row"><button aria-label={play ? '일시 정지' : '재생'} title="재생/정지 (Space)" onClick={() => setPlay(!play)}><Icon name={play ? 'pause' : 'play'} /></button><input className="grow" type="range" aria-label="장면 고르기" min={it.in} max={max} step={0.01} value={t} onChange={e => seek(+e.target.value)} /><span className="mute">{clock(t - it.in)} / {clock(it.out - it.in)}</span></div>
    <div className="row"><button className={cam ? 'on' : ''} aria-pressed={!!cam} disabled={!size} title="원본에서 한 곳을 더 잘라 큰 화면 위에 얹어요" onClick={toggle}><Icon name="layers" />장면 캡처</button>
      {cam && <label className="num" title="작은 화면의 위쪽 경계를 부드럽게 해요. 0이면 또렷해요">위쪽 흐림<input type="range" min={0} max={Math.round(cam.crop[3] / 2)} value={Math.min(cam.feather ?? 0, cam.crop[3] / 2)} onChange={e => setCam({ ...cam, feather: +e.target.value })} /></label>}
      <button disabled={!size} onClick={() => setMain(zero)}>큰 화면 처음대로</button><span className="mute">{zoom > 1.005 ? `${zoom.toFixed(2)}배 확대` : ''}</span><span className="grow" />
      {others.length > 0 && <label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />같은 영상의 다른 컷 {others.length}개에도</label>}
      <button onClick={done}>취소</button><button className="primary" disabled={!size} onClick={apply}>적용</button></div>
  </div></div>
}
