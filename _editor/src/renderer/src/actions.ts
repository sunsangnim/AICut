import { cellOf } from '../../core/camera'
import { sampleOf } from '../../core/effects'
import { dropKin, inSlot } from '../../core/card'
import { workName } from '../../core/naming'
import { removeItem, round, splitAt } from '../../core/timeline'
import { api, fileName, isAudio, isImage, isVideo, join } from './api'
import { addAny, findFont, isEffect } from './extras'
import { player } from './player'
import { needPack } from './packs'
import { C } from './prefs'
import { capTimes, patch, add, at, commit, fail, find, height, itemOfOverlay, load, newId, placed, runJob, S, save, type Sel, set, toast, total, width, without } from './store'

export const LONG = 600 // 10분 넘으면 쓸 구간만 잘라 온다
let askRange: (src: string, m: any, wide?: boolean) => void = () => {}
export const onAskRange = (f: typeof askRange) => { askRange = f }

let making: Promise<unknown> | null = null
/** 연 작업이 없으면 소스의 날짜와 제목(naming.ts)으로 새 작업을 만든다. 비율은 놓은 칸, 세로 영상이면 쇼츠, 아니면 지난번에 쓴 비율 */
async function begin(src: string, m: any, wide?: boolean) {
  await making
  if (S.project) return
  const w = wide ?? (m.h > m.w ? false : localStorage.getItem('wide') === '1'), name = workName(src).title
  making = load(api.create(name || '새 작업', w, true, src)).finally(() => { making = null })
  await making
}
export const lastWide = (wide: boolean) => localStorage.setItem('wide', wide ? '1' : '0')
export async function addClip(src: string, range?: [number, number], wide?: boolean) {
  try {
    const m = await api.ask('probe', { src })
    if (!m.w) return toast('영상 파일이 아니에요', true)
    if (!range && m.dur > LONG) return askRange(src, m, wide)
    if (!S.project) await begin(src, m, wide)
    const p = S.project; if (!p) return
    let rel: string, dur = m.dur
    if (range || m.astart - m.vstart > 0.05 || m.vcodec !== 'h264') {
      const [a, b] = range ?? [0, m.dur], n = fileName(src).replace(/\.[^.]+$/, '')
      const out = await api.fresh(p.base, 'source', range ? `${n}_${Math.round(a)}-${Math.round(b)}.mp4` : `${n}.mp4`)
      const r = await runJob('extract', '영상 가져오는 중', { src, a, b, out })
      rel = await api.bring(p.base, out, 'source'); dur = r.dur
    } else rel = await api.bring(p.base, src, 'source')
    if (S.project?.spec !== p.spec) return
    const cell = cellOf(S.cfg), thin = width() < height() && m.w && m.w / m.h < cell.W / cell.vh - 0.005 // 칸보다 좁은 세로 영상은 눌리지 않게 폭에 맞춘다
    commit(add(S.cfg, 'items', { kind: 'clip', src: rel, in: 0, out: round(dur), layout: width() > height() ? 'full' : 'fill', track: false, focus_x: 0.5, ...(thin ? { views: { base: [m.w / 2, m.h / 2, m.w] } } : {}) }))
  } catch (e) { fail(e) }
}
/** 도네카드의 짤 칸에 넣을 overlay (_id 없이). t = 소스 시각 [시작, 끝] */
export async function layIn(src: string, item: any, t: number[], slot: number[]) {
  const p = S.project!, gif = /\.gif$/i.test(src), m = await api.ask('probe', { src }), o: any = { t, fade: [0, 0], ...inSlot(slot, m.w, m.h) }
  if (!m.w) throw new Error(`짤로 쓸 수 없는 파일이에요: ${fileName(src)}`)
  if (isImage(src) && !gif) return { ...o, img: await api.bring(p.base, src, '사용소스/짤') }
  const dur = Math.max(item.out - t[0], t[1] - t[0]) // 나중에 늘려도 계속 움직이게 컷 끝까지 반복해 둔다
  if (gif) await api.bring(p.base, src, '사용소스/움짤')
  const out = await api.fresh(p.base, 'source', fileName(src).replace(/\.[^.]+$/, '.mp4'))
  const r = gif ? await runJob('gif', '움짤 준비하는 중', { src, dur: Math.min(dur, 60), out }) : null
  return { ...o, video: gif ? await api.bring(p.base, r.out, 'source') : await api.bring(p.base, src, '사용소스/영상'), video_t0: t[0] }
}
/** 짤·움짤·영상을 T 시각 화면에 얹는다 */
export async function addOverlay(src: string, T = player.T, pos?: [number, number]) {
  const p = S.project; if (!p || !S.cfg.items.length) return toast('먼저 영상을 넣어 주세요', true)
  try {
    const place = placed(), s = at(T), i = place[s.item], t = Math.max(s.t, i.a)
    const gif = /\.gif$/i.test(src), m = await api.ask('probe', { src })
    const dur = round(Math.min(gif || isImage(src) ? C.edit.stillDur : m.dur, Math.max(i.b - t, 0.3))), W = width(), H = height()
    let o: any
    if (isImage(src) && !gif) o = { img: await api.bring(p.base, src, '사용소스/짤') }
    else if (gif) {
      await api.bring(p.base, src, '사용소스/움짤')
      const out = await api.fresh(p.base, 'source', fileName(src).replace(/\.gif$/i, '.mp4'))
      const r = await runJob('gif', '움짤 준비하는 중', { src, dur: Math.max(i.b - t, dur), out }) // 나중에 늘려도 계속 움직이게 컷 끝까지 반복해 둔다
      o = { video: await api.bring(p.base, r.out, 'source'), video_t0: t }
    } else o = { video: await api.bring(p.base, src, '사용소스/영상'), video_t0: t }
    const w = Math.round(Math.min(W * 0.35, (H * 0.3) * (m.w || 1) / (m.h || 1))), h = w * (m.h || 1) / (m.w || 1), id = newId()
    const [cx, cy] = pos ?? [W / 2, H / 2]
    Object.assign(o, { _id: id, t: [t, round(t + dur)], fade: [0, 0], w, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) })
    if (S.project?.spec !== p.spec) return
    commit({ ...S.cfg, items: S.cfg.items.map((x, n) => n === s.item ? { ...x, overlays: [...x.overlays ?? [], o] } : x) })
    set({ sel: { kind: 'overlays', id } })
  } catch (e) { fail(e) }
}
export async function addSfx(src: string, T = player.T) {
  const p = S.project; if (!p) return toast('먼저 영상을 넣어 주세요', true)
  try {
    const rel = await api.bring(p.base, src, '사용소스/효과음'), id = newId()
    if (S.project?.spec !== p.spec) return
    commit(add(S.cfg, 'sfx', { _id: id, src: rel, at: round(T), gain_db: C.edit.sfxDb })); set({ sel: { kind: 'sfx', id } })
  } catch (e) { fail(e) }
}
/** 배경이 투명한 효과 영상을 화면 전체에 (자막 위) */
export async function addVfx(src: string, T = player.T) {
  const p = S.project; if (!p || !S.cfg.items.length) return toast('먼저 영상을 넣어 주세요', true)
  try {
    const rel = await api.bring(p.base, src, '사용소스/영상'), id = newId()
    if (S.project?.spec !== p.spec) return
    commit(add(S.cfg, 'vfx', { _id: id, src: rel, at: round(T), gain_db: C.edit.sfxDb })); set({ sel: { kind: 'vfx', id } })
  } catch (e) { fail(e) }
}
export function addCaption(T = player.T) {
  if (!S.cfg.items.length) return
  const s = at(T), i = placed()[s.item], id = newId()
  commit(add(S.cfg, 'captions', { _id: id, item: s.item, s: s.t, e: round(Math.min(s.t + 1.5, i.b + i.tail)), text: '새 자막' })); set({ sel: { kind: 'captions', id } })
}
/** 자막 효과 예시 영상을 자막에 입히고, 그 자막을 한 번 틀어 본다. T 를 주면 그 시각의 자막, 아니면 고른 자막(없으면 재생 위치의 자막) */
export function wearSample(path: string, T?: number) {
  const s = sampleOf(path)!, times = capTimes(), caps: any[] = S.cfg.captions ?? [], mine = S.sel?.kind === 'captions' ? caps.find(c => c._id === S.sel!.id) : null
  if (!s.look) return toast(`${s.name}: 어느 글자가 언제 뛸지 정해야 해서 AI 채팅에 시켜 주세요. 예) "표현이" 글자가 3초에 점프하게 해줘`, true)
  const under = (t: number) => { const l = caps.filter(c => { const v = times.get(c._id); return v && t >= v[0] && t < v[1] }); return l.includes(mine) ? mine : l[0] }
  const c = T == null ? mine ?? under(player.T) : under(T)
  if (!c) return toast(`효과(${s.name})를 입힐 자막을 먼저 눌러 주세요`, true)
  const sel: Sel = { kind: 'captions', id: c._id }, next = patch(S.cfg, sel, s.look)
  commit(s.look.warp && !next.warp ? { ...next, warp: { amount: 3.5, size: 36, fps: 5 } } : next); set({ sel })
  toast(`효과를 입혔어요: ${s.name}`); tryOut(c._id)
}
/** 자막 하나만 틀어 보고 그 자막 가운데에서 멈춘다 */
function tryOut(id: string) {
  const v = capTimes().get(id); if (!v) return
  const [a, b] = v; let ran = false
  player.pause(); player.seek(a); player.play()
  const off = player.onTime(t => {
    ran ||= player.playing
    if (!ran) return
    if (!player.playing || t < a - 0.1 || t > b + 0.5) return void setTimeout(() => off())
    if (t >= b - 0.05) setTimeout(() => { off(); if (player.playing) { player.pause(); player.seek((a + b) / 2) } })
  })
}
export async function dropFile(path: string, T?: number, pos?: [number, number], asClip = false) {
  if (sampleOf(path)) return wearSample(path, T)
  if (/\.compose\.json$/i.test(path)) return load(api.open(path))
  if (/\.(ttf|otf|effect\.json)$/i.test(path)) return void addAny([path])
  if (isAudio(path)) return addSfx(path, T)
  if (!asClip && S.cfg.items.length && await isEffect(path)) return addVfx(path, T)
  if (isVideo(path) && (asClip || !S.cfg.items.length)) return addClip(path)
  if (isImage(path) || isVideo(path)) return addOverlay(path, T, pos)
  toast(`넣을 수 없는 파일이에요: ${fileName(path)}`, true)
}
/** 여러 개를 놓으면 차례로 넣는다. 아직 영상이 없으면 영상부터 컷으로 붙인다 */
export async function dropFiles(list: string[], T?: number, pos?: [number, number], asClip = false) {
  const blank = !S.cfg.items.length, l = blank ? [...list.filter(isVideo), ...list.filter(f => !isVideo(f))] : list
  for (const f of l) await dropFile(f, T, pos, asClip || blank)
}
/** 탐색기나 소스 목록에서 끌어온 것 */
export function dropped(e: React.DragEvent): string[] {
  e.preventDefault()
  const own = e.dataTransfer.getData('application/x-source')
  return own ? own.split('\n') : [...e.dataTransfer.files].map(f => window.bridge.pathOf(f)).filter(Boolean)
}
export function remove(s: Sel | null) {
  if (!s) return
  if (s.kind === 'items') {
    const r = removeItem(S.cfg, S.cfg.items.findIndex(i => i._id === s.id)); commit(r.cfg)
    if (r.lost.length) toast(`이 컷에 있던 ${r.lost.length}개를 확인해 주세요: ${r.lost.slice(0, 4).join(', ')}. 되돌리기로 살릴 수 있어요`)
  } else commit(dropKin(without(S.cfg, s), s.id))
  set({ sel: null })
}
export const split = () => { const c = splitAt(S.cfg, player.T); if (c === S.cfg) toast('여기서는 나눌 수 없어요'); else commit(c) }
export function stamp(lat: number) {
  if (!S.cfg.items.length) return
  const T = Math.max(player.T - (player.playing ? lat / 1000 * player.rate : 0), 0), s = at(T)
  commit(add(S.cfg, '_stamps', { _id: newId(), item: s.item, t: s.t }))
}
export function unstamp() { const l = S.cfg._stamps ?? []; if (l.length) commit(without(S.cfg, { kind: '_stamps', id: l.at(-1)._id })) }

