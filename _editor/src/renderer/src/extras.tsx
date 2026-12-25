// 사용자가 더한 글꼴·효과 목록과, 더하고 지우는 일
import { useEffect, useState, useSyncExternalStore } from 'react'
import { type Effect } from '../../core/effects'
import { api, fileName, isVideo, mediaUrl } from './api'
import { player } from './player'
import { C, setFolders } from './prefs'
import { fail, refresh, runJob, toast } from './store'

export interface Font { file: string; id: string; name: string; label: string; names: string[]; own: boolean }
type Saved = Effect & { file: string }
const NICE: Record<string, string> = { Cafe24Ssurround: '카페24 써라운드', 'BlackHanSans-Regular': '검은고딕', Jalnan2TTF: '여기어때 잘난체', 'BagelFatOne-Regular': '베이글 팻', 'DoHyeon-Regular': '도현', 'Jua-Regular': '주아', 'Pretendard-Black': '프리텐다드 블랙', 'Pretendard-ExtraBold': '프리텐다드 엑스트라볼드', 'Pretendard-Bold': '프리텐다드 볼드', 'Pretendard-SemiBold': '프리텐다드 세미볼드', 'Gaegu-Bold': '개구', 'GamjaFlower-Regular': '감자꽃' }
const ORDER = Object.keys(NICE)
let X: { fonts: Font[]; effects: Saved[]; dir: string; n: number } = { fonts: [], effects: [], dir: '', n: 0 }
const subs = new Set<() => void>(), put = (v: Partial<typeof X>) => { X = { ...X, ...v }; subs.forEach(f => f()) }
export const useExtras = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => X)
export const extras = () => X
export const DEFAULT = 'Cafe24 Ssurround'

const loaded = new Map<string, Promise<unknown>>()
/** 화면(목록, 썸네일)에서 쓸 수 있게 글꼴을 읽어 둔다. 이름은 파일 이름 */
export const loadFont = (f: Font) => { let p = loaded.get(f.file); if (!p) { p = new FontFace(f.id, `url("${mediaUrl(f.file)}")`).load().then(x => document.fonts.add(x)); loaded.set(f.file, p); p.catch(() => loaded.delete(f.file)) } return p }
export async function lookFonts() {
  const l: Font[] = await api.fontList(), at = (f: Font) => f.own ? -1 : ORDER.indexOf(f.id)
  l.forEach(f => { f.label = NICE[f.id] ?? f.label })
  put({ fonts: l.sort((a, b) => at(a) - at(b) || a.label.localeCompare(b.label, 'ko')) })
  await Promise.all(l.map(f => loadFont(f).catch(() => {})))
  return l
}
export const lookEffects = async () => { const [effects, dir] = await Promise.all([api.effects(), api.effectDir()]); put({ effects, dir }) }
export const findFont = (name?: string) => X.fonts.find(f => f.names.some(n => n.toLowerCase() === name?.toLowerCase()))

/** 고르거나 끌어다 놓은 파일을 종류에 맞게 더한다 */
export async function addAny(list: string[], dir = '', asEffect = false): Promise<{ fonts: string[]; effects: string[]; files: string[]; folders: string[] } | null> {
  if (!list.length) return null
  const videos = asEffect ? list.filter(isVideo) : [], rest = list.filter(f => !videos.includes(f))
  try {
    const r = rest.length ? await api.addFiles(rest, dir) : { fonts: [], effects: [], files: [], folders: [], skipped: [] }
    for (const src of videos) {
      try { const e = await runJob('effect', '효과 영상 준비', { src, out: await api.effectOut(src) }); r.effects.push(fileName(e.out)) } catch (e: any) { r.skipped.push(`${fileName(src)}: ${e.message}`) }
    }
    if (r.fonts.length) { await lookFonts(); player?.newFonts(); refresh() }
    if (r.effects.length) await lookEffects()
    if (r.folders.length) setFolders([...new Set([...C.folders, ...r.folders])])
    const said = [r.fonts.length && `글꼴 ${r.fonts.length === 1 ? `"${r.fonts[0]}"` : r.fonts.length + '개'}`, r.effects.length && `효과 ${r.effects.length === 1 ? `"${r.effects[0]}"` : r.effects.length + '개'}`, r.files.length && `소스 ${r.files.length}개`, r.folders.length && `폴더 ${r.folders.length}개`].filter(Boolean)
    if (said.length) toast(`추가했어요: ${said.join(', ')}`)
    r.skipped.slice(0, 3).forEach((s: string) => toast(s, true)); if (r.skipped.length > 3) toast(`그 밖에 ${r.skipped.length - 3}개도 넣지 못했어요`, true)
    put({ n: X.n + 1 })
    return r
  } catch (e) { fail(e); return null }
}
export const pickFonts = async () => addAny(await api.pick('font'))
export const pickEffects = async () => addAny(await api.pick('effect'), '', true)
export async function dropFont(f: Font) { try { await api.dropFont(f.id); await lookFonts(); player?.newFonts(); refresh(); toast(`"${f.label}" 글꼴을 휴지통으로 옮겼어요`) } catch (e) { fail(e) } }
export async function dropEffect(e: Saved) { try { await api.dropEffect(e.file); await lookEffects(); toast(`"${e.name}" 효과를 휴지통으로 옮겼어요`) } catch (x) { fail(x) } }
export async function saveEffect(v: Effect) { try { await api.saveEffect(v); await lookEffects(); toast(`"${v.name}" 효과를 저장했어요`); return true } catch (e) { fail(e); return false } }

