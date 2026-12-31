import { AIS, type AiId, linkPaths, plainLinks } from '../../core/ai'
import { AiIcon } from './AiIcon'
import { C, connected, openSettings, setWho, usePrefs } from './prefs'
import { dressCards } from './CardBox'
import { askedToFind, askedToGet, askedToGetSome } from '../../core/download'
import { canGet, getNew, openGet } from './Download'
import { Icon } from './Icon'
import { ModelPick } from './ModelPick'
import { useEffect, useRef, useState } from 'react'
import { ensureIds, merge3, same } from '../../core/merge'
import { api, fileName, isImage, mediaUrl } from './api'
import { context, dropped } from './actions'
import * as Img from './image'
import { commit, fail, S, toast, useStore } from './store'

interface Msg { who: 'me' | AiId | 'note'; text: string; files?: string[] }
const NAME = { me: '나', note: '', ...Object.fromEntries(AIS.map(a => [a.id, a.name])) } as Record<Msg['who'], string>
const key = (spec: string) => 'chat:' + spec
/** 답 안에 적힌 사진 경로 (AI가 만든 사진을 바로 보여 준다) */
const pics = (t: string, base: string) => [...new Set([...linkPaths(t).matchAll(/(?:[A-Za-z]:[\\/]|(?:source|사용소스|썸네일|render|\.edit)[\\/])[^\n"'`<>|*?()]+?\.(?:png|jpe?g|webp|gif)/gi)].map(m => /^[a-z]:/i.test(m[0]) ? m[0] : `${base}\\${m[0].replaceAll('/', '\\')}`))]

export function Chat() {
  const project = useStore(s => s.project), ready = usePrefs(s => s.ready), ais = connected(usePrefs(s => s.ais)), want = usePrefs(s => s.ai), who = (ais.find(a => a.id === want) ?? ais[0])?.id as AiId | undefined, [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(''), [files, setFiles] = useState<string[]>([])
  const [busy, setBusy] = useState(''), [zoom, setZoom] = useState(''), [over, setOver] = useState(false), end = useRef<HTMLDivElement>(null), pick = useRef<HTMLInputElement>(null)
  const sess = useRef<Record<string, { id?: string; seen: number }>>({}), spec = project?.spec
  useEffect(() => { let d: any = {}; try { d = JSON.parse(localStorage.getItem(key(spec ?? '')) ?? '{}') } catch { /* 처음 */ } setMsgs(d.msgs ?? []); sess.current = d.sess ?? {}; setFiles([]) }, [spec])
  useEffect(() => { if (spec && !busy) localStorage.setItem(key(spec), JSON.stringify({ msgs: msgs.slice(-200), sess: sess.current })) }, [msgs, busy])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs, busy])
  // 창이나 입력 영역의 높이가 바뀌어도 마지막 답변을 보고 있었다면 그대로 유지해요.
  useEffect(() => {
    const list = end.current!.parentElement!
    let atEnd = true
    const scroll = () => { atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 3 }
    const resize = new ResizeObserver(() => { if (atEnd) list.scrollTop = list.scrollHeight })
    list.addEventListener('scroll', scroll)
    resize.observe(list)
    return () => { list.removeEventListener('scroll', scroll); resize.disconnect() }
  }, [])
  const now = useRef<AiId>('claude'), fresh = useRef(true)
  useEffect(() => window.bridge.onAi(e => {
    if (e.type === 'tool') { fresh.current = true; return setBusy(e.text) }
    if (e.type === 'new') { fresh.current = true; return }
    const start = fresh.current; fresh.current = false; setBusy('답하는 중')
    setMsgs(m => start || m.at(-1)?.who !== now.current ? [...m, { who: now.current, text: e.text }] : [...m.slice(0, -1), { ...m.at(-1)!, text: m.at(-1)!.text + e.text }])
  }), [])

  const attach = (l: string[]) => setFiles(f => [...new Set([...f, ...l])])
  const paste = async (e: React.ClipboardEvent) => {
    const fs = [...e.clipboardData.files]; if (!fs.length || !project) return
    e.preventDefault()
    for (const f of fs) { const p = window.bridge.pathOf(f); attach([p || await api.paste(project.base, new Uint8Array(await f.arrayBuffer()), f.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png')]) }
  }
  const send = async () => {
    const q = text.trim(); if ((!q && !files.length) || busy) return
    const link = canGet && !files.length && askedToGet(q); if (link) { setText(''); return openGet(link) } // 받기는 AI를 거치지 않는다
    if (canGet && !files.length && askedToGetSome(q)) { setText(''); return openGet() } // 주소는 받기 창에서 묻는다
    const find = canGet && !files.length && askedToFind(q); if (find) { setText(''); return find.latest ? getNew(find.who) : openGet(find.who) }
    if (!project) return toast('먼저 위의 작업 열기나 새 작업으로 작업을 열어 주세요. 쓴 글은 그대로 남아 있어요', true)
    if (!who) { toast('먼저 AI를 연결해 주세요. 쓴 글은 그대로 남아 있어요', true); return openSettings('ai') }
    const img = Img.I.on && Img.I.file, base: any = img ? Img.I.doc : S.cfg, my = files, w = now.current = who, s = sess.current[w] ?? { seen: 0 }, log = [...msgs, { who: 'me' as const, text: q, files: my }]
    const missed = msgs.slice(s.seen).filter(m => m.who !== w && m.who !== 'note'), other = missed.some(m => m.who !== 'me')
    fresh.current = true; setMsgs(log); setText(''); setFiles([]); setBusy('생각하는 중')
    const note = (t: string) => setMsgs(m => [...m, { who: 'note', text: t }])
    try {
      const all: string[] = [...my]
      for (const f of my.filter(f => /\.(mp4|mov|webm|mkv)$/i.test(f))) { // 영상은 경로와 함께 장면 캡처를 넘긴다
        const m = await api.ask('probe', { src: f }), at = await api.fresh(project.base, '.edit/첨부', fileName(f) + '.jpg')
        const r = await api.job('frames' + Date.now(), 'frames', { src: f, times: [0.1, 0.5, 0.9].map(k => m.dur * k), dir: at.slice(0, at.lastIndexOf('\\')), name: fileName(at).replace(/\.jpg$/, '') }); all.push(...r.out)
      }
      const now = img ? await Img.forAi() : null; if (now) all.push(now.file)
      const history = (other ? missed : []).slice(-20).map(m => `${NAME[m.who]}: ${m.text}`).join('\n').slice(-6000)
      const r = await api.ai({ who: w, session: s.id, text: q || '첨부한 파일을 봐 줘', files: all, base: project.base, cfg: base, kind: img ? 'image' : undefined, context: now?.context ?? context(), history: history || undefined })
      if (S.project?.spec !== project.spec) return toast('다른 작업을 열어서 AI가 고친 내용은 반영하지 않았어요', true)
      if (r.session) sess.current[w] = { id: r.session, seen: 1e9 }
      if (r.stopped) note('멈췄어요. 편집은 바뀌지 않았어요.')
      if (r.bad) note(r.bad)
      if (r.cfg && img && Img.I.file !== img) return toast('다른 이미지를 열어서 AI가 고친 내용은 반영하지 않았어요', true)
      if (r.cfg && img && !same(r.cfg, base)) {
        const c = Img.mergeAi(base, r.cfg); note('이미지에 반영했어요. 되돌리기(Ctrl+Z) 한 번이면 취소돼요.' + (c.length ? `\n그사이 직접 고친 값은 그대로 뒀어요:\n${c.map(x => '· ' + x).join('\n')}` : ''))
      } else if (r.cfg && !same(r.cfg, base)) {
        const m = merge3(base, S.cfg, ensureIds(await dressCards(base, r.cfg, note))); commit(m.cfg)
        note('편집에 반영했어요. 되돌리기(Ctrl+Z) 한 번이면 취소돼요.' + (m.conflicts.length ? `\n그사이 직접 고친 값은 그대로 뒀어요:\n${m.conflicts.map(c => '· ' + c).join('\n')}` : ''))
      }
    } catch (e: any) { note('오류 · ' + (e?.message ?? e)) } finally { setBusy(''); setMsgs(m => { const x = sess.current[w]; if (x) x.seen = m.length; return [...m] }) }
  }
  const Thumb = ({ f, x }: { f: string; x?: () => void }) => <span className="thumb" title={f}>{isImage(f) ? <img alt={fileName(f)} src={mediaUrl(f)} onClick={() => setZoom(f)} /> : <span className="doc">{fileName(f)}</span>}{x && <button title="첨부 빼기" aria-label="첨부 빼기" onClick={x}><Icon name="close" size={12} /></button>}</span>
  return <div className={'chat' + (over ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { setOver(false); attach(dropped(e)) }}>
    <div className="ptitle"><span className="tab"><Icon name="chat" />AI 채팅</span><span className="seg">{ais.map(({ id: w }) => <button key={w} title={NAME[w]} aria-label={NAME[w]} aria-pressed={who === w} disabled={!!busy} className={who === w ? 'on' : ''} onClick={() => setWho(w)}><AiIcon name={w} /></button>)}{ready && !ais.length && <button className="join" onClick={() => openSettings('ai')}><Icon name="link" size={14} />AI 연결</button>}</span>
      <button className="mini" disabled={!!busy || !msgs.length} title="대화를 비우고 새로 시작" onClick={() => { sess.current = {}; setMsgs([]) }}>새 대화</button></div>
    <div className="msgs">
      {msgs.map((m, i) => <div key={i} className={'msg ' + m.who}>{m.who === 'note' && <Icon name="info" size={14} />}{m.who !== 'note' && <small>{NAME[m.who]}</small>}{m.text && <div className="txt">{plainLinks(m.text).split(/\*\*(.+?)\*\*/g).map((x, k) => k % 2 ? <b key={k}>{x}</b> : x)}</div>}
        {!!m.files?.length && <div className="thumbs">{m.files.map(f => <Thumb key={f} f={f} />)}</div>}
        {m.who !== 'me' && m.who !== 'note' && project && !(busy && i === msgs.length - 1) && <div className="thumbs">{pics(m.text, project.base).map(f => <Thumb key={f} f={f} />)}</div>}</div>)}
      {busy && <div className="busy" role="status"><Icon name="chat" />{busy}… <button onClick={() => api.aiStop()}>멈추기</button></div>}<div ref={end} />
    </div>
    {!!files.length && <div className="thumbs">{files.map(f => <Thumb key={f} f={f} x={() => setFiles(l => l.filter(y => y !== f))} />)}</div>}
    <div className="ask"><button title="파일 첨부" aria-label="파일 첨부" disabled={!project} onClick={() => pick.current!.click()}><Icon name="attach" size={18} /></button><input ref={pick} type="file" multiple hidden onChange={e => { attach([...e.target.files!].map(f => window.bridge.pathOf(f))); e.target.value = '' }} />
      <textarea aria-label="보낼 내용" value={text} placeholder="AI에게 작업 요청" onChange={e => setText(e.target.value)} onPaste={paste} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <button className="primary" disabled={!!busy} aria-label="보내기" title="보내기 (Enter)" onClick={send}><Icon name="send" size={18} /></button></div>
    {who && <ModelPick who={who} busy={!!busy} />}
    {zoom && <div className="zoom" onClick={() => setZoom('')}><img src={mediaUrl(zoom)} /></div>}
  </div>
}
export { fail }
