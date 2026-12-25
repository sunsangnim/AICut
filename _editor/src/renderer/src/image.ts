// 이미지 탭의 상태와 동작. 저장·되돌리기 방식은 영상 쪽(store.ts)과 같다.
import { useSyncExternalStore } from 'react'
import { type Doc, imageIds, isDoc, type Layer, mergeDoc } from '../../core/image'
import { same } from '../../core/merge'
import { api, fileName, isImage, isVideo, join } from './api'
import { brushing, forget, toFile } from './paint'
import { player } from './player'
import { needPack } from './packs'
import { at, fail, newId, runJob, S, toast, total } from './store'

interface IState { on: boolean; base: string; file: string | null; doc: Doc; list: { name: string; file: string }[]; sel: string | null; undo: Doc[]; redo: Doc[]; brush: null | 'erase' | 'restore'; size: number }
const blank: Doc = { size: [1280, 720], bg: '#000000', layers: [] }
export let I: IState = { on: false, base: '', file: null, doc: blank, list: [], sel: null, undo: [], redo: [], brush: null, size: 40 }
const subs = new Set<() => void>()
export const setI = (p: Partial<IState>) => { I = { ...I, ...p }; subs.forEach(f => f()) }
export function useImage<T>(pick: (s: IState) => T): T { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => pick(I)) }
export const layer = (id = I.sel) => I.doc.layers.find(l => l._id === id) ?? null
export const patchLayer = (d: Doc, id: string, c: Partial<Layer>): Doc => ({ ...d, layers: d.layers.map(l => { if (l._id !== id) return l; const r = { ...l, ...c } as Layer; for (const k in c) if (c[k] === undefined) delete r[k]; return r }) })

// ---------------------------------------------------------------- 고치기·되돌리기·저장
let saved: Doc = blank, timer: any, held: Doc | null = null, last = '', lastAt = 0
function apply(doc: Doc) { setI({ doc, ...(I.sel && !doc.layers.some(l => l._id === I.sel) ? { sel: null, brush: null } : {}) }); clearTimeout(timer); timer = setTimeout(save, 500) }
/** tag 가 같은 고침이 이어지면(색 고르기, 막대 끌기, 글 쓰기) 되돌리기 한 번으로 묶는다 */
export function commit(doc: Doc, tag = '') {
  if (!I.file || same(doc, I.doc)) return
  const join = tag && tag === last && Date.now() - lastAt < 900; last = tag; lastAt = Date.now()
  setI({ redo: [], ...(join ? {} : { undo: [...I.undo.slice(-99), I.doc] }) }); apply(imageIds(doc))
}
export const change = (c: Partial<Layer>, tag = '') => { if (I.sel) commit(patchLayer(I.doc, I.sel, c), tag && I.sel + tag) }
export const hold = () => { held = I.doc }
export const live = (doc: Doc) => setI({ doc })
export function drop() { const h = held; held = null; last = ''; if (!h || same(h, I.doc)) return; setI({ undo: [...I.undo.slice(-99), h], redo: [] }); apply(I.doc) }
const unbrush = () => { brushing.id = ''; brushing.mask = null } // 되돌린 누끼가 보이게
export function undo() { const d = I.undo.at(-1); if (!d || held) return; unbrush(); last = ''; setI({ undo: I.undo.slice(0, -1), redo: [...I.redo, I.doc] }); apply(d) }
export function redo() { const d = I.redo.at(-1); if (!d || held) return; unbrush(); last = ''; setI({ redo: I.redo.slice(0, -1), undo: [...I.undo, I.doc] }); apply(d) }
export async function save() {
  clearTimeout(timer)
  const { file, doc } = I
  if (!file || held || same(doc, saved)) return
  try { const r = await api.save(file, doc); if (I.file !== file) return; if (r.theirs) return outside(r.theirs); saved = doc } catch (e) { fail(e) }
}
function outside(theirs: any) {
  if (!isDoc(theirs)) return toast('밖에서 바뀐 이미지 파일이 깨져 있어 반영하지 않았어요', true)
  const m = mergeDoc(saved, I.doc, imageIds(theirs)); forget()
  setI({ undo: [...I.undo, I.doc], redo: [] }); saved = theirs; apply(imageIds(m.doc)); toast('밖에서 이미지가 바뀌어서 합쳤어요')
}
export async function checkOutside() { const f = I.file; if (!f || held) return; const r = await api.check(f).catch(() => ({})); if (r.theirs && I.file === f) outside(r.theirs) }
export function mergeAi(base: Doc, theirs: Doc) {
  forget(); const m = mergeDoc(base, I.doc, imageIds(theirs)), cuts = m.doc.layers.filter(l => l._cut)
  commit({ ...m.doc, layers: m.doc.layers.map(({ _cut, ...l }) => l as Layer) })
  for (const l of cuts) { const id = I.doc.layers.find(x => x._id === l._id)?._id; if (id) cutout(l._cut === 'thing' ? 'thing' : 'char', id, true) }
  return m.conflicts
}

