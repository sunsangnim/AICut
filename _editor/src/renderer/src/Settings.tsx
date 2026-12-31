import { useEffect, useRef, useState } from 'react'
import { AIS, type AiId, EFFORTS } from '../../core/ai'
import { EDIT, type PathKey } from '../../core/settings'
import { AiIcon } from './AiIcon'
import { api } from './api'
import { ExtraSettings, FontSelect } from './extras'
import { Icon } from './Icon'
import { PackRow } from './packs'
import { loadPrefs, openSettings, setAi, setEdit, setGeneral, type Tab, usePrefs } from './prefs'
import { fail, save, toast } from './store'
import { UpdateRow } from './update'

const TABS: [Tab, string, 'link' | 'folder' | 'caption' | 'gear' | 'library'][] = [['general', '일반', 'gear'], ['ai', 'AI 연결', 'link'], ['edit', '편집 기본값', 'caption'], ['paths', '경로', 'folder'], ['extra', '글꼴·효과', 'library']]
export function Settings() {
  const tab = usePrefs(s => s.tab)!, box = useRef<HTMLDivElement>(null), close = () => openSettings(null)
  useEffect(() => {
    box.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close() } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  return <div className="modal"><div className="prefs" role="dialog" aria-label="설정" tabIndex={-1} ref={box}>
    <h3>설정<span className="grow" /><button aria-label="설정 닫기" title="닫기 (Esc)" onClick={close}><Icon name="close" /></button></h3>
    <nav>{TABS.map(([id, name, icon]) => <button key={id} className={tab === id ? 'on' : ''} aria-pressed={tab === id} onClick={() => openSettings(id)}><Icon name={icon} />{name}</button>)}</nav>
    <div className="page">{tab === 'ai' ? AIS.map(a => <AiRow key={a.id} {...a} />) : tab === 'paths' ? <Paths /> : tab === 'extra' ? <ExtraSettings /> : tab === 'edit' ? <Edit /> : <General />}</div>
  </div></div>
}

interface Status { file: string; login: boolean; install: string }
export function AiRow({ id, name, about }: { id: AiId; name: string; about: string }) {
  const v = usePrefs(s => s.ais[id]) ?? {}, [st, setSt] = useState<Status | null>(null), [wait, setWait] = useState(''), [more, setMore] = useState(false), live = useRef(true), turn = useRef(0)
  const look = async (): Promise<Status | null> => { const s = await api.aiStatus(id).catch(e => { fail(e); return null }); if (live.current && s) setSt(s); return s }
  useEffect(() => { live.current = true; look(); return () => { live.current = false } }, [v.path])
  /** 연 창에서 끝날 때까지 살핀다 */
  const until = async (ok: (s: Status) => boolean) => {
    const me = ++turn.current, on = () => live.current && me === turn.current
    for (let i = 0; i < 200; i++) { await new Promise(r => setTimeout(r, 3000)); if (!on()) return false; const s = await look(); if (!on()) return false; if (s && ok(s)) return true }
    return false
  }
  const join = async () => { await setAi(id, { on: true }); toast(`${name} 연결됐어요. 채팅 위쪽에 아이콘이 생겼어요`) }
  const connect = async () => {
    try {
      const s = await look(); if (!s?.file) return
      if (!s.login) {
        setWait('로그인을 기다리는 중'); await api.aiWindow(id, 'login')
        if (!await until(s => s.login)) return
      }
      await join()
    } catch (e) { fail(e) } finally { if (live.current) setWait('') }
  }
  const install = async () => { try { setWait('설치를 기다리는 중'); await api.aiWindow(id, 'install'); await until(s => !!s.file) } catch (e) { fail(e) } finally { if (live.current) setWait('') } }
  const pick = async () => { const [f] = await api.pick('exe'); if (f) await setAi(id, { path: f }) }
  const state = !st ? '확인하는 중' : wait ? wait : !st.file ? (v.path ? '고른 위치에 실행 파일이 없어요' : '설치되어 있지 않아요') : !st.login ? (v.on ? '로그인이 풀렸어요' : '로그인이 필요해요') : v.on ? '연결됨' : '연결할 수 있어요'
  return <section className="ai" data-ai={id}>
    <div className="line"><AiIcon name={id} size={26} /><div className="what"><b>{name}</b><small>{about}</small></div>
      <span className={'state' + (st?.login && v.on ? ' ok' : '')} role="status">{state}</span>
      {wait ? <button onClick={() => { turn.current++; setWait('') }}>그만 기다리기</button>
        : st && !st.file ? (v.path ? null : <button className="primary" onClick={install}>설치</button>)
          : st && (!v.on || !st.login) ? <button className="primary" onClick={connect}>{st.login ? '연결' : '로그인'}</button> : null}
      {v.on && !wait && <button title="채팅에서 아이콘을 빼요. 로그인은 그대로 남아요" onClick={() => setAi(id, { on: false })}>연결 해제</button>}
      <button aria-expanded={more} aria-label={`${name} 자세히`} title="실행 파일 경로, 모델, 추론" className={more ? 'on' : ''} onClick={() => setMore(!more)}><Icon name="down" size={14} /></button></div>
    {st && !st.file && !v.path && <p className="mute">설치를 누르면 새 창에서 공식 설치 명령을 실행해요: <code>{st.install}</code></p>}
    {more && <div className="more">
      <label>실행 파일</label><span className="path" title={v.path || st?.file}>{v.path || st?.file || '찾지 못함'}{!v.path && st?.file && <em>자동으로 찾음</em>}</span><button onClick={pick}>고르기</button>{v.path ? <button onClick={() => setAi(id, { path: '' })}>자동</button> : <i />}
      <label htmlFor={'model-' + id}>모델</label><input id={'model-' + id} value={v.model ?? ''} placeholder="비워 두면 그 도구의 기본 모델" onChange={e => setAi(id, { model: e.target.value.trim() })} />
      <label htmlFor={'effort-' + id}>추론</label><select id={'effort-' + id} value={v.effort ?? ''} onChange={e => setAi(id, { effort: e.target.value })}><option value="">기본</option>{Object.entries(EFFORTS).filter(([k]) => k === v.effort || ['low', 'medium', 'high', 'xhigh', 'max'].includes(k)).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <small className="mute wide">목록에서 고르려면 채팅 입력칸 아래의 모델 이름을 누르세요. 모델마다 쓸 수 있는 추론 정도가 달라요</small></div>}
  </section>
}

const PATHS: [PathKey, string, string][] = [
  ['channel', '작업 폴더', '파일을 고를 때 처음 열리는 곳이에요. 아래 두 폴더의 기본 위치도 여기를 따라가요'],
  ['works', '새 작업 저장 위치', '새 작업을 만들면 이 안에 날짜 폴더가 생겨요. 이미 만든 작업은 옮기지 않아요'],
  ['sources', '소스 폴더', '짤, 움짤, 효과음을 모아 둔 곳이에요. AI도 여기서 찾아요'],
  ['rules', '규칙 파일', '내 편집 규칙을 적어 두면 AI가 따라요. 4,000자까지는 통째로, 더 길면 필요한 부분을 찾아 읽어요'],
  ['root', '큰 파일 폴더', '자막 초안과 누끼에 쓰는 큰 파일을 두는 곳이에요. 바꾸면 앱을 다시 켜야 적용돼요'],
]
function Paths() {
  const [p, setP] = useState<{ now: Record<PathKey, string>; own: Partial<Record<PathKey, string>>; restart: boolean } | null>(null), look = () => api.paths().then(setP).catch(fail)
  useEffect(() => { look() }, [])
  const change = async (k: PathKey, v: string | null) => { try { await api.setPath(k, v); await loadPrefs(); await look() } catch (e) { fail(e) } }
  if (!p) return null
  return <>{PATHS.map(([k, name, about]) => <section key={k} data-path={k}><div className="line"><div className="what"><b>{name}</b><small>{about}</small></div>
    <button onClick={async () => { const [f] = await api.pick(k === 'rules' ? 'text' : 'folder'); if (f) change(k, f) }}>바꾸기</button>{p.own[k] && <button onClick={() => change(k, null)}>기본값</button>}</div>
    <span className="path" title={p.now[k]}>{p.now[k]}</span></section>)}
    {p.restart && <div className="notice"><Icon name="info" /><span>큰 파일 폴더는 앱을 다시 켜면 적용돼요.</span><button className="primary" onClick={async () => { await save(); api.restart() }}>다시 켜기</button></div>}</>
}

function Num({ label, about, unit, v, min, max, step = 1, on }: { label: string; about?: string; unit: string; v: number; min: number; max: number; step?: number; on: (n: number) => void }) {
  const [t, setT] = useState(String(v)), ok = t.trim() !== '' && +t >= min && +t <= max
  useEffect(() => { if (+t !== v) setT(String(v)) }, [v])
  return <label className="line"><span className="what"><b>{label}</b>{about && <small>{about}</small>}</span>{!ok && <span className="state bad">{min}~{max} 사이로 적어 주세요</span>}<input type="number" aria-invalid={!ok} min={min} max={max} step={step} value={t} onChange={e => { const s = e.target.value; setT(s); if (s.trim() !== '' && +s >= min && +s <= max) on(+s) }} onBlur={() => { if (!ok) setT(String(v)) }} /><span className="unit">{unit}</span></label>
}
const Check = ({ label, about, v, on }: { label: string; about?: string; v: boolean; on: (b: boolean) => void }) => <label className="line"><span className="what"><b>{label}</b>{about && <small>{about}</small>}</span><input type="checkbox" checked={v} onChange={e => on(e.target.checked)} /></label>
function Edit() {
  const v = usePrefs(s => s.edit), [words, setWords] = useState(v.glossary.join(', '))
  return <><section><label className="line" htmlFor="words"><span className="what"><b>자막 초안 단어장</b><small>자막 초안을 딸 때 잘 알아듣게 미리 알려 줄 이름과 말이에요. 쉼표로 나눠 적어 주세요</small></span></label>
    <textarea id="words" rows={2} value={words} onChange={e => { setWords(e.target.value); setEdit({ glossary: [...new Set(e.target.value.split(/[,\n]/).map(x => x.trim()).filter(Boolean))] }) }} /></section>
    <section><h4>새 작업의 자막</h4>
      <div className="line"><span className="what"><b>글꼴</b><small>제목에도 같이 써요</small></span><FontSelect v={v.font} none="기본 (카페24 써라운드)" on={font => setEdit({ font: font ?? '' })} /></div>
      <Num label="글자 크기" unit="px" v={v.captionSize} min={20} max={300} on={captionSize => setEdit({ captionSize })} /><Num label="테두리 두께" unit="px" v={v.captionOutline} min={0} max={40} on={captionOutline => setEdit({ captionOutline })} /><Num label="사라지는 시간" unit="초" v={v.captionFade} min={0} max={3} step={0.05} on={captionFade => setEdit({ captionFade })} /></section>
    <section><h4>소스를 넣을 때</h4><Num label="짤이 보이는 시간" unit="초" v={v.stillDur} min={0.3} max={60} step={0.1} on={stillDur => setEdit({ stillDur })} /><Num label="효과음 크기" unit="dB" v={v.sfxDb} min={-40} max={12} on={sfxDb => setEdit({ sfxDb })} /></section>
    <div className="line"><small className="mute">이미 만든 작업과 이미 넣은 소스는 바뀌지 않아요.</small><span className="grow" /><button onClick={() => { setEdit(EDIT); setWords(EDIT.glossary.join(', ')) }}>처음 값으로</button></div></>
}
const size = (n: number) => n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : n >= 1e6 ? Math.round(n / 1e6) + 'MB' : n ? '1MB 미만' : '없음'
function General() {
  const v = usePrefs(s => s.general), [a, setA] = useState<{ version: string; cache: number } | null>(null), look = () => api.about().then(setA).catch(fail)
  useEffect(() => { look() }, [])
  return <><section><Check label="켤 때 마지막 작업 열기" v={v.openLast} on={openLast => setGeneral({ openLast })} /><Check label="구간 렌더가 끝나면 바로 재생" v={v.playRange} on={playRange => setGeneral({ playRange })} /><Check label="렌더가 끝나면 폴더에서 보기" v={v.revealRender} on={revealRender => setGeneral({ revealRender })} /></section>
    <section><h4>추가 기능</h4><PackRow p="voice" /><PackRow p="cutout" /></section>
    <section><div className="line"><span className="what"><b>미리보기용 임시 영상</b><small>지워도 필요할 때 다시 만들어요. 지금 연 작업이 쓰는 것은 남겨요</small></span><span className="state">{a && size(a.cache)}</span><button disabled={!a?.cache} onClick={async () => { try { await api.clearCache(); await look(); toast('미리보기용 임시 영상을 비웠어요') } catch (e) { fail(e) } }}>비우기</button></div></section>
    <section><h4>AICut {a?.version}</h4><UpdateRow><Check label="자동으로 업데이트" about="새 버전을 뒤에서 받아 두고, 앱을 닫을 때 설치해요. 설치에는 1분쯤 걸려요" v={v.autoUpdate} on={autoUpdate => setGeneral({ autoUpdate })} /></UpdateRow><div className="line"><span className="what"><b>로그</b><small>문제가 생기면 로그에 이유가 남아요</small></span><button onClick={() => api.log()}>로그 보기</button></div></section></>
}
