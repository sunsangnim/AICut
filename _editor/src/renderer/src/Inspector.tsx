import { Icon } from './Icon'
import { useEffect, useState } from 'react'
import { fileName } from './api'
import { addCaption, addSfx, relink, remove } from './actions'
import { type Look, limit, lookOf, wear, wears } from '../../core/effects'
import { DEFAULT, FontSelect, lookEffects, saveEffect, useExtras } from './extras'
import { player } from './player'
import { CapInput } from './Preview'
import { openCard } from './CardBox'
import { frameCut } from './Camera'
import { capTimes, commit, find, patch, placed, S, set, srcAt, useStore } from './store'
import { closeGap, round, spans, trimItem } from '../../core/timeline'

export function Num({ label, v, on, step = 0.1, unit }: { label: string; v: number | undefined; on: (n: number) => void; step?: number; unit?: string }) {
  const [t, setT] = useState(''), show = v == null ? '' : String(round(v, 3)); useEffect(() => setT(show), [show])
  const go = () => { const n = parseFloat(t); if (Number.isFinite(n) && String(n) !== show) on(n); else setT(show) }
  return <label className="num"><span>{label}</span><input type="number" step={step} value={t} onChange={e => setT(e.target.value)} onBlur={go} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') go(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); on(round((v ?? 0) + (e.key === 'ArrowUp' ? step : -step), 3)) } }} />{unit}</label>
}
const FX: [string, string, any][] = [['톡 커짐', 'pop', true], ['흔들림', 'shake', true], ['뒤틀기', 'warp', true], ['파랑 테두리', 'ring', true], ['꼬물꼬물', '꼬물꼬물', true], ['웨이브', 'wave', true]]

const RINGS = [['글자', 'fill', '3B6EA9'], ['테두리', 'ring', 'FFFFFF']] as const
/** 켜 둔 효과의 세기와 속도 */
function Strength({ x, up }: { x: any; up: (c: any) => void }) {
  const num = (label: string, k: string, was: number, step: number, by = 1, unit = '') => <Num key={k} label={label} v={round((x[k] ?? was) * by, 3)} step={step} unit={unit} on={v => up({ [k]: limit(k, v / by) })} />, flag = (n: string, k: string) => <button className={x[k] ? 'on' : ''} onClick={() => up({ [k]: x[k] ? undefined : true })}>{n}</button>
  const kind = x.wave ? 'wave' : x['꼬물꼬물'] || x.boil ? 'boil' : x.shake ? 'shake' : ''
  if (!kind && !x.ring) return null
  return <div className="row strength">{kind === 'shake' && <>{num('세기', 'shake_amp', 8, 1)}{num('간격', 'shake_step', x.shake_smooth ? 0.3 : 0.05, 0.05, 1, '초')}{flag('부드럽게', 'shake_smooth')}{flag('글자마다', 'shake_letters')}</>}
    {kind === 'boil' && <>{num('세기', 'boil_amp', 0.02, 0.5, 100)}{num('간격', 'boil_hold', 0.2, 0.05, 1, '초')}{num('기울기', 'boil_rot', 1, 0.5)}</>}
    {kind === 'wave' && <>{num('높이', 'wave_amp', 16, 2)}{num('한 번 출렁', 'wave_period', 0.5, 0.1, 1, '초')}{num('기울기', 'wave_rot', 0, 1)}</>}
    {x.ring && RINGS.map(([n, k, was]) => <label key={k} className="num"><span>{n}</span><input type="color" value={'#' + (x.ring[k] ?? was)} onChange={e => up({ ring: { ...(typeof x.ring === 'object' ? x.ring : {}), [k]: e.target.value.slice(1).toUpperCase() } })} /></label>)}</div>
}
/** 내 효과: 저장해 둔 모습을 한 번에 씌운다 */
function Mine({ x, up }: { x: any; up: (c: any, warp?: boolean) => void }) {
  const { effects } = useExtras(), [name, setName] = useState<string | null>(null), look = lookOf(x), any = Object.keys(look).length > 0
  useEffect(() => { lookEffects().catch(() => {}) }, [])
  const put = (l: Look) => up(wear(x, l), l.warp), save = async () => { if (name?.trim() && await saveEffect({ name: name.trim(), look })) setName(null) }
  return <div className="row mine">{name === null ? <button disabled={!any} title={any ? '지금 이 자막의 효과, 글꼴, 크기를 저장해요' : '먼저 이 자막에 효과나 글꼴을 골라 주세요'} onClick={() => setName('')}><Icon name="plus" size={13} />내 효과로 저장</button>
    : <><input autoFocus aria-label="효과 이름" placeholder="효과 이름" maxLength={40} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) save(); if (e.key === 'Escape') setName(null) }} /><button className="primary" disabled={!name.trim()} onClick={save}>저장</button><button onClick={() => setName(null)}>취소</button></>}
    {effects.map(e => { const on = wears(x, e.look); return <button key={e.file} className={on ? 'on' : ''} title="내 효과" onClick={() => put(on ? {} : e.look)}>{e.name}</button> })}</div>
}

