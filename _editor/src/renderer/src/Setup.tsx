// 처음 켰을 때 한 번 나오는 설정 마법사
import { useEffect, useState } from 'react'
import { AIS } from '../../core/ai'
import type { Pack } from '../../core/settings'
import { api } from './api'
import { Icon } from './Icon'
import { getPack, lookPacks, PackPick } from './packs'
import { loadPrefs } from './prefs'
import { AiRow } from './Settings'
import { fail } from './store'

const STEPS = ['폴더', '추가 기능', 'AI 연결']
export function Setup() {
  const [n, setN] = useState(0), [dir, setDir] = useState({ channel: '', root: '' }), [want, setWant] = useState<Record<Pack, boolean>>({ voice: false, cutout: true }), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  useEffect(() => { api.paths().then(p => setDir({ channel: p.now.channel, root: p.now.root })).catch(fail) }, [])
  const pick = async (k: 'channel' | 'root') => { const [f] = await api.pick('folder'); if (f) { setBad(''); setDir(d => ({ ...d, [k]: f })) } }
  const next = async () => {
    setBad('')
    if (n < 2) { if (n === 0) { setBusy(true); try { await api.makeDirs(dir.channel, dir.root); await lookPacks() } catch (e: any) { return setBad(e.message) } finally { setBusy(false) } } return setN(n + 1) }
    setBusy(true)
    try { await api.setupDone(); await loadPrefs(); const all = await lookPacks(); (async () => { for (const p of ['cutout', 'voice'] as const) if (want[p] && !all[p].ready) await getPack(p) })() } catch (e: any) { setBad(e.message) } finally { setBusy(false) }
  }
  const Dir = ({ k, name, about }: { k: 'channel' | 'root'; name: string; about: string }) => <section data-dir={k}><div className="line"><div className="what"><b>{name}</b><small>{about}</small></div><button onClick={() => pick(k)}>바꾸기</button></div><span className="path" title={dir[k]}>{dir[k]}</span></section>
  return <div className="modal"><div className="setup" role="dialog" aria-label="처음 설정">
    <h3><img src={new URL('../../../assets/icon.svg', import.meta.url).href} alt="" />AICut 처음 설정<span className="grow" /><ol>{STEPS.map((s, i) => <li key={s} className={i === n ? 'on' : i < n ? 'done' : ''} aria-current={i === n ? 'step' : undefined}>{i < n ? <Icon name="check" size={13} /> : i + 1}<span>{s}</span></li>)}</ol></h3>
    <div className="page">{n === 0 ? <><p className="say">작업을 저장할 곳을 정해 주세요. 필요한 폴더는 AICut이 만들어요.</p>
      <Dir k="channel" name="작업 폴더" about="이 안에 소스(짤, 효과음)와 편집본 폴더가 생겨요. 이미 쓰던 폴더를 골라도 안의 파일은 그대로예요" />
      <Dir k="root" name="큰 파일 폴더" about="자막 초안처럼 용량이 큰 파일을 두는 곳이에요. C 드라이브가 좁으면 다른 드라이브로 바꿔 주세요" /></>
      : n === 1 ? <><p className="say">용량이 큰 기능은 골라서 받아요. 지금 안 골라도 처음 쓸 때 다시 물어봐요.</p><section><PackPick p="voice" on={want.voice} set={voice => setWant({ ...want, voice })} /><PackPick p="cutout" on={want.cutout} set={cutout => setWant({ ...want, cutout })} /></section></>
        : <><p className="say">채팅으로 편집을 맡길 AI를 연결해요. 건너뛰고 나중에 설정에서 연결해도 돼요.</p>{AIS.map(a => <AiRow key={a.id} {...a} />)}</>}</div>
    <footer className="foot">{bad && <span className="state bad" role="alert">{bad}</span>}<span className="grow" />{n > 0 && <button disabled={busy} onClick={() => setN(n - 1)}>이전</button>}<button className="primary" disabled={busy || !dir.channel} onClick={next}>{n < 2 ? '다음' : '시작하기'}</button></footer>
  </div></div>
}
