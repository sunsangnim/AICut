import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { api, clock, fileName, mediaUrl } from './api'
import { addClip, dropFile, draft, lastWide, onAskRange, remove, render, split, stamp, unstamp } from './actions'
import { CardBox, openCard } from './CardBox'
import { Camera } from './Camera'
import { Chat } from './Chat'
import { GetButton } from './Download'
import * as Img from './image'
import { ImagePanel } from './ImagePanel'
import { ImageStage, ImageTop } from './ImageStage'
import { Inspector } from './Inspector'
import { Library } from './Library'
import { player } from './player'
import { loadPrefs, openSettings, usePrefs } from './prefs'
import { Preview, Transport } from './Preview'
import { checkOutside, load, redo, S, set, total, undo, useStore, fail } from './store'
import { PackAsk } from './packs'
import { Settings } from './Settings'
import { Setup } from './Setup'
import { Timeline } from './Timeline'
import { UpdateAsk, UpdateButton } from './update'
import { playLong } from './longvideo'

function Split({ on, dir }: { on: (n: number) => void; dir: 1 | -1 | 0 }) { // dir 0 = 위아래
  return <div className={dir ? 'split' : 'split h'} onPointerDown={e => {
    const panel = dir === 1 ? e.currentTarget.previousElementSibling! : e.currentTarget.nextElementSibling!
    const v = dir ? panel.clientWidth : panel.clientHeight
    const s = dir ? e.clientX : e.clientY; e.preventDefault()
    const m = (x: PointerEvent) => on(v + (dir ? (x.clientX - s) * dir : s - x.clientY)), u = () => { removeEventListener('pointermove', m); removeEventListener('pointerup', u) }
    addEventListener('pointermove', m); addEventListener('pointerup', u)
  }} />
}
const keep = (k: string, d: number) => { const [v, s] = useState(() => +(localStorage.getItem(k) ?? d)); return [v, (n: number) => { s(n); localStorage.setItem(k, String(n)) }] as const }

