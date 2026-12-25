import { type Cam, camH, cellOf, fitCam, keepCorner } from '../../core/camera'
import { cardRatio } from '../../core/card'
import { overlaysOn } from '../../core/timeline'
import { frameCut } from './Camera'
import { CardEdit } from './CardEdit'
import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { api, clock, isVideo } from './api'
import { addClip, dropFiles, dropped, lastWide } from './actions'
import { Player, player, setPlayer } from './player'
import { capTimes, commit, drop, find, height, hold, live, patch, placed, S, set, useStore, width, type Sel } from './store'

export function useTime() { const [t, s] = useState(0); useEffect(() => player?.onTime(s), []); return t }

export function Preview() {
  const box = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null)
  const cfg = useStore(s => s.cfg), info = useStore(s => s.info), spec = useStore(s => s.project?.spec), [size, setSize] = useState([270, 480]), [ok, setOk] = useState(false)
  const W = width(), H = height()
  useEffect(() => { const p = new Player(a.current!, b.current!, stage.current!); setPlayer(p); (window as any).__player = p; setOk(true); return () => p.destroy() }, [])
  useEffect(() => { player.reset() }, [spec])
  useEffect(() => { player.touch() }, [cfg, info, size])
  useEffect(() => {
    const f = () => { const r = box.current!.getBoundingClientRect(), k = Math.min((r.width - 16) / W, (r.height - 16) / H); setSize([Math.max(W * k, 50), Math.max(H * k, 50)]) }
    const o = new ResizeObserver(f); o.observe(box.current!); f(); return () => o.disconnect()
  }, [W, H])
  return <div className={cfg.items.length ? 'stagebox' : 'stagebox blank'} ref={box} onDragOver={e => e.preventDefault()} onDrop={e => {
    const r = stage.current!.getBoundingClientRect(), pos: [number, number] = [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]
    dropFiles(dropped(e), undefined, pos)
  }}>
    <div className="stage" ref={stage} style={{ width: size[0], height: size[1] }}>
      <canvas ref={a} /><canvas ref={b} className="topfx" />
      {ok && <Handles k={size[0] / W} />}
    </div>
    {!cfg.items.length && (spec ? <div className="empty"><Icon name="video" size={34} /><strong>영상을 끌어다 놓으세요</strong>위쪽에서 영상을 불러올 수도 있어요.</div> : <Begin />)}
  </div>
}

/** 연 작업이 없을 때: 영상을 놓은 칸의 비율로 바로 시작한다 */
function Begin() {
  const [over, setOver] = useState<boolean | null>(null)
  const go = async (l: string[], wide: boolean) => { lastWide(wide); const v = l.filter(isVideo); if (!v.length) return dropFiles(l); for (const f of v) await addClip(f, undefined, wide); const rest = l.filter(f => !isVideo(f)); if (rest.length) await dropFiles(rest) }
  return <div className="empty begin"><strong>영상을 끌어다 놓으면 바로 시작해요</strong>
    <div>{([[false, 'portrait', '쇼츠', '세로 9:16'], [true, 'wide', '롱폼', '가로 16:9']] as const).map(([wide, icon, name, about]) => <button key={name} className={over === wide ? 'over' : ''}
      onClick={async () => go(await api.pick('file'), wide)} onDragOver={e => { e.preventDefault(); setOver(wide) }} onDragLeave={() => setOver(null)} onDrop={e => { e.stopPropagation(); setOver(null); go(dropped(e), wide) }}><Icon name={icon} size={34} /><b>{name}</b><small>{about}</small></button>)}</div>
    작업은 영상 이름으로 저장돼요. 하던 작업은 왼쪽 위 "작업 열기"에 있어요.</div>
}

