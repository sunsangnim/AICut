// 주소로 받기: 받는 도구(_tools/aicut_download.py)를 따로 둔 PC 에서만 보인다
import { useEffect, useState } from 'react'
import { linkIn, missing } from '../../core/download'
import { addClip } from './actions'
import { api, clock } from './api'
import { Icon } from './Icon'
import { fail, runJob, S, set, toast } from './store'

export let canGet = false
let open: (text: string) => void = () => {}, running = ''
/** 주소나 치지직 채널 이름으로 연다 */
export const openGet = (text = '') => open(text)
const where = async () => `${(await api.paths()).now.channel}\\편집소스`
const gb = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)}GB` : `${Math.round(n / 1e6)}MB`

/** 취소했으면 false */
async function get(v: any, url: string, height: number, put: boolean) {
  const spec = S.project?.spec
  running = v.title
  try {
    const r = await runJob('download', `받는 중 · ${v.title.length > 16 ? v.title.slice(0, 16) + '…' : v.title}`, { url, height, root: await where() }, 1)
    // 오래 걸리는 일이라 직접 닫을 때까지 알림을 남겨 둔다
    set({ toasts: [...S.toasts, { id: -Date.now(), text: `${r.had ? '이미 받아 둔 영상이에요' : '다 받았어요'}: ${v.title}`, bad: false, path: r.out }] })
    if (put && S.project?.spec === spec) await addClip(r.out)
    return true
  } catch (e: any) { fail(e); const stop = /취소했어요/.test(e?.message); if (stop) await api.job('clean' + Date.now(), 'download', { url, root: await where(), clean: true }).catch(() => {}); return !stop } finally { running = '' }
}
/** 채널의 최근 다시보기 가운데 편집소스 폴더에 없는 것을 묻지 않고 차례로 받는다 */
export async function getNew(who: string) {
  if (running) return toast(`"${running}"을 받는 중이에요. 끝나면 다시 말해 주세요`, true)
  let list: any[] = []; running = `${who} 다시보기`
  try {
    const r = await runJob('find', `${who} 다시보기 찾는 중`, { who, root: await where() })
    if (!r.exact) return openGet(who) // 이름이 똑같은 채널이 없으면 직접 고르게 한다
    if (!r.videos.length) return toast(`${who} 채널에는 올라온 다시보기가 없어요`, true)
    list = missing(r.videos)
    toast(list.length ? `${who} 다시보기 ${list.length}개를 받아요: ${list.map(v => v.title).join(', ')}` : `${who}의 최근 다시보기는 이미 다 받아 뒀어요`)
  } catch (e) { return fail(e) } finally { running = '' }
  for (const v of list) if (!await get(v, v.url, 1080, false)) return
}

export function GetButton() {
  const [on, setOn] = useState(false), [ask, setAsk] = useState<{ text: string; n: number } | null>(null)
  useEffect(() => { api.canGet().then(v => { canGet = v; setOn(v) }).catch(() => {}); open = text => setAsk({ text, n: Date.now() }); return () => { open = () => {} } }, [])
  return !on ? null : <><button title="치지직 다시보기·클립, 유튜브" onClick={() => openGet()}><Icon name="download" />주소로 받기</button>{ask && <Box key={ask.n} first={ask.text} done={() => setAsk(null)} />}</>
}
const day = (n: number) => clock(n).replace(/\.\d+$/, '')
function Box({ first, done }: { first: string; done: () => void }) {
  const [text, setText] = useState(first), [chosen, setChosen] = useState(''), [channel, setChannel] = useState(''), [list, setList] = useState<any>(null), [lost, setLost] = useState(''), link = linkIn(text), who = link || /[/\\]|https?:/i.test(text) ? '' : text.trim(), url = link || chosen, [v, setV] = useState<any>(null), [bad, setBad] = useState(''), [height, setHeight] = useState(1080), [put, setPut] = useState(true)
  useEffect(() => { // 주소가 아니면 치지직 채널 이름으로 보고 최근 다시보기를 찾는다
    setList(null); setLost(''); setChosen(''); if (!who) return
    let on = true; const id = 'find' + Date.now()
    const t = setTimeout(async () => { try { const r = await api.job(id, 'find', { who, channel: channel || undefined, root: await where() }); if (on) setList(r) } catch (e: any) { if (on) setLost(String(e?.message ?? e)) } }, who === first.trim() ? 0 : 500)
    return () => { on = false; clearTimeout(t); api.cancel(id) }
  }, [who, channel])
  useEffect(() => {
    setV(null); setBad(''); if (!url) return
    let on = true; const id = 'get' + Date.now()
    const t = setTimeout(async () => { try { const r = await api.job(id, 'download', { url, height, root: await where(), ask: true }); if (on) setV(r) } catch (e: any) { if (on) setBad(String(e?.message ?? e)) } }, 300)
    return () => { on = false; clearTimeout(t); api.cancel(id) }
  }, [url, height])
  const long = v?.kind === 'replay', go = () => { if (!v) return; if (running) return toast(`"${running}"을 받는 중이에요. 끝나면 받아 주세요`, true); get(v, url, height, !long && (put || !!v.have)); done() }
  return <div className="modal" onKeyDown={e => { if (e.key === 'Escape') done() }}><div className="create get" role="dialog" aria-label="주소로 받기"><h3>주소로 받기</h3>
    <label htmlFor="geturl">영상 주소나 치지직 채널 이름</label><input id="geturl" autoFocus value={text} placeholder="치지직 다시보기·클립, 유튜브 주소 또는 채널 이름" onChange={e => { setText(e.target.value); setChannel('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go() }} />
    {who && !list && !lost && <p className="mute" role="status">"{who}" 채널의 다시보기를 찾는 중…</p>}{lost && <p className="bad">{lost}</p>}
    {list && !list.channels.length && <p className="mute">"{who}" 채널을 치지직에서 찾지 못했어요. 채널 이름을 확인해 주세요</p>}
    {list?.channels.length > 1 && <div className="channels" role="group" aria-label="채널">{list.channels.map((c: any) => <button key={c.id} className={c.id === list.channel ? 'on' : ''} aria-pressed={c.id === list.channel} onClick={() => setChannel(c.id)}>{c.name}<small>팔로워 {c.fans.toLocaleString()}</small></button>)}</div>}
    {list?.channels.length > 0 && !list.videos.length && <p className="mute">이 채널에는 올라온 다시보기가 없어요</p>}
    {list?.videos.length > 0 && <div className="replays" role="group" aria-label="최근 다시보기">{list.videos.map((x: any) => <button key={x.url} className={x.url === chosen ? 'on' : ''} aria-pressed={x.url === chosen} onClick={() => setChosen(x.url)}><b>{x.title}</b><span>{[x.date, day(x.dur), x.adult && '19세', x.have && '받아 둠'].filter(Boolean).join(' · ')}</span></button>)}</div>}
    {text.trim() && !url && !who && <p className="mute">치지직 다시보기, 치지직 클립, 유튜브 영상 주소만 받을 수 있어요</p>}
    {url && !v && !bad && <p className="mute" role="status">영상을 확인하는 중…</p>}{bad && <p className="bad">{bad}</p>}
    {v && <div className="found"><b>{v.title}</b><span className="mute">{[v.by, v.dur && day(v.dur), v.size && `약 ${gb(v.size)}`, `남은 공간 ${gb(v.free)}`].filter(Boolean).join(' · ')}</span>
      <span className="mute">저장: {v.dir}</span>{v.have ? <span>이미 받아 둔 영상이에요</span> : v.note && <span>{v.note}</span>}{v.warn && <span className="warn">{v.warn}</span>}</div>}
    {/youtu/i.test(url) && <label className="check">화질 <select value={height} onChange={e => setHeight(+e.target.value)}><option value={2160}>4K까지</option><option value={1080}>1080p</option><option value={720}>720p</option></select></label>}
    {v && !long && !v.have && <label className="check"><input type="checkbox" checked={put} onChange={e => setPut(e.target.checked)} />다 받으면 작업에 넣기</label>}
    <div className="row"><span className="mute">받는 동안 편집해도 돼요. 앱을 끄면 멈춰요</span><span className="grow" /><button onClick={done}>닫기</button>{v?.have && <button onClick={() => api.reveal(v.have)}>폴더에서 보기</button>}{!(long && v.have) && <button className="primary" disabled={!v} onClick={go}>{v?.have ? '작업에 넣기' : '받기'}</button>}</div></div></div>
}
