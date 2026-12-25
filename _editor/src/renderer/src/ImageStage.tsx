import { useEffect, useRef, useState } from 'react'
import { cropEdge, cropOf, type Layer, snap, toLocal } from '../../core/image'
import { dropped } from './actions'
import { Icon } from './Icon'
import { addFiles, create, drop, hold, I, layer, live, open, patchLayer, saveBrush, setI, useImage } from './image'
import { bitmap, brushing, hit, image, loadFonts, onReady, paint } from './paint'
import { fail, useStore } from './store'

export function ImageTop() {
  const list = useImage(s => s.list), file = useImage(s => s.file), project = useStore(s => s.project), [make, setMake] = useState(false)
  if (!project) return null
  return <><select aria-label="이미지 고르기" value={file ?? ''} disabled={!list.length} onChange={e => open(e.target.value)}>{!list.length && <option value="">이미지 없음</option>}{list.map(l => <option key={l.file} value={l.file}>{l.name}</option>)}</select>
    <button aria-expanded={make} onClick={() => setMake(!make)}><Icon name="plus" size={14} />새 이미지</button>
    {make && <><button onClick={() => { setMake(false); create(true) }}><Icon name="wide" />롱폼 1280×720</button><button onClick={() => { setMake(false); create(false) }}><Icon name="portrait" />쇼츠 1080×1920</button></>}</>
}