/** 화면 위에서 짤·자막을 눌러 고르고, 끌어서 옮기고, 모서리로 크기를 바꾼다 */
function Handles({ k }: { k: number }) {
  const T = useTime(), cfg = useStore(s => s.cfg), sel = useStore(s => s.sel); useStore(s => s.info)
  const [edit, setEdit] = useState<string | null>(null), [snap, setSnap] = useState(false)
  const p = placed(), W = width(), H = height(), boxes: { s: Sel; x: number; y: number; w: number; h: number; o: any; text?: string }[] = []
  for (const i of p) {
    if (T < i.off || T >= i.off + i.dd) continue
    const src = Math.min(Math.max(T - i.off - i.lead, 0), i.d) + i.a
    const m: Cam | undefined = cfg.items[i.n].cam; if (m) boxes.push({ s: { kind: 'items', id: cfg.items[i.n]._id }, x: m.x, y: m.y, w: m.w, h: camH(m), o: m })
    for (const o of overlaysOn(cfg, p, i.n)) if (src >= o.t[0] && src <= o.t[1]) {
      const v = document.querySelector('canvas') && (player as any).vids.get(o._id)?.el, im = o.img && (player as any).imgs.get(`${S.project!.base}\\${o.img.replaceAll('/', '\\')}`)
      const r = v?.videoWidth ? v.videoHeight / v.videoWidth : im?.naturalWidth ? im.naturalHeight / im.naturalWidth : o.card ? cardRatio(o.card, W > H) : 1, w = o.w ?? 200, h = w * r
      const [x, y] = o.track ? o.track[0].slice(1) : o.anchor_br ? [o.anchor_br[0] - w, o.anchor_br[1] - h] : [o.x, o.y]
      boxes.push({ s: { kind: 'overlays', id: o._id }, x, y, w, h, o })
    }
  }
  const times = capTimes(p), g = measure()
  for (const c of cfg.captions ?? []) {
    const t = times.get(c._id); if (!t || T < t[0] || T >= t[1]) continue
    const rows = String(t[3]).replaceAll('*', '').split('\\N'), fs = t[2]; g.font = `${fs / 1.18}px "Cafe24 Ssurround"`
    const w = Math.max(...rows.map(r => g.measureText(r).width), 40) + 12, h = fs * rows.length
    const left = c.left ?? cfg.pos_left, y = c.pos ? c.pos[1] - h / 2 : cfg.caption_bottom ? cfg.caption_bottom - h : cfg.caption_y ?? H - 560
    boxes.push({ s: { kind: 'captions', id: c._id }, x: c.pos ? (left ? c.pos[0] : c.pos[0] - w / 2) : (W - w) / 2, y, w, h, o: c, text: c.text })
  }
  const canEdit = (b: typeof boxes[0]) => b.text != null || !!b.o.card
  const gone = !!edit && !boxes.some(b => b.s.id === edit); useEffect(() => { if (gone) setEdit(null) }, [gone])
  const grab = (e: React.PointerEvent, b: typeof boxes[0], size: boolean) => {
    if (e.button) return
    if (edit) (document.activeElement as HTMLElement)?.blur?.() // 고치던 글을 먼저 확정한다
    const again = !size && canEdit(b) && S.sel?.id === b.s.id
    e.stopPropagation(); e.preventDefault(); player.pause(); set({ sel: b.s })
    const x0 = e.clientX, y0 = e.clientY; let on = false, base = S.cfg, fs = times.get(b.s.id)?.[2]
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / k, dy = (m.clientY - y0) / k
      if (!on) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; on = true; hold(); base = S.cfg }
      const o = b.o; let c: any
      if (b.s.kind === 'items') { // 장면 캡처의 작은 화면. 크기는 왼쪽 위 손잡이로 (오른쪽 아래 모서리는 그대로)
        const cell = cellOf(cfg), near = (v: number, l: number[]) => m.altKey ? v : l.find(q => Math.abs(q - v) < 14) ?? v
        c = { cam: size ? keepCorner(o, { ...o, w: Math.min(b.w - dx, o.x + o.w, (o.y + b.h - cell.band) * b.w / b.h) }, cell) : fitCam({ ...o, x: near(o.x + dx, [0, W - b.w, (W - b.w) / 2]), y: near(o.y + dy, [cell.band, cell.band + cell.vh - b.h, cell.band + (cell.vh - b.h) / 2]) }, cell) }
      } else if (b.s.kind === 'captions') {
        if (size) c = { size: Math.max(Math.round(fs! * (1 + dx / b.w)), 16) }
        else {
          const left = o.left ?? cfg.pos_left; let x = Math.round((o.pos ? o.pos[0] : left ? b.x : W / 2) + dx); const y = Math.round(b.y + b.h / 2 + dy)
          const mid = !left && !m.altKey && Math.abs(x - W / 2) < 14; if (mid) x = W / 2; setSnap(mid)
          c = { pos: [x, y], ...(o.pos || o.size ? {} : { size: fs }) }
          if (!o.pos && b.text !== times.get(b.s.id)?.[3]) c.text = times.get(b.s.id)![3]
        }
      } else if (size) { const w = Math.max(Math.round(b.w + dx), 24); c = o.w_track ? { w_track: o.w_track.map((q: number[]) => [q[0], Math.round(q[1] * w / b.w)]) } : { w } }
      else if (o.track) c = { track: o.track.map((q: number[]) => [q[0], Math.round(q[1] + dx), Math.round(q[2] + dy)]) }
      else if (o.anchor_br) c = { anchor_br: [Math.round(o.anchor_br[0] + dx), Math.round(o.anchor_br[1] + dy)] }
      else { let x = Math.round(o.x + dx); const mid = !m.altKey && Math.abs(x + b.w / 2 - W / 2) < 14; if (mid) x = Math.round((W - b.w) / 2); setSnap(mid); c = { x, y: Math.round(o.y + dy) } }
      live(patch(base, b.s, c))
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); setSnap(false); if (on) drop(); else if (again) setEdit(b.s.id) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const cur = boxes.find(b => b.s.id === sel?.id), tall = H > W, band = cfg.title_band ?? 300, vb = band + (cfg.video_h ?? H - band)
  const out = cur?.s.kind === 'captions' && tall && (cur.x < 90 || cur.x + cur.w > W - 150 || cur.y < 150 || cur.y + cur.h > vb - 100)
  return <div className="handles" onPointerDown={() => set({ sel: null })}>
    {snap && <div className="mid" />}
    {out && <div className="safe" style={{ left: 90 * k, right: 150 * k, top: 150 * k, bottom: (H - vb + 100) * k }} />}
    {boxes.map(b => <div key={b.s.id} className={(b.s.kind === 'items' ? 'box cam' : 'box') + (sel?.id === b.s.id ? ' on' : '')} style={{ left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k }}
      title={canEdit(b) && edit !== b.s.id ? (sel?.id === b.s.id ? '한 번 더 누르면 글을 고쳐요' : '누르면 골라지고, 한 번 더 누르면 글을 고쳐요') : undefined}
      onPointerDown={e => grab(e, b, false)} onDoubleClick={() => { if (canEdit(b)) setEdit(b.s.id); else if (b.s.kind === 'items') frameCut(b.s.id) }}>
      {edit === b.s.id ? b.o.card ? <CardEdit s={b.s} w={b.w} k={k} done={() => setEdit(e => e === b.s.id ? null : e)} /> : <CapInput s={b.s} font={(times.get(b.s.id)?.[2] ?? 72) / 1.18 * k} done={() => setEdit(e => e === b.s.id ? null : e)} /> : sel?.id === b.s.id && <i onPointerDown={e => grab(e, b, true)} />}
    </div>)}
  </div>
}
let mc: CanvasRenderingContext2D
const measure = () => mc ??= document.createElement('canvas').getContext('2d')!