// ---------------------------------------------------------------- 열기·만들기
export async function open(file: string) {
  try {
    await save(); const base = S.project!.base, doc = await api.openImage(file)
    if (!isDoc(doc)) throw new Error('이미지 파일이 깨져 있어요')
    if (S.project?.base !== base) return
    forget(); saved = doc; held = null; brushing.mask = null; brushing.id = ''
    setI({ base, file, doc: imageIds(doc), sel: null, undo: [], redo: [], brush: null })
  } catch (e) { fail(e) }
}
/** 작업이 바뀌면 그 작업의 이미지로 */
export async function follow() {
  await save(); const base = S.project?.base ?? ''
  if (base === I.base) return
  setI({ base, file: null, doc: blank, list: [], sel: null, undo: [], redo: [], brush: null })
  if (!base) return
  const list = await api.images(base); if (S.project?.base !== base) return
  setI({ list }); if (list.length) await open(list.at(-1).file)
}
export async function create(wide: boolean) {
  const p = S.project; if (!p) return
  try { const f = await api.createImage(p.base, wide ? [1280, 720] : [1080, 1920]); setI({ list: await api.images(p.base) }); await open(f) } catch (e) { fail(e) }
}
export function show(on: boolean) { if (on) player.pause(); else endBrush(); setI({ on }) }

// ---------------------------------------------------------------- 넣기
const put = (l: any, under = false) => { const n = { _id: newId(), ...l }; commit({ ...I.doc, layers: under ? [n, ...I.doc.layers] : [...I.doc.layers, n] }); setI({ sel: n._id }) }
async function place(src: string, folder: string, pos?: [number, number], fill = false) {
  const { base, file } = I; if (!file) return toast('먼저 이미지를 새로 만들어 주세요', true)
  const rel = await api.bring(base, src, folder), m = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`그림을 열지 못했어요: ${fileName(src)}`)); i.src = 'media://f/' + encodeURIComponent(join(base, rel)) })
  if (I.file !== file) return
  const [W, H] = I.doc.size, k = m.naturalWidth / m.naturalHeight, w = fill ? Math.max(W, H * k) : Math.min(m.naturalWidth, W * 0.5, H * 0.6 * k)
  put({ type: 'image', img: rel, x: Math.round(pos?.[0] ?? W / 2), y: Math.round(pos?.[1] ?? H / 2), w: Math.round(w) }, fill)
}
export async function addFiles(l: string[], pos?: [number, number]) {
  for (const f of l) try { if (isImage(f)) await place(f, '사용소스/이미지', pos); else toast(isVideo(f) ? '영상은 미리보기에서 장면을 고른 뒤 "장면 원본"으로 넣어 주세요' : `넣을 수 없는 파일이에요: ${fileName(f)}`, true) } catch (e) { fail(e) }
}
export async function pasteImage(f: File) {
  if (!I.file) return
  try { const p = window.bridge.pathOf(f) || await api.bytes(I.base, '썸네일/소스', `붙여넣기.${f.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`, new Uint8Array(await f.arrayBuffer())); await addFiles([p]) } catch (e) { fail(e) }
}
export function addText() { const [W, H] = I.doc.size, s = Math.round(Math.min(W, H) * 0.17); put({ type: 'text', text: '새 글자', font: 'Cafe24Ssurround', size: s, color: '#ffffff', stroke: Math.round(s * 0.09), strokeColor: '#000000', x: W / 2, y: H / 2 }) }
/** 재생 위치의 장면을 맨 아래에 깐다. raw = 자막·효과 없는 원본, 아니면 완성본 그대로 */
export async function addScene(raw: boolean) {
  const { base, file } = I, p = S.project; if (!file || !p) return
  if (!S.cfg.items.length) return toast('먼저 영상을 넣어 주세요', true)
  try {
    const T = Math.min(player.T, total() - 0.02), stamp = `장면_${T.toFixed(2)}초`
    let out: string
    if (raw) {
      const s = at(T), it = S.cfg.items[s.item]; if (!it.src || isImage(it.src)) return toast('이 컷은 영상이 아니에요', true)
      out = await api.fresh(base, '썸네일/소스', stamp + '.png'); await runJob('still', '장면 가져오는 중', { src: join(base, it.src), t: s.t, out })
    } else out = await api.bytes(base, '썸네일/소스', stamp + '_완성.png', new Uint8Array(await (await player.snapshot()).arrayBuffer()))
    if (I.file === file) await place(out, '썸네일/소스', undefined, true)
  } catch (e) { fail(e) }
}

