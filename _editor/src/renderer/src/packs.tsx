// 추가 기능(자막 초안, 누끼) 받기. 처음 쓸 때 물어보고, 설정에서도 받거나 지운다.
import { useEffect, useSyncExternalStore } from 'react'
import type { Pack } from '../../core/settings'
import { api } from './api'
import { fail, runJob, toast } from './store'

export const PACKS: Record<Pack, { name: string; about: string }> = {
  voice: { name: '자막 초안', about: '영상 속 말을 알아듣고 자막을 만들어 줘요' },
  cutout: { name: '누끼', about: '사진에서 캐릭터나 사물만 따 줘요' },
}
interface Info { ready: boolean; own: boolean; get: number; disk: number }
type All = { gpu: boolean; root: string } & Record<Pack, Info>
let P: { all: All | null; busy: Pack[]; ask: Pack | null } = { all: null, busy: [], ask: null }, answer: (ok: boolean) => void = () => {}
const subs = new Set<() => void>(), put = (v: Partial<typeof P>) => { P = { ...P, ...v }; subs.forEach(f => f()) }
export const usePacks = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => P)
export const lookPacks = async () => { const all: All = await api.packs(); put({ all }); return all }
export const gb = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.round(n / 1e6)}MB`

export async function getPack(p: Pack) {
  if (P.busy.includes(p)) return false
  put({ busy: [...P.busy, p] })
  try { await runJob('setup_' + p, `${PACKS[p].name} 준비`, await api.packArgs(p), 1); toast(`${PACKS[p].name} 준비가 끝났어요`); return true }
  catch (e) { fail(e); return false } finally { put({ busy: P.busy.filter(x => x !== p) }); await lookPacks().catch(() => {}) }
}
/** 그 기능에 필요한 파일이 있는지. 없으면 받을지 물어보고 끝날 때까지 기다린다. */
export async function needPack(p: Pack) {
  try { if ((await lookPacks())[p].ready) return true } catch (e) { fail(e); return false }
  if (P.busy.includes(p)) { toast(`${PACKS[p].name}에 필요한 파일을 아직 받는 중이에요. 끝나면 다시 눌러 주세요`); return false }
  answer(false)
  const yes = await new Promise<boolean>(r => { answer = r; put({ ask: p }) }); put({ ask: null })
  return yes && getPack(p)
}
const slow = (p: Pack, all: All) => p === 'voice' && !all.gpu ? '엔비디아 그래픽카드가 없어서 자막을 만드는 데 시간이 꽤 걸려요.' : ''
export function PackAsk() {
  const { ask, all } = usePacks()
  if (!ask || !all) return null
  return <div className="modal"><div className="create" role="dialog" aria-label="파일 받기" onKeyDown={e => { if (e.key === 'Escape') answer(false) }}><h3>{PACKS[ask].name}에 필요한 파일을 받을까요?</h3>
    <p className="say">처음 한 번만 약 <b>{gb(all[ask].get)}</b>를 받아요. 받는 동안 다른 편집은 계속할 수 있어요. {slow(ask, all)}</p><span className="path" title={all.root}>{all.root}</span>
    <div className="row"><span className="grow" /><button onClick={() => answer(false)}>나중에</button><button className="primary" autoFocus onClick={() => answer(true)}>받기</button></div></div></div>
}
export function PackRow({ p }: { p: Pack }) {
  const { all, busy } = usePacks(), v = all?.[p]
  useEffect(() => { lookPacks().catch(fail) }, [])
  return <div className="line" data-pack={p}><span className="what"><b>{PACKS[p].name}</b><small>{PACKS[p].about}{all && !v!.ready && ` · 약 ${gb(v!.get)}`}</small></span>
    <span className={'state' + (v?.ready ? ' ok' : '')}>{!v ? '확인하는 중' : busy.includes(p) ? '받는 중' : v.ready ? '쓸 수 있어요' : ''}</span>
    {v && !busy.includes(p) && (!v.ready ? <button className="primary" onClick={() => getPack(p)}>받기</button> : !v.own && <button title="받은 파일을 지워요. 필요하면 다시 받을 수 있어요" onClick={() => api.dropPack(p).then(lookPacks).catch(fail)}>지우기</button>)}</div>
}
/** 처음 설정에서 고르는 칸 */
export function PackPick({ p, on, set }: { p: Pack; on: boolean; set: (b: boolean) => void }) {
  const { all } = usePacks(), v = all?.[p]
  return <label className="line"><span className="what"><b>{PACKS[p].name}</b><small>{PACKS[p].about}. {all && slow(p, all)}</small></span>{v && <span className={'state' + (v.ready ? ' ok' : '')}>{v.ready ? '이미 있어요' : `약 ${gb(v.get)}`}</span>}<input type="checkbox" checked={on || !!v?.ready} disabled={!v || v.ready} onChange={e => set(e.target.checked)} /></label>
}