export function Inspector() {
  const cfg = useStore(s => s.cfg), sel = useStore(s => s.sel), info = useStore(s => s.info), x = find(cfg, sel)
  if (!S.project) return null
  if (!sel || !x) return <Title />
  const up = (c: any) => commit(patch(S.cfg, sel, c)), p = placed(), miss = [x.src, x.video, x.img].find(f => f && info?.missing.includes(f))
  const Del = <button className="danger" onClick={() => remove(sel)}><Icon name="trash" size={14} />지우기</button>
  const head = (n: string) => <div className="ihead" data-kind={sel.kind}><b title={n}>{n}</b>{miss && <button className="danger" onClick={() => relink(miss)}>파일 다시 고르기</button>}{Del}</div>
  if (sel.kind === 'captions') {
    const t = capTimes(p).get(x._id) ?? [0, 0, 84, ''], yellow = /\*[^*]+\*/.test(x.text)
    return <div className="insp caption" key={x._id}>{head('자막')}<CapInput s={sel} />
      <div className="row">
        <button className={yellow ? 'on' : ''} title="글 일부만 하려면 글 안에서 *별표* 로 감싸세요" onClick={() => up({ text: yellow ? x.text.replaceAll('*', '') : x.text.split('\\N').map((l: string) => `*${l}*`).join('\\N') })}>노랑</button>
        {FX.map(([n, k, v]) => <button key={k} className={x[k] ? 'on' : ''} title={k === 'warp' ? '정확한 모습은 구간 렌더로 확인하세요' : ''} onClick={() => { let c = patch(S.cfg, sel, { [k]: x[k] ? undefined : v }); if (k === 'warp' && !x[k] && !c.warp) c = { ...c, warp: { amount: 3.5, size: 36, fps: 5 } }; commit(c) }}>{n}</button>)}
      </div>
      <div className="row"><Num label="시작" v={t[0]} on={n => up({ s: srcAt(p, x.item, n) })} /><Num label="끝" v={t[1]} on={n => { const e = srcAt(p, x.item, n); up({ e, span: spans(p, x.item, e) }) }} /><Num label="크기" step={2} v={t[2]} on={n => up({ size: n })} />
        {x.pos && <><Num label="가로" step={5} v={x.pos[0]} on={n => up({ pos: [n, x.pos[1]] })} /><Num label="세로" step={5} v={x.pos[1]} on={n => up({ pos: [x.pos[0], n] })} /><button onClick={() => up({ pos: undefined, size: undefined })}>원래 자리로</button></>}</div>
      <div className="row"><FontSelect v={x.font} none="작업 글꼴" label="이 자막의 글꼴" on={font => up({ font })} /><Strength x={x} up={up} /></div>
      <Mine x={x} up={(v, warp) => { let c = patch(S.cfg, sel, v); if (warp && !c.warp) c = { ...c, warp: { amount: 3.5, size: 36, fps: 5 } }; commit(c) }} />
    </div>
  }
  if (sel.kind === 'overlays') {
    const n = cfg.items.findIndex(i => (i.overlays ?? []).includes(x)), T = (t: number) => p[n].off + p[n].lead + t - p[n].a, [fi, fo] = x.fade ?? [0.15, 0]
    return <div className="insp">{head(x.card ? '도네카드' : fileName(x.video ?? x.img))}
      <div className="row">{x.card && <button className="primary" onClick={() => openCard(x._id)}><Icon name="card" size={14} />카드 고치기</button>}<Num label="시작" v={T(x.t[0])} on={v => { const t0 = srcAt(p, n, v), by = t0 - x.t[0]; up({ t: [t0, round(x.t[1] + by, 4)], ...(x.span ? { span: spans(p, n, x.t[1] + by) } : {}), ...(x.video ? { video_t0: round((x.video_t0 ?? 0) + by, 4) } : {}) }) }} /><Num label="끝" v={T(x.t[1])} on={v => { const t1 = srcAt(p, n, v); up({ t: [x.t[0], t1], span: spans(p, n, t1) }) }} />
        {x.w != null && <Num label="폭" step={10} v={x.w} on={w => up({ w })} />}{x.w != null && [0.8, 1.3, 1.5].map(k => <button key={k} onClick={() => up({ w: Math.round(x.w * k) })}>{k}배</button>)}</div>
      <div className="row">{x.x != null && !x.track && !x.anchor_br && <><Num label="가로" step={5} v={x.x} on={v => up({ x: v })} /><Num label="세로" step={5} v={x.y} on={v => up({ y: v })} /></>}
        <Num label="페이드인" v={fi} on={v => up({ fade: [Math.max(v, 0), fo] })} /><Num label="페이드아웃" v={fo} on={v => up({ fade: [fi, Math.max(v, 0)] })} /><Num label="투명도" step={0.05} v={x.opacity ?? 1} on={v => up({ opacity: v >= 1 ? undefined : Math.max(v, 0) })} /></div></div>
  }
  if (sel.kind === 'sfx' || sel.kind === 'vfx') return <div className="insp">{head(fileName(x.src))}
    {x._lost && <div className="warn">붙어 있던 장면이 잘려 나갔어요. 새 자리로 끌거나 지워 주세요. <button onClick={() => up({ _lost: undefined })}>이 자리 그대로</button></div>}
    <div className="row"><Num label="시각" step={0.05} v={x.at ?? (p[x.item ?? 0] ? p[x.item ?? 0].off + p[x.item ?? 0].lead + x.t - p[x.item ?? 0].a : 0)} on={v => up({ at: Math.max(v, 0), t: undefined, item: undefined, _lost: undefined })} /><Num label="음량" step={1} v={x.gain_db ?? 0} unit="dB" on={v => up({ gain_db: v })} />
      {sel.kind === 'sfx' ? <><Num label="길이" v={x.dur} on={v => up({ dur: v > 0 ? v : undefined })} /><Num label="소리 안 시작점" v={x.from ?? 0} on={v => up({ from: v > 0 ? v : undefined })} /></> : <Num label="배속" v={x.speed ?? 1} on={v => up({ speed: v > 0 && v !== 1 ? v : undefined })} />}{sel.kind === 'vfx' && <button className={x.fit ? 'on' : ''} title="옆이 잘리지 않게 가로에 맞춰요" onClick={() => up({ fit: x.fit ? undefined : true })}>전체 보이게</button>}
      <button onClick={() => player.seek(x.at ?? player.T)}>여기로 가기</button></div></div>
  if (sel.kind === 'comments') return <div className="insp" key={x._id}>{head('말풍선')}<CapInput s={sel} /><div className="row"><Num label="가로" step={5} v={x.pos[0]} on={v => up({ pos: [v, x.pos[1]] })} /><Num label="세로" step={5} v={x.pos[1]} on={v => up({ pos: [x.pos[0], v] })} /></div></div>
  if (sel.kind === '_stamps') return <Stamp x={x} head={head} />
  const n = cfg.items.indexOf(x), tog = (k: string, v: any) => up({ [k]: x[k] ? undefined : v })
  return <div className="insp">{head(`컷 ${n + 1} · ${fileName(x.src)}`)}
    <div className="row"><Num label="소스 시작" v={x.in} on={v => v < x.out && v >= 0 && commit(trimItem(S.cfg, n, v, x.out).cfg)} /><Num label="소스 끝" v={x.out} on={v => v > x.in && commit(trimItem(S.cfg, n, x.in, v).cfg)} />{x.gap > 0 && <><Num label="앞 빈 곳" v={x.gap} unit="초" on={v => v > 0 ? up({ gap: v }) : commit(closeGap(S.cfg, n))} /><button onClick={() => commit(closeGap(S.cfg, n))}>앞으로 붙이기</button></>}<Num label="음량" step={1} v={x.gain_db ?? 0} unit="dB" on={v => up({ gain_db: v || undefined })} />
      <select value={x.layout ?? 'fill'} title="화면 채우는 방식" onChange={e => up({ layout: e.target.value })}><option value="fill">세로로 잘라 채움</option><option value="fit">전체 + 흐린 배경</option><option value="full">띠 아래 가득</option><option value="cover">화면 전체 가득</option></select>
      <button className={x.cam || x.views ? 'on' : ''} title="원본 전체를 보면서 보일 곳을 고르고, 장면 캡처도 넣어요" onClick={() => frameCut(x._id)}><Icon name="portrait" size={14} />구도 잡기</button>
      {(x.layout ?? 'fill') === 'fill' && !x.views && <label className="num">가로 위치<input type="range" min={0} max={1} step={0.005} value={x.focus_x ?? 0.5} onChange={e => up({ focus_x: +e.target.value, track: false })} /></label>}</div>
    <div className="row"><button className={x.blur_in ? 'on' : ''} disabled={(x.layout ?? 'fill') !== 'fill'} onClick={() => x.blur_in ? up({ blur_in: undefined, lead: undefined }) : up({ blur_in: { hold: 0, ease: 0.7, sigma: 22, all: true, bottom: true }, lead: x.lead ?? 1 })}>흐린 시작</button>
      <button className={x.fade_out ? 'on' : ''} onClick={() => up(x.fade_out ? { fade_out: undefined, afade_out: undefined } : { fade_out: 1, afade_out: 1 })}>끝 검은 페이드</button><button className={x.fade_in ? 'on' : ''} onClick={() => tog('fade_in', 0.2)}>시작 페이드</button>
      {n > 0 && <button className={x.xfade ? 'on' : ''} onClick={() => up({ xfade: x.xfade ? undefined : 0.5, gap: undefined })}>앞 컷과 겹쳐 전환</button>}</div></div>
}
function Stamp({ x, head }: { x: any; head: (n: string) => React.ReactNode }) {
  const cfg = useStore(s => s.cfg), p = placed(), T = p[x.item] ? p[x.item].off + p[x.item].lead + x.t - p[x.item].a : 0, n = cfg._stamps.indexOf(x) + 1
  const used: string[] = [...new Set<string>((cfg.sfx ?? []).map((s: any) => s.src as string))]
  return <div className="insp">{head(`스탬프 ${n}번 · ${T.toFixed(3)}초`)}<div className="row"><button onClick={() => addCaption(T)}>여기에 자막</button>
    {used.map(s => <button key={s} onClick={() => addSfx(`${S.project!.base}\\${s.replaceAll('/', '\\')}`, T)}><Icon name="sound" />{fileName(s)}</button>)}
    <span className="mute">왼쪽 소스를 두 번 누르면 이 자리에 들어가요</span></div>
    <div className="row"><button onClick={() => navigator.clipboard.writeText(cfg._stamps.map((m: any) => (p[m.item].off + p[m.item].lead + m.t - p[m.item].a).toFixed(3)).join('\n'))}>시각 모두 복사</button><button className="danger" onClick={() => { commit({ ...S.cfg, _stamps: [] }); set({ sel: null }) }}>스탬프 모두 지우기</button></div></div>
}
function Title() {
  const cfg = useStore(s => s.cfg), v = (cfg.headline ?? []).join('\n'), [t, setT] = useState(v); useEffect(() => setT(v), [v])
  if ((cfg.title_band ?? 300) === 0) return <div className="insp"><span className="mute">화면이나 아래 줄에서 항목을 누르면 여기서 고칠 수 있어요</span><label className="num"><span>자막 글꼴</span><FontSelect label="자막 글꼴" v={cfg.fonts?.caption ?? DEFAULT} on={f => f && commit({ ...S.cfg, fonts: { ...cfg.fonts, caption: f } })} /></label></div>
  const go = () => { if (t !== v) commit({ ...S.cfg, headline: t.trim() ? t.split('\n') : undefined } as any) }
  return <div className="insp"><div className="ihead"><b>제목</b><span className="mute">*별표*로 감싸면 노란색이에요</span></div>
    <textarea aria-label="제목" className="capinput" rows={Math.max(t.split('\n').length, 1)} value={t} placeholder="위 검은 띠에 들어갈 제목" onChange={e => setT(e.target.value)} onBlur={go} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go() } }} />
    <div className="row"><Num label="크기" step={2} v={cfg.title_size ?? 104} on={n => commit({ ...S.cfg, title_size: n })} /><FontSelect label="제목 글꼴" v={cfg.fonts?.title ?? DEFAULT} on={f => f && commit({ ...S.cfg, fonts: { ...cfg.fonts, title: f } })} /><Num label="자막 크기" step={2} v={cfg.caption_size ?? 84} on={n => commit({ ...S.cfg, caption_size: n, ...(cfg.caption_fit ? { caption_fit: { ...cfg.caption_fit, max: n } } : {}) })} /><FontSelect label="자막 글꼴" v={cfg.fonts?.caption ?? DEFAULT} on={f => f && commit({ ...S.cfg, fonts: { ...cfg.fonts, caption: f } })} /></div></div>
}
