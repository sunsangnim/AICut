import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { api, fileName, isAudio, isImage, isVideo, mediaUrl } from './api'
import { sampleOf } from '../../core/effects'
import { addClip, dropFiles, dropped, wearSample } from './actions'
import { addAny, pickEffects, pickFonts, useExtras } from './extras'
import { fail, load, S, set, useStore, placed } from './store'
import { addFiles, I } from './image'
import { player } from './player'
import { setFolders, usePrefs } from './prefs'

interface Entry { name: string; path: string; dir: boolean; big: boolean }
export function Library() {
  const roots = usePrefs(s => s.folders), { n } = useExtras(), [dir, setDir] = useState(''), [list, setList] = useState<Entry[]>([]), [gone, setGone] = useState(false), [q, setQ] = useState(''), audio = useRef<HTMLAudioElement>(null), [hear, setHear] = useState('')
  useEffect(() => { if (roots.length && !roots.some(r => dir.startsWith(r))) setDir(roots[0]) }, [roots])
  useEffect(() => { if (dir) api.list(dir).then(l => { setGone(!l); setList(l ?? []) }).catch(e => { setList([]); fail(e) }) }, [dir, n])
  const [menu, setMenu] = useState(false), [over, setOver] = useState(false)
  const add = (l: string[]) => addAny(l, dir).then(r => { if (r?.folders.length) setDir(r.folders[0]) })
  useEffect(() => { if (!menu) return; const f = () => setMenu(false); addEventListener('click', f); return () => removeEventListener('click', f) }, [menu])
  const root = roots.filter(r => dir.startsWith(r)).sort((a, b) => b.length - a.length)[0] ?? '', up = dir !== root && dir.slice(0, dir.lastIndexOf('\\'))
  const save = setFolders
  const listen = (p: string) => { const a = audio.current!; if (hear === p) { a.pause(); setHear(''); return } a.src = mediaUrl(p); a.play(); setHear(p) }
  const isWork = (e: Entry) => /\.json$/i.test(e.path)
  const use = (e: Entry) => e.dir ? setDir(e.path) : isWork(e) ? load(api.open(e.path)) : insert([e.path])
  const insert = (l: string[]) => {
    if (I.on) return void addFiles(l)
    const fx = l.filter(sampleOf); if (fx.length) { fx.forEach(f => wearSample(f)); l = l.filter(f => !fx.includes(f)); if (!l.length) return }
    const m = S.sel?.kind === '_stamps' && S.cfg._stamps.find((x: any) => x._id === S.sel!.id), p = placed()
    dropFiles(l, m ? p[m.item].off + p[m.item].lead + m.t - p[m.item].a : player.T)
  }
  const matches = list.filter(e => e.name.toLowerCase().includes(q.toLowerCase()))
  // Ctrl+클릭은 하나씩, Shift+클릭은 마지막에 누른 것부터 그 줄까지. 고른 순서대로 들어간다
  const [picked, setPicked] = useState<string[]>([]), from = useRef(''), can = (e: Entry) => !e.dir && !isWork(e)
  useEffect(() => { setPicked([]); from.current = '' }, [dir, q])
  const pick = (ev: React.MouseEvent, e: Entry) => {
    if (e.dir) return setDir(e.path)
    const ctrl = ev.ctrlKey || ev.metaKey
    if (!can(e) || (!ctrl && !ev.shiftKey && (ev.target as Element).closest('button'))) return
    const a = matches.findIndex(x => x.path === from.current), b = matches.indexOf(e)
    if (ev.shiftKey && a >= 0) {
      const l = matches.slice(Math.min(a, b), Math.max(a, b) + 1).filter(can).map(x => x.path); if (a > b) l.reverse()
      return setPicked(ctrl ? [...new Set([...picked, ...l])] : l)
    }
    from.current = e.path
    setPicked(!ctrl ? [e.path] : picked.includes(e.path) ? picked.filter(x => x !== e.path) : [...picked, e.path])
  }
  // 빈 곳이나 왼쪽 여백에서 끌면 박스에 걸친 줄을 고른다. Ctrl, Shift 는 고른 것에 더하기
  // 고르는 도중에 '골랐어요' 줄이 생기면 목록이 밀리므로 끝날 때까지 bar 를 그대로 둔다
  const files = useRef<HTMLDivElement>(null), [box, setBox] = useState<{ x: number; y: number; w: number; h: number; bar: boolean } | null>(null)
  const lasso = (e: React.PointerEvent) => {
    const el = files.current!, r0 = el.getBoundingClientRect()
    if (e.button || e.target !== el || e.clientX >= r0.left + el.clientWidth) return
    const keep = e.ctrlKey || e.metaKey || e.shiftKey ? picked : [], bar = picked.length > 1
    const at = (cx: number, cy: number) => { const r = el.getBoundingClientRect(); return [Math.min(Math.max(cx - r.left, 0), el.clientWidth), Math.min(Math.max(cy - r.top, 0), el.clientHeight) + el.scrollTop] }
    const [x0, y0] = at(e.clientX, e.clientY); let cx = e.clientX, cy = e.clientY, on = false, raf = 0
    const draw = () => {
      const [x, y] = at(cx, cy), top = Math.min(y0, y), end = Math.max(y0, y)
      setBox({ x: Math.min(x0, x), y: top, w: Math.abs(x - x0), h: end - top, bar })
      const l = [...el.querySelectorAll<HTMLElement>('[data-pick]')].filter(f => f.offsetTop < end && f.offsetTop + f.offsetHeight > top).map(f => f.dataset.pick!)
      from.current = l[0] ?? ''; setPicked([...new Set([...keep, ...l])])
    }
    const roll = () => {
      const r = el.getBoundingClientRect(), d = cy < r.top + 16 ? cy - r.top - 16 : cy > r.bottom - 16 ? cy - r.bottom + 16 : 0, was = el.scrollTop
      if (d) { el.scrollTop += Math.max(-18, Math.min(18, d / 2)); if (el.scrollTop !== was) draw() }
      raf = requestAnimationFrame(roll)
    }
    const move = (m: PointerEvent) => {
      cx = m.clientX; cy = m.clientY
      if (!on) { if (Math.hypot(cx - e.clientX, cy - e.clientY) < 4) return; on = true; raf = requestAnimationFrame(roll) }
      draw()
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); cancelAnimationFrame(raf); setBox(null)
      if (!on) setPicked(keep)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  return <div className={'lib' + (over ? ' over' : '')} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={e => { setOver(false); if (e.dataTransfer.types.includes('Files')) add(dropped(e)) }}>
    <div className="ptitle"><span className="tab"><Icon name="library" />소스</span> <span className="mute">{matches.length}개</span></div>
    <div className="row"><select aria-label="소스 폴더" value={root} onChange={e => setDir(e.target.value)}>{roots.map(r => <option key={r} value={r}>{fileName(r)}</option>)}</select>
      <button title="소스, 글꼴, 효과 추가" aria-expanded={menu} onClick={e => { e.stopPropagation(); setMenu(!menu) }}><Icon name="plus" size={14} />추가</button>
      {menu && <div className="menu"><button onClick={async () => add(await api.pick('source'))}>소스 파일<small>지금 연 폴더로 복사해요</small></button><button onClick={async () => add(await api.pick('folder'))}>소스 폴더<small>폴더를 목록에 등록해요</small></button><button onClick={pickFonts}>글꼴<small>ttf, otf</small></button><button onClick={pickEffects}>효과<small>배경을 뺀 효과 영상, 효과 파일</small></button></div>}
      {roots.length > 1 && <button aria-label="폴더 목록에서 빼기" title="목록에서 빼기 (파일은 그대로)" onClick={() => { const n = roots.filter(r => r !== root); save(n); setDir(n[0]) }}><Icon name="close" size={14} /></button>}</div>
    <label className="search"><Icon name="search" /><input aria-label="소스 찾기" placeholder="이 폴더에서 찾기" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.stopPropagation()} /></label>
    {(box ? box.bar : picked.length > 1) && <div className="row picked"><span className="grow">{picked.length}개 골랐어요</span><button className="primary" title="재생 위치에 고른 순서대로 넣기" onClick={() => insert(picked)}>넣기</button><button onClick={() => setPicked([])}>해제</button></div>}
    <div className="files" ref={files} onPointerDown={lasso}>
      {box && <div className="lasso" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      {up && <div className="file" onClick={() => setDir(up)}><Icon name="back" />{fileName(up)}</div>}
      {!matches.length && <p className="hint">{gone ? '이 폴더를 찾지 못했어요. 폴더 버튼으로 다시 등록하거나 설정의 경로를 확인해 주세요.' : q ? '이름이 맞는 소스가 없어요.' : '폴더가 비어 있어요. 파일을 여기로 끌어다 놓으면 들어가요.'}</p>}
      {matches.map(e => <div key={e.path} data-pick={can(e) ? e.path : undefined} className={picked.includes(e.path) ? 'file on' : 'file'} aria-selected={picked.includes(e.path)} title={e.dir ? e.name : `${e.name}\n두 번 누르거나 끌어서 넣기\nCtrl, Shift 를 누르고 누르면 여러 개 고르기\n왼쪽 여백이나 빈 곳에서 끌면 박스로 고르기`} draggable={!e.dir}
        onDragStart={d => { const l = picked.includes(e.path) ? picked : [e.path]; if (l !== picked) setPicked(l); d.dataTransfer.setData('application/x-source', l.join('\n')); d.dataTransfer.effectAllowed = 'copy' }} onClick={ev => pick(ev, e)} onDoubleClick={ev => !e.dir && !ev.ctrlKey && !ev.shiftKey && use(e)}>
        {e.dir ? <span className="ic"><Icon name="folder" size={19} /></span> : isImage(e.path) ? <img loading="lazy" src={mediaUrl(e.path)} /> : isAudio(e.path) ? <button className="ic" aria-label={hear === e.path ? '멈추기' : '미리 듣기'} title={hear === e.path ? '멈추기' : '미리 듣기'} onClick={x => { if (!x.ctrlKey && !x.shiftKey) listen(e.path) }} onDoubleClick={x => x.stopPropagation()}><Icon name={hear === e.path ? 'stop' : 'play'} /></button> : isVideo(e.path) && !e.big ? <video preload="metadata" muted src={mediaUrl(e.path) + '#t=0.5'} onMouseEnter={x => x.currentTarget.play().catch(() => {})} onMouseLeave={x => x.currentTarget.pause()} /> : <span className="ic"><Icon name={isVideo(e.path) ? 'video' : 'doc'} /></span>}
        <span className="nm">{e.name}{!e.dir && <small>{isVideo(e.path) ? '영상' : isAudio(e.path) ? '소리' : isImage(e.path) ? '이미지' : '작업'} · {e.name.split('.').pop()?.toUpperCase()}</small>}</span>{isVideo(e.path) && !sampleOf(e.path) && <button className="mini" title="맨 뒤에 컷으로 붙이기" onClick={x => { if (!x.ctrlKey && !x.shiftKey) addClip(e.path) }}>컷</button>}{sampleOf(e.path) && <button className="mini" title="고른 자막에 이 효과를 입히고 바로 틀어 봐요" onClick={x => { if (!x.ctrlKey && !x.shiftKey) wearSample(e.path) }}>입히기</button>}</div>)}
    </div><audio ref={audio} onEnded={() => setHear('')} />
  </div>
}