export function App() {
  const project = useStore(s => s.project), jobs = useStore(s => s.jobs), toasts = useStore(s => s.toasts), un = useStore(s => s.undo.length), re = useStore(s => s.redo.length), saving = useStore(s => s.saving), sel = useStore(s => s.sel)
  const [l, setL] = keep('w.l', 276), [r, setR] = keep('w.r', 360), [b, setB] = keep('w.b', 336), [lat, setLat] = keep('lat', 100), [range, setRange] = useState<[number, number] | null>(null)
  const [menu, setMenu] = useState(false), [recent, setRecent] = useState<string[]>([]), [make, setMake] = useState(false), [pickR, setPickR] = useState<{ src: string; m: any; wide?: boolean } | null>(null)
  const latest = useRef(lat); latest.current = lat
  useEffect(() => { onAskRange((src, m, wide) => setPickR({ src, m, wide })) }, [])
  useEffect(() => { setRange(null); Img.follow() }, [project?.spec])
  const img = Img.useImage(s => s.on), tab = usePrefs(s => s.tab), first = usePrefs(s => s.ready && !s.setup)
  useEffect(() => { loadPrefs().then(async c => { const f = c.recent[0]; if (c.general.openLast && f && !S.project && await api.exists(f)) load(api.open(f)) }).catch(fail) }, [])
  useEffect(() => { document.title = project ? `${project.stem} - AICut` : 'AICut' }, [project])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if ((e.ctrlKey || e.metaKey) && e.code === 'Comma' && !document.querySelector('.modal')) { e.preventDefault(); return openSettings('general') }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'range') return
      const c = e.ctrlKey || e.metaKey, hit = (f: () => void) => { e.preventDefault(); f() }
      if (!S.project || document.querySelector('.modal')) return
      if (Img.I.on) return Img.key(e, hit)
      if (c && e.code === 'KeyZ') return hit(e.shiftKey ? redo : undo)
      if (c && e.code === 'KeyY') return hit(redo)
      if (c) return
      if (e.code === 'Space') hit(() => player.toggle())
      else if (e.code === 'KeyK' && !e.repeat) hit(() => stamp(latest.current))
      else if (e.code === 'KeyZ') hit(unstamp)
      else if (e.code === 'KeyS') hit(split)
      else if (e.code === 'Delete' || e.code === 'Backspace') hit(() => remove(S.sel))
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') hit(() => player.seek(player.T + (e.code === 'ArrowLeft' ? -1 : 1) * (e.altKey ? 1 / 60 : e.shiftKey ? 0.1 : 0.5)))
      else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') hit(() => player.cut(e.code === 'ArrowUp' ? -1 : 1))
      else if (e.code === 'KeyM' && !e.repeat) hit(() => { player.setVolume(player.volume, !player.muted); set({}) })
      else if (e.code === 'End') hit(() => player.seek(total()))
      else if (e.code === 'Home') hit(() => player.seek(0))
      else if (e.code === 'Escape') hit(() => { set({ sel: null }); setRange(null) })
    }
    const f = () => { checkOutside(); Img.checkOutside() }, no = (e: DragEvent) => e.preventDefault()
    const paste = (e: ClipboardEvent) => { const g = [...e.clipboardData?.files ?? []].filter(x => x.type.startsWith('image/')); if (Img.I.on && g.length && !(e.target as HTMLElement).closest?.('.chat,textarea,input')) { e.preventDefault(); g.forEach(Img.pasteImage) } }
    addEventListener('paste', paste)
    addEventListener('keydown', k); addEventListener('focus', f); addEventListener('dragover', no); addEventListener('drop', no)
    return () => { removeEventListener('paste', paste); removeEventListener('keydown', k); removeEventListener('focus', f); removeEventListener('dragover', no); removeEventListener('drop', no) }
  }, [])
  // 지운 작업은 숨기기만 한다 (드라이브가 잠깐 빠진 것일 수도 있다)
  const openMenu = () => { api.settings().then(async s => { const on = await Promise.all(s.recent.map((f: string) => api.exists(f))); setRecent(s.recent.filter((_: string, n: number) => on[n])) }).catch(fail); setMenu(m => !m) }
  const [panel, setPanel] = useState('monitor')
  const activate = (e: React.SyntheticEvent) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>('[data-panel]')?.dataset.panel
    if (name) setPanel(name)
  }
  return <div className="app" data-active={panel} onPointerDownCapture={activate} onFocusCapture={activate} onClick={() => menu && setMenu(false)} style={{ '--left': `${Math.max(l, 174)}px`, '--right': `${Math.max(r, 266)}px`, '--bottom': `${Math.max(b, 215)}px` } as React.CSSProperties}>
    <header>
      <img className="brand" src={new URL('../../../assets/icon.svg', import.meta.url).href} alt="AICut" />
      <button className="open" aria-expanded={menu} onClick={e => { e.stopPropagation(); openMenu() }}><Icon name="folder" />작업 열기<Icon name="down" size={13} /></button><button onClick={() => setMake(true)}><Icon name="plus" />새 작업</button>
      {menu && <div className="menu"><button onClick={async () => { const [f] = await api.pick('project'); if (f) load(api.open(f)) }}>파일에서 고르기…</button>{recent.map(f => <button key={f} title={f} onClick={() => load(api.open(f))}>{fileName(f).replace('.compose.json', '')}<small>{f.split('\\').at(-3)}</small></button>)}</div>}
      <b title={project?.stem}>{project?.stem}</b>{project && <span className="saved">{!saving && <Icon name="check" size={14} />}{saving ? '저장 중' : '자동 저장됨'}</span>}<span className="grow" />
      <div className="jobs" aria-live="polite">{jobs.map(j => <span key={j.id} className="job">{j.label}{j.stage && ` · ${j.stage}`}{j.progress != null && <><progress value={j.progress} /> {Math.round(j.progress * 100)}%</>}<button onClick={() => api.cancel(j.id)}>취소</button></span>)}</div>
      <button onClick={async () => { const [f] = await api.pick('file'); if (f) addClip(f) }}><Icon name="video" />영상 불러오기</button><GetButton /><UpdateButton /><button aria-label="설정" title="설정 (Ctrl+,)" onClick={() => openSettings('general')}><Icon name="gear" /></button>
    </header>
    <aside data-panel="sources"><Library key={String(first)} /></aside><Split on={setL} dir={1} />
    <main data-panel="monitor" className={img ? 'img' : ''}>
      <div className="ptitle"><button className={img ? 'tab off' : 'tab'} aria-pressed={!img} onClick={() => Img.show(false)}><Icon name="monitor" />미리보기</button><button className={img ? 'tab' : 'tab off'} aria-pressed={img} onClick={() => Img.show(true)}><Icon name="image" />이미지</button>{img ? <ImageTop /> : project && <span className="mute">{project.stem}</span>}<span className="edgeWarning">가장자리에 가까워요</span></div>
      <Preview /><Transport lat={lat} setLat={setLat} />{img && <ImageStage />}</main><Split on={setR} dir={-1} />
    <aside data-panel="chat" className="right"><Chat /></aside>
    <Split on={setB} dir={0} />
    <footer data-panel="timeline" className={img ? 'img' : ''}>{img && <ImagePanel />}
      <div className="tools"><span className="tab"><Icon name="timeline" />타임라인</span><button disabled={!project} onClick={draft} title="고른 컷, 또는 자막이 없는 컷 전부"><Icon name="caption" />자막 초안</button><button disabled={!project} onClick={() => stamp(lat)}><Icon name="marker" />스탬프 <kbd>K</kbd></button><button disabled={!project} title="후원 알림을 카드로 만들어 재생 위치에 넣어요" onClick={() => openCard()}><Icon name="card" />도네카드</button><button disabled={!project} onClick={split}><Icon name="split" />나누기 <kbd>S</kbd></button>
        <button disabled={!un} onClick={undo} title="Ctrl+Z"><Icon name="back" />되돌리기</button><button disabled={!re} onClick={redo} title="Ctrl+Y"><Icon name="next" />다시</button><button className="danger" disabled={!sel} onClick={() => remove(sel)}><Icon name="trash" />지우기</button><span className="grow" />
        {range && range[1] - range[0] > 0.1 ? <button onClick={() => render(range)}>구간 렌더 {clock(range[0])}~{clock(range[1])}</button> : <button disabled={!project} title="시간 줄에서 Shift를 누르고 끌면 구간을 고를 수 있어요. 안 고르면 재생 위치 앞뒤 2초예요" onClick={() => render([Math.max(player.T - 2, 0), Math.min(player.T + 2, total())])}>구간 렌더</button>}
        <button className="primary" disabled={!project} onClick={() => render()}><Icon name="export" />렌더</button></div>
      <Inspector /><Timeline range={range} setRange={setRange} />
    </footer>
    <div className="toasts" aria-live="polite">{toasts.map(t => <div key={t.id} className={t.bad ? 'bad' : ''}><Icon name={t.bad ? "info" : "check"} /><span>{t.text}</span>{t.path && <button onClick={() => api.reveal(t.path)}>폴더에서 보기</button>}{t.bad && <button onClick={() => api.log()}>로그</button>}<button aria-label="알림 닫기" title="알림 닫기" onClick={() => set({ toasts: S.toasts.filter(x => x !== t) })}><Icon name="close" /></button></div>)}</div>
    <Camera /><CardBox /><PackAsk />{first && <Setup />}{tab && !first && <Settings />}<UpdateAsk />{make && <NewWork done={() => setMake(false)} />}{pickR && <RangePick {...pickR} done={() => setPickR(null)} />}
  </div>
}
function NewWork({ done }: { done: () => void }) {
  const [n, setN] = useState(''), [wide, setWide] = useState(false), go = async () => { if (!n.trim()) return; lastWide(wide); await load(api.create(n, wide)); done() }
  return <div className="modal"><div className="create" role="dialog" aria-label="새 작업"><h3>새 작업</h3><label htmlFor="work">작업 이름</label><input id="work" autoFocus value={n} placeholder="예) 여름 여행" onChange={e => setN(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(); if (e.key === 'Escape') done() }} />
    <span>화면 비율</span><div className="row"><button className={wide ? '' : 'on'} onClick={() => setWide(false)}><Icon name="portrait" size={23} />쇼츠 · 9:16</button><button className={wide ? 'on' : ''} onClick={() => setWide(true)}><Icon name="wide" size={23} />롱폼 · 16:9</button></div><div className="row"><span className="grow" /><button onClick={done}>닫기</button><button className="primary" disabled={!n.trim()} onClick={go}>만들기</button></div></div></div>
}
/** 긴 다시보기에서 쓸 구간 고르기 (원본 자리에서 바로 튼다) */
function RangePick({ src, m, wide, done }: { src: string; m: any; wide?: boolean; done: () => void }) {
  const dur = m.dur
  const v = useRef<HTMLVideoElement>(null), [a, setA] = useState<number | null>(null), [b, setB] = useState<number | null>(null), [go, setGo] = useState('')
  const parse = (s: string) => { const p = s.trim().split(':').map(Number); return p.some(Number.isNaN) ? null : p.reduce((x, y) => x * 60 + y, 0) }, ok = a != null && b != null && b - a > 0.3 && b - a <= 600
  useEffect(() => { if (m.frag) return playLong(v.current!, src, m, fail); v.current!.src = mediaUrl(src) }, [src])
  const jump = (d: number) => { v.current!.currentTime += d }
  return <div className="modal"><div className="wide" role="dialog" aria-label="쓸 구간 고르기"><h3>쓸 구간 고르기 <span className="mute">{fileName(src)} · {clock(dur)}</span></h3><video ref={v} controls />
    <div className="row">{[-60, -10, -1, 1, 10, 60].map(d => <button key={d} onClick={() => jump(d)}>{d > 0 ? '+' : ''}{d}초</button>)}<input aria-label="시각으로 이동" placeholder="1:23:45로 이동" value={go} onChange={e => setGo(e.target.value)} onKeyDown={e => { const t = parse(go); if (e.key === 'Enter' && t != null) v.current!.currentTime = t }} /></div>
    <div className="row"><button className="on" onClick={() => setA(v.current!.currentTime)}>여기부터 {a != null && clock(a)}</button><button className="on" onClick={() => setB(v.current!.currentTime)}>여기까지 {b != null && clock(b)}</button>
      <span className="mute">{a != null && b != null ? (b - a > 600 ? '10분 이내로 골라 주세요' : b - a > 0.3 ? `${(b - a).toFixed(1)}초` : b > a ? '0.3초보다 길게 골라 주세요' : '끝을 시작 뒤로 옮겨 주세요') : '10분까지 가져올 수 있어요'}</span><span className="grow" /><button onClick={done}>닫기</button><button className="primary" disabled={!ok} onClick={() => { addClip(src, [a!, b!], wide); done() }}>이 구간 가져오기</button></div></div></div>
}
export { dropFile }