/** 글꼴 고르기. v 는 id(썸네일) 또는 자막용 이름 */
export function FontSelect({ v, by = 'name', on, none, label = '글꼴' }: { v?: string; by?: 'id' | 'name'; on: (v: string | undefined) => void; none?: string; label?: string }) {
  const { fonts } = useExtras(), now = by === 'id' ? fonts.find(f => f.id === v) : findFont(v)
  return <select className="fonts" aria-label={label} title={label} value={v ? now?.file ?? '?' : ''} style={now && { fontFamily: `"${now.id}"` }} onChange={async e => {
    const x = e.target.value
    if (x !== '+') { const f = fonts.find(f => f.file === x); return on(f?.[by]) }
    const r = await pickFonts(), f = r?.fonts.length && extras().fonts.find(f => f.label === r.fonts[0]); if (f) on(f[by])
  }}>{none != null && <option value="">{none}</option>}{v && !now && <option value="?">{v} (없는 글꼴)</option>}
    {fonts.map(f => <option key={f.file} value={f.file} style={{ fontFamily: `"${f.id}"` }}>{f.label}</option>)}<option value="+">+ 글꼴 추가…</option></select>
}

export function ExtraSettings() {
  const { fonts, effects, dir } = useExtras(), own = fonts.filter(f => f.own), [wait, setWait] = useState(false)
  useEffect(() => { lookFonts().catch(fail); lookEffects().catch(fail) }, [])
  const busy = (f: () => Promise<unknown>) => async () => { setWait(true); await f(); setWait(false) }
  return <><section data-extra="font"><div className="line"><span className="what"><b>글꼴</b><small>ttf, otf 파일을 더하면 자막, 제목, 썸네일에서 고를 수 있어요. 기본 글꼴 {fonts.length - own.length}개가 들어 있어요</small></span><button className="primary" disabled={wait} onClick={busy(pickFonts)}>추가</button></div>
    {own.map(f => <div key={f.file} className="line item"><span className="what" style={{ fontFamily: `"${f.id}"` }}>{f.label}</span><button aria-label={`${f.label} 지우기`} onClick={() => dropFont(f)}>지우기</button></div>)}</section>
    <section data-extra="effect"><div className="line"><span className="what"><b>효과</b><small>배경이 초록, 파랑, 검정이거나 투명한 효과 영상, 또는 다른 사람이 준 효과 파일을 더해요. 자막 효과는 자막을 고른 뒤 "내 효과로 저장"을 눌러 만들어요</small></span><button className="primary" disabled={wait} onClick={busy(pickEffects)}>추가</button></div>
      {effects.map(e => <div key={e.file} className="line item"><span className="what">{e.name}</span><button title="이 파일을 건네주면 다른 사람도 쓸 수 있어요" onClick={() => api.reveal(e.file)}>파일 보기</button><button aria-label={`${e.name} 지우기`} onClick={() => dropEffect(e)}>지우기</button></div>)}
      <div className="line item"><span className="path" title={dir}>{dir}</span><button onClick={() => api.openDir(dir)}>폴더 열기</button></div></section></>
}
export const isEffect = async (p: string) => isVideo(p) && p.toLowerCase().startsWith((await api.effectDir()).toLowerCase() + '\\')