export async function draft() {
  const p = S.project, cfg = S.cfg; if (!p) return
  const has = (n: number) => (cfg.captions ?? []).some((c: any) => c.item === n), one = S.sel?.kind === 'items' ? cfg.items.findIndex(i => i._id === S.sel!.id) : -1
  const todo = (one >= 0 ? [one] : cfg.items.map((_, n) => n)).filter(n => cfg.items[n].kind === 'clip' && !has(n))
  if (!cfg.items.length) return toast('먼저 영상을 넣어 주세요', true)
  if (!todo.length) return toast('자막이 없는 컷이 없어요. 다시 따려면 그 컷의 자막을 먼저 지워 주세요')
  if (!await needPack('voice')) return
  try {
    for (const src of new Set(todo.map(n => cfg.items[n].src as string))) {
      const items = todo.filter(n => cfg.items[n].src === src).map(n => cfg.items[n])
      const r = await runJob('draft', '자막 초안', { src: join(p.base, src), ranges: items.map(i => [i.in, i.out]), glossary: C.edit.glossary })
      if (S.project?.spec !== p.spec) return
      const fresh = r.captions.flatMap((l: any[], k: number) => { const n = S.cfg.items.findIndex(i => i._id === items[k]._id); return n < 0 ? [] : l.map(c => ({ item: n, ...c, s: Math.max(c.s, items[k].in), e: Math.min(c.e, items[k].out) })) })
      if (!fresh.length) { toast('말소리를 찾지 못했어요'); continue }
      commit({ ...S.cfg, captions: [...S.cfg.captions ?? [], ...fresh] })
      toast(`자막 ${fresh.length}줄을 만들었어요. 눌러서 고쳐 주세요`)
    }
  } catch (e) { fail(e) }
}
export async function render(range?: [number, number]) {
  const p = S.project; if (!p) return
  if (!S.cfg.items.length) return toast('먼저 영상을 넣어 주세요', true)
  const lost = [...S.cfg.sfx ?? [], ...S.cfg.vfx ?? []].filter((x: any) => x._lost)
  if (S.info?.missing.length) return toast(`없는 파일이 있어서 렌더할 수 없어요: ${S.info.missing.map(fileName).join(', ')}`, true)
  if (!range && lost.length) return toast(`장면이 잘려 나간 효과음 ${lost.length}개를 먼저 정해 주세요 (주황색 표시)`, true)
  try {
    await save()
    player.pause()
    const spec = range ? p.spec : await api.version(p.spec, S.cfg)
    const out = range ? await api.fresh(p.base, '.edit/구간', '구간.mp4') : ''
    const r = await runJob('render', range ? '구간 렌더 중' : '렌더 중', { spec, stem: range ? `${p.stem}.구간` : p.stem, part: range ? { range, height: height() > width() ? 960 : 720, out } : null }, range ? range[1] - range[0] : total())
    toast(range ? '구간 렌더가 끝났어요' : '렌더가 끝났어요', false, r.out)
    const gone = [...new Set([S.cfg.fonts?.title, S.cfg.fonts?.caption, ...(S.cfg.captions ?? []).map((c: any) => c.font)])].filter(f => f && !findFont(f))
    if (gone.length) toast(`없는 글꼴이 있어서 다른 글꼴로 나왔어요: ${gone.join(', ')}`, true)
    if (range ? C.general.playRange : C.general.revealRender) range ? api.play(r.out) : api.reveal(r.out)
  } catch (e) { fail(e) }
}
export async function relink(rel: string) {
  const [f] = await api.pick('files'); if (!f || !S.project) return
  const to = await api.bring(S.project.base, f, 'source')
  const fix = (x: any): any => Array.isArray(x) ? x.map(fix) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ['src', 'img', 'video'].includes(k) && v === rel ? to : fix(v)])) : x
  commit(fix(S.cfg))
}
/** AI 에게 같이 넘길 지금 상태 */
export function context() {
  const p = placed(), s = S.cfg.items.length ? at(player.T) : null, x = find(S.cfg, S.sel)
  const lines = [`작업 폴더: ${S.project!.base}`, `재생 위치: 완성본 ${player.T.toFixed(3)}초` + (s ? ` (items[${s.item}] 의 소스 ${s.t.toFixed(3)}초)` : ''), `전체 길이: ${total().toFixed(2)}초, 화면 ${width()}×${height()}`]
  if (S.sel && x) lines.push(`선택한 항목 ("이거"): ${S.sel.kind}${S.sel.kind === 'overlays' ? ` (items[${itemOfOverlay(S.cfg, S.sel.id)}])` : ''} ${JSON.stringify(x)}`)
  ;(S.cfg._stamps ?? []).forEach((m: any, n: number) => { if (p[m.item]) lines.push(`스탬프 ${n + 1}번: 완성본 ${(p[m.item].off + p[m.item].lead + m.t - p[m.item].a).toFixed(3)}초 (items[${m.item}] 의 소스 ${m.t}초)`) })
  return lines.join('\n')
}