// ---------------------------------------------------------------- 레이어
export function removeLayer(id = I.sel) { if (id) { endBrush(); commit({ ...I.doc, layers: I.doc.layers.filter(l => l._id !== id) }) } }
export function duplicate() { const l = layer(); if (!l) return; const n = { ...l, _id: newId(), x: l.x + 24, y: l.y + 24 }, i = I.doc.layers.indexOf(l); commit({ ...I.doc, layers: I.doc.layers.toSpliced(i + 1, 0, n) }); setI({ sel: n._id }) }
/** to = 아래에서부터 몇 번째 */
export function moveLayer(id: string, to: number) { const a = [...I.doc.layers], i = a.findIndex(l => l._id === id); if (i < 0) return; const [l] = a.splice(i, 1); a.splice(Math.min(Math.max(to, 0), a.length), 0, l); commit({ ...I.doc, layers: a }) }
const cutting = new Set<string>()
export async function cutout(kind: 'char' | 'thing', id = I.sel, ai = false) {
  const l = layer(id); if (!l || l.type !== 'image' || cutting.has(l._id)) return
  if (!await needPack('cutout') || !layer(l._id)) return
  const { base, file } = I; const steps = I.undo.length; cutting.add(l._id)
  try {
    const n = fileName(l.img).replace(/(_누끼)?(_\d+)?\.\w+$/, ''), out = await api.fresh(base, '썸네일/소스', `${n}_누끼.png`), mask = out.replace(/\.png$/, '.mask.png')
    await runJob('cutout', '누끼 따는 중', { src: join(base, l.img), crop: l.crop, kind, out, mask })
    if (I.file !== file || layer(l._id)?.img !== l.img) return
    commit(patchLayer(I.doc, l._id, { img: await api.bring(base, out, ''), mask: await api.bring(base, mask, ''), radius: undefined }))
    if (ai && steps === I.undo.length - 1) setI({ undo: I.undo.slice(0, -1) }) // AI 가 한 일은 되돌리기 한 번으로
  } catch (e) { fail(e) } finally { cutting.delete(l._id) }
}

// ---------------------------------------------------------------- 붓 (누끼 다듬기)
export function endBrush() { brushing.id = ''; brushing.mask = null; if (I.brush) setI({ brush: null }) }
export async function saveBrush() {
  const { id, mask } = brushing, { base, file } = I; if (!mask) return
  const n = brushing.n, bytes = new Uint8Array(await (await new Promise<Blob>(r => mask.toBlob(b => r(b!), 'image/png'))).arrayBuffer())
  try { const f = await api.bytes(base, '썸네일/소스', '붓.mask.png', bytes); if (I.file === file && layer(id) && brushing.n === n) commit(patchLayer(I.doc, id, { mask: await api.bring(base, f, '') })) } catch (e) { fail(e) }
}

export async function exportAs(type: 'png' | 'jpg') {
  const { base, file, doc } = I; if (!file) return
  try {
    await save(); const b = await toFile(base, doc, type), out = await api.bytes(base, '썸네일', `${fileName(file).replace(/\.image\.json$/i, '')}.${type}`, b)
    toast(`저장했어요 (${doc.size.join('×')}, ${(b.length / 1e6).toFixed(1)}MB)${b.length > 2e6 && doc.size[0] > doc.size[1] ? '. 유튜브 썸네일은 2MB까지라서 올릴 때는 JPG로 저장해 주세요' : ''}`, false, out)
  } catch (e) { fail(e) }
}
/** AI 에게 넘길 지금 모습과 상태 */
export async function forAi() {
  const l = layer(), f = await api.bytes(I.base, '.edit/첨부', '_지금이미지.png', await toFile(I.base, I.doc, 'png'), true)
  return { file: f, context: [`작업 폴더: ${I.base}`, `이미지 편집 중: ${fileName(I.file!)} (${I.doc.size.join('×')})`, `영상 재생 위치: 완성본 ${player.T.toFixed(3)}초` + (S.cfg.items.length ? ` (${S.cfg.items[at(player.T).item].src} 의 ${at(player.T).t.toFixed(3)}초)` : ''), l ? `선택한 레이어 ("이거"): ${JSON.stringify(l)}` : ''].filter(Boolean).join('\n') }
}
export function key(e: KeyboardEvent, hit: (f: () => void) => void) {
  const c = e.ctrlKey || e.metaKey, l = layer()
  if (c && e.code === 'KeyZ') return hit(e.shiftKey ? redo : undo)
  if (c && e.code === 'KeyY') return hit(redo)
  if (c && e.code === 'KeyD') return hit(duplicate)
  if (c) return
  if (e.code === 'Escape') return hit(() => I.brush ? endBrush() : setI({ sel: null }))
  if (I.brush && (e.key === '[' || e.key === ']')) return hit(() => setI({ size: Math.min(Math.max(Math.round(I.size * (e.key === '[' ? 0.8 : 1.25)), 4), 400) }))
  if (!l) return
  if (e.code === 'Delete' || e.code === 'Backspace') return hit(() => removeLayer())
  const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.code]
  if (d && !l.lock) hit(() => change({ x: l.x + d[0] * (e.shiftKey ? 10 : 1), y: l.y + d[1] * (e.shiftKey ? 10 : 1) }, 'move'))
}