/** 자막 글 고치기. Enter 확정, Shift+Enter 줄바꿈, Esc 취소 */
export function CapInput({ s, done, font }: { s: Sel; done?: () => void; font?: number }) {
  const text = useStore(x => find(x.cfg, s)?.text ?? ''), [v, setV] = useState(text.replaceAll('\\N', '\n')), began = useRef(false), base = useRef(S.cfg)
  useEffect(() => { if (!began.current) setV(text.replaceAll('\\N', '\n')) }, [text])
  const end = (keep: boolean) => { if (began.current) { began.current = false; if (!keep) live(base.current); drop() } done?.() }
  const latest = useRef(end); latest.current = end
  useEffect(() => () => latest.current(true), []) // 고치는 중에 자막이 화면에서 사라져도 고친 글을 남긴다
  return <textarea aria-label="글 편집" className="capinput" style={font ? { fontSize: Math.max(font, 13) } : undefined} autoFocus={!!done} value={v} rows={Math.max(v.split('\n').length, 1)} onPointerDown={e => e.stopPropagation()}
    onFocus={e => { if (done) e.target.select() }}
    onChange={e => { if (!began.current) { began.current = true; base.current = S.cfg; hold() } setV(e.target.value); live(patch(S.cfg, s, { text: e.target.value.replaceAll('\n', '\\N') })) }}
    onBlur={() => end(true)} onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur() }
      if (e.key === 'Escape') { end(false); (e.target as HTMLElement).blur() }
    }} />
}
export function Transport({ lat, setLat }: { lat: number; setLat: (n: number) => void }) {
  const T = useTime(), [on, setOn] = useState(false), [, tick] = useState(0); useEffect(() => player?.onTime(() => setOn(player.playing)), []); useStore(s => s)
  const p = placed(), tot = p.length ? p.at(-1)!.off + p.at(-1)!.dd : 0
  const vol = (v: number, muted = false) => { player.setVolume(v, muted); tick(n => n + 1) }, quiet = !!player && (player.muted || !player.volume), none = !p.length
  return <div className="transport">
    <div className="moves"><button disabled={none} aria-label="앞 컷" title="앞 컷으로 (↑)" onClick={() => player.cut(-1)}><Icon name="prevCut" /></button><button disabled={none} title="5초 뒤로" onClick={() => player.skip(-5)}>-5초</button>
    <button className="play" aria-label={on ? '일시 정지' : '재생'} title="재생/정지 (Space)" onClick={() => player.toggle()}><Icon name={on ? 'pause' : 'play'} size={18} /></button>
      <button disabled={none} title="5초 앞으로" onClick={() => player.skip(5)}>+5초</button><button disabled={none} aria-label="다음 컷" title="다음 컷으로 (↓)" onClick={() => player.cut(1)}><Icon name="nextCut" /></button></div>
    <div className="time"><b>{clock(T)}</b><span>{clock(tot)}</span><button className="framebtn" disabled={!p.length} title="지금 컷에서 보일 곳을 원본 전체를 보면서 골라요" onClick={() => frameCut()}><Icon name="portrait" size={14} />구도</button></div>
    <div className="settings"><div className="volume"><button aria-label={quiet ? '소리 켜기' : '소리 끄기'} title="소리 끄기/켜기 (M)" onClick={() => vol(player.volume || 1, !quiet)}><Icon name={quiet ? 'muted' : 'volume'} /></button>
      <input type="range" aria-label="듣는 소리 크기" title={`듣는 소리 ${Math.round((player?.volume ?? 1) * 100)}% (완성본 소리는 그대로예요)`} min={0} max={1} step={0.01} value={quiet ? 0 : player?.volume ?? 1} onChange={e => vol(+e.target.value)} onKeyDown={e => e.stopPropagation()} onPointerUp={e => e.currentTarget.blur()} /></div>
    <select value={player?.rate ?? 1} title="재생 속도" onChange={e => { player.setRate(+e.target.value); tick(n => n + 1) }}>{[0.25, 0.5, 0.75, 1, 1.5, 2].map(r => <option key={r} value={r}>{r}배</option>)}</select>
    <label className="mute" title="스탬프를 누르는 반응이 늦는 만큼 앞당겨요"><span>반응 보정 </span><input type="number" step={10} min={0} max={500} value={lat} onChange={e => setLat(+e.target.value)} />ms</label></div>
  </div>
}
export { commit }