export function ImageStage() {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), doc = useImage(s => s.doc), file = useImage(s => s.file), base = useImage(s => s.base), sel = useImage(s => s.sel), brush = useImage(s => s.brush), size = useImage(s => s.size)
  const [k, setK] = useState(0.5), [n, redraw] = useState(0), [guide, setGuide] = useState([false, false]), [cur, setCur] = useState<[number, number] | null>(null), project = useStore(s => s.project), [W, H] = doc.size
  useEffect(() => { onReady(() => redraw(x => x + 1)); loadFonts().then(() => redraw(x => x + 1)).catch(fail); return () => onReady(() => {}) }, [])
  useEffect(() => { const f = () => { const r = box.current!.getBoundingClientRect(); setK(Math.max(Math.min((r.width - 60) / W, (r.height - 60) / H), 0.03)) }; const o = new ResizeObserver(f); o.observe(box.current!); f(); return () => o.disconnect() }, [W, H])
  const [fontsOk, setOk] = useState(false); useEffect(() => { loadFonts().then(() => setOk(true)).catch(() => setOk(true)) }, [])
  useEffect(() => { if (!file || !fontsOk) return; const r = requestAnimationFrame(() => paint(cv.current!.getContext('2d')!, base, doc)); return () => cancelAnimationFrame(r) }, [doc, n, file, fontsOk])

  const at = (e: { clientX: number; clientY: number }): [number, number] => { const r = cv.current!.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k] }
  /** 끄는 동안 f 가 준 값을 화면에만 반영하고, 놓으면 되돌리기 한 번으로 남긴다 */
  const drag = (e: React.PointerEvent, l: Layer, f: (dx: number, dy: number, m: PointerEvent) => Partial<Layer>) => {
    e.preventDefault(); e.stopPropagation(); (document.activeElement as HTMLElement)?.blur?.()
    const x0 = e.clientX, y0 = e.clientY; let on = false; const from = I.doc
    const move = (m: PointerEvent) => { if (!on) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 3) return; on = true; hold() } live(patchLayer(from, l._id, f((m.clientX - x0) / k, (m.clientY - y0) / k, m))) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); setGuide([false, false]); if (on) drop() }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const down = (e: React.PointerEvent) => {
    if (e.button || !file) return
    if (brush) return stroke(e)
    const l = hit(base, doc, ...at(e)); setI({ sel: l?._id ?? null }); if (!l) return
    drag(e, l, (dx, dy, m) => {
      const [x, a] = snap(l.x + dx, W / 2, m.altKey ? 0 : 7 / k), [y, b] = snap(l.y + dy, H / 2, m.altKey ? 0 : 7 / k); setGuide([a, b])
      return { x, y }
    })
  }
  const stroke = (e: React.PointerEvent) => {
    const l = layer(), im = l?.type === 'image' && image(base, l.img); if (!l || !im) return
    e.preventDefault(); const nw = im.naturalWidth, nh = im.naturalHeight
    if (brushing.id !== l._id || !brushing.mask) {
      const c = document.createElement('canvas'); c.width = nw; c.height = nh; const g = c.getContext('2d')!, was = l.mask && image(base, l.mask); if (l.mask && !was) return
      if (was) g.drawImage(was, 0, 0, nw, nh); else { g.fillStyle = '#fff'; g.fillRect(0, 0, nw, nh) }
      brushing.id = l._id; brushing.mask = c
    }
    const g = brushing.mask!.getContext('2d')!, b = bitmap(base, l)!, [ca, cb, cc, cd] = cropOf(l), s = nw * (1 - ca - cc) / l.w
    const px = (m: { clientX: number; clientY: number }) => { const [x, y] = at(m), [u, v] = toLocal(x - l.x, y - l.y, l.rot); return [(((l.flip ? -u : u) / b.w + 0.5) * (1 - ca - cc) + ca) * nw, ((v / b.h + 0.5) * (1 - cb - cd) + cb) * nh] }
    g.globalCompositeOperation = I.brush === 'erase' ? 'destination-out' : 'source-over'; g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(I.size * s, 1)
    let p = px(e)
    const line = (m: { clientX: number; clientY: number }) => { const q = px(m); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0] + 0.01, q[1]); g.stroke(); p = q; brushing.n++; redraw(x => x + 1) }
    const up = () => { removeEventListener('pointermove', line); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); saveBrush() }
    line(e); addEventListener('pointermove', line); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const l = layer(sel), b = l && file && fontsOk ? bitmap(base, l) : null
  const corner = (e: React.PointerEvent, sx: number, sy: number) => drag(e, l!, (dx, dy, m) => {
    const [u, v] = toLocal(dx, dy, l!.rot), { w, h } = b!, f = Math.max(1 + (m.altKey ? 2 : 1) * (sx * u * w + sy * v * h) / (w * w + h * h), 12 / Math.max(w, h)), [ox, oy] = m.altKey ? [0, 0] : toLocal(sx * (f - 1) * w / 2, sy * (f - 1) * h / 2, -(l!.rot ?? 0))
    const r = (x: number) => Math.round(x * 10) / 10, z = (q: string) => l![q] ? { [q]: r(l![q] * f) } : {}
    return { x: r(l!.x + ox), y: r(l!.y + oy), ...(l!.type === 'text' ? { size: r(l!.size * f), ...z('stroke'), ...z('boxPad'), ...z('radius') } : { w: r(l!.w * f) }) }
  })
  const spin = (e: React.PointerEvent) => { const [ax, ay] = at(e), a0 = Math.atan2(ay - l!.y, ax - l!.x); drag(e, l!, (_x, _y, m) => {
    const [x, y] = at(m); let d = (l!.rot ?? 0) + (Math.atan2(y - l!.y, x - l!.x) - a0) * 180 / Math.PI; d = ((d + 180) % 360 + 360) % 360 - 180
    const q = m.shiftKey ? Math.round(d / 15) * 15 : !m.altKey && Math.abs(d) < 2 ? 0 : Math.round(d * 10) / 10; return { rot: q || undefined }
  }) }
  const edge = (e: React.PointerEvent, s: 0 | 1 | 2 | 3) => { const im = image(base, l!.img); if (im) drag(e, l!, (dx, dy) => { const [u, v] = toLocal(dx, dy, l!.rot); return cropEdge(l!, s, [u, v, -u, -v][s], im.naturalWidth, im.naturalHeight) }) }
  return <div className={'istage' + (brush ? ' brushing' : '')} ref={box} onPointerDown={e => { if (e.target === box.current && !brush) setI({ sel: null }) }} onDragOver={e => e.preventDefault()} onDrop={e => { const p = file ? at(e) : undefined; addFiles(dropped(e), p && p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H ? p : undefined) }}>
    {file ? <div className="paper" style={{ width: W * k, height: H * k }} onPointerDown={down} onPointerMove={e => brush && setCur(at(e))} onPointerLeave={() => setCur(null)} onDoubleClick={() => { if (layer()?.type === 'text') (document.querySelector('.iprops textarea') as HTMLTextAreaElement)?.select() }}>
      <canvas ref={cv} width={W} height={H} />
      {guide[0] && <div className="gv" />}{guide[1] && <div className="gh" />}
      {l && b && !l.hidden && !brush && <div className={'grip' + (l.lock ? ' lock' : '')} style={{ left: l.x * k, top: l.y * k, width: b.w * k, height: b.h * k, transform: `translate(-50%,-50%) rotate(${l.rot ?? 0}deg)` }}>
        {!l.lock && <>{([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => <i key={`${x}${y}`} className={x * y > 0 ? 'c nw' : 'c ne'} title="크기" style={{ left: `${50 + x * 50}%`, top: `${50 + y * 50}%` }} onPointerDown={e => corner(e, x, y)} />)}
          {l.type === 'image' && ([0, 1, 2, 3] as const).map(s => <i key={s} className={s % 2 ? 'e v' : 'e h'} title="자르기" style={{ left: ['0', '50%', '100%', '50%'][s], top: ['50%', '0', '50%', '100%'][s] }} onPointerDown={e => edge(e, s)} />)}
          <i className="r" title="돌리기 (Shift: 15도씩)" onPointerDown={spin} /></>}</div>}
      {brush && cur && <div className="dot" style={{ left: cur[0] * k, top: cur[1] * k, width: size * k, height: size * k }} />}
    </div> : <div className="empty pick"><Icon name={project ? 'image' : 'folder'} size={34} /><strong>{project ? '어떤 크기로 만들까요?' : '편집할 작업을 열어 주세요'}</strong>{project && <div className="row"><button onClick={() => create(true)}><Icon name="wide" size={22} />롱폼 1280×720</button><button onClick={() => create(false)}><Icon name="portrait" size={22} />쇼츠 1080×1920</button></div>}</div>}
  </div>
}
