// 업데이트 상태 보여 주기
import { type ReactNode, useSyncExternalStore } from 'react'
import type { Update } from '../../core/settings'
import { api } from './api'
import { save as saveImage } from './image'
import { fail, save } from './store'

let U: Update & { ask?: boolean } = { step: 'idle' }
const subs = new Set<() => void>(), put = (u: typeof U) => { U = u; subs.forEach(f => f()) }
window.bridge.onUpdate(put); api.updateState().then(put).catch(() => {})
const useUpdate = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => U)
const install = async () => { try { await save(); await saveImage(); await api.installUpdate() } catch (e) { fail(e) } }

const ask = (on: boolean) => put({ ...U, ask: on })
export function UpdateAsk() {
  const u = useUpdate()
  return u.ask && u.step === 'ready' ? <div className="modal"><div className="create" role="dialog" aria-label="업데이트" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); ask(false) } }}><h3>{u.version} 업데이트</h3>
    <span>작업을 저장하고 앱을 닫은 뒤 설치해요. 1분쯤 걸리고, 끝나면 저절로 다시 켜져요. 그동안 AICut을 직접 켜지 마세요.</span>
    <div className="row"><span className="grow" /><button onClick={() => ask(false)}>나중에</button><button className="primary" autoFocus onClick={() => { ask(false); install() }}>업데이트</button></div></div></div> : null
}
export function UpdateButton() {
  const u = useUpdate()
  return u.step === 'ready' ? <button className="primary" title="앱을 다시 켜면서 설치해요" onClick={() => ask(true)}>{u.version} 업데이트</button> : null
}
export function UpdateRow({ children }: { children: ReactNode }) {
  const u = useUpdate(), wait = u.step === 'check' || u.step === 'down'
  if (u.step === 'off') return null
  const text = { idle: '', check: '확인하는 중', none: '최신 버전이에요', down: `${u.version} 받는 중 ${Math.floor((u.progress ?? 0) * 100)}%`, ready: `${u.version} 준비됐어요`, bad: u.fake ? '만든 사람이 확인되지 않은 업데이트라 받지 않았어요' : '확인하거나 받지 못했어요. 인터넷 연결을 확인해 주세요' }[u.step]
  return <>{children}<div className="line"><span className="what"><b>업데이트</b></span><span className={'state' + (u.step === 'bad' ? ' bad' : '')} role="status">{text}</span>
    {u.step === 'ready' ? <button className="primary" onClick={() => ask(true)}>다시 켜고 설치</button> : <button disabled={wait} onClick={() => api.checkUpdate().catch(fail)}>지금 확인</button>}</div></>
}
