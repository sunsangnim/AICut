import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { api, fileName, isAudio, isImage, isVideo, mediaUrl } from './api'
import { addClip, dropFile, dropped } from './actions'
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
  const use = (e: Entry) => {
    if (e.dir) return setDir(e.path)
    if (/\.json$/i.test(e.path)) return load(api.open(e.path))
    if (I.on) return void addFiles([e.path])
    const m = S.sel?.kind === '_stamps' && S.cfg._stamps.find((x: any) => x._id === S.sel!.id), p = placed()
    dropFile(e.path, m ? p[m.item].off + p[m.item].lead + m.t - p[m.item].a : player.T)
  }
  const matches = list.filter(e => e.name.toLowerCase().includes(q.toLowerCase()))
  return <div className={'lib' + (over ? ' over' : '')} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={e => { setOver(false); if (e.dataTransfer.types.includes('Files')) add(dropped(e)) }}>
    <div className="ptitle"><span className="tab"><Icon name="library" />소스</span> <span className="mute">{matches.length}개</span></div>
    <div className="row"><select aria-label="소스 폴더" value={root} onChange={e => setDir(e.target.value)}>{roots.map(r => <option key={r} value={r}>{fileName(r)}</option>)}</select>
      <button title="소스, 글꼴, 효과 추가" aria-expanded={menu} onClick={e => { e.stopPropagation(); setMenu(!menu) }}><Icon name="plus" size={14} />추가</button>
      {menu && <div className="menu"><button onClick={async () => add(await api.pick('source'))}>소스 파일<small>지금 연 폴더로 복사해요</small></button><button onClick={async () => add(await api.pick('folder'))}>소스 폴더<small>폴더를 목록에 등록해요</small></button><button onClick={pickFonts}>글꼴<small>ttf, otf</small></button><button onClick={pickEffects}>효과<small>배경을 뺀 효과 영상, 효과 파일</small></button></div>}
      {roots.length > 1 && <button aria-label="폴더 목록에서 빼기" title="목록에서 빼기 (파일은 그대로)" onClick={() => { const n = roots.filter(r => r !== root); save(n); setDir(n[0]) }}><Icon name="close" size={14} /></button>}</div>
    <label className="search"><Icon name="search" /><input aria-label="소스 찾기" placeholder="이 폴더에서 찾기" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.stopPropagation()} /></label>
    <div className="files">
      {up && <div className="file" onClick={() => setDir(up)}><Icon name="back" />{fileName(up)}</div>}
      {!matches.length && <p className="hint">{gone ? '이 폴더를 찾지 못했어요. 폴더 버튼으로 다시 등록하거나 설정의 경로를 확인해 주세요.' : q ? '이름이 맞는 소스가 없어요.' : '폴더가 비어 있어요. 파일을 여기로 끌어다 놓으면 들어가요.'}</p>}
      {matches.map(e => <div key={e.path} className="file" title={e.dir ? e.name : `${e.name}\n두 번 누르거나 끌어서 넣기`} draggable={!e.dir}
        onDragStart={d => { d.dataTransfer.setData('application/x-source', e.path); d.dataTransfer.effectAllowed = 'copy' }} onClick={() => e.dir && setDir(e.path)} onDoubleClick={() => !e.dir && use(e)}>
        {e.dir ? <span className="ic"><Icon name="folder" size={19} /></span> : isImage(e.path) ? <img loading="lazy" src={mediaUrl(e.path)} /> : isAudio(e.path) ? <button className="ic" aria-label={hear === e.path ? '멈추기' : '미리 듣기'} title={hear === e.path ? '멈추기' : '미리 듣기'} onClick={() => listen(e.path)} onDoubleClick={x => x.stopPropagation()}><Icon name={hear === e.path ? 'stop' : 'play'} /></button> : isVideo(e.path) && !e.big ? <video preload="metadata" muted src={mediaUrl(e.path) + '#t=0.5'} onMouseEnter={x => x.currentTarget.play().catch(() => {})} onMouseLeave={x => x.currentTarget.pause()} /> : <span className="ic"><Icon name={isVideo(e.path) ? 'video' : 'doc'} /></span>}
        <span className="nm">{e.name}{!e.dir && <small>{isVideo(e.path) ? '영상' : isAudio(e.path) ? '소리' : isImage(e.path) ? '이미지' : '작업'} · {e.name.split('.').pop()?.toUpperCase()}</small>}</span>{isVideo(e.path) && <button className="mini" title="맨 뒤에 컷으로 붙이기" onClick={() => addClip(e.path)}>컷</button>}</div>)}
    </div><audio ref={audio} onEnded={() => setHear('')} />
  </div>
}
