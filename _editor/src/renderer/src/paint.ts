// 이미지 한 장 그리기. 화면 미리보기와 저장이 이 함수 하나를 쓴다.
import { cropOf, type Doc, imageHeight, type Layer, runs } from '../../core/image'
import { api, fileName, join, mediaUrl } from './api'

export const FONTS: [string, string][] = [['Cafe24Ssurround', '카페24 써라운드'], ['BlackHanSans-Regular', '검은고딕'], ['Jalnan2TTF', '여기어때 잘난체'], ['BagelFatOne-Regular', '베이글 팻'], ['DoHyeon-Regular', '도현'], ['Jua-Regular', '주아'],
  ['Pretendard-Black', '프리텐다드 블랙'], ['Pretendard-ExtraBold', '프리텐다드 엑스트라볼드'], ['Pretendard-Bold', '프리텐다드 볼드'], ['Pretendard-SemiBold', '프리텐다드 세미볼드'], ['Gaegu-Bold', '개구'], ['GamjaFlower-Regular', '감자꽃']]
let fonts: Promise<unknown> | null = null
export const loadFonts = () => fonts ??= api.fonts().then((l: string[]) => Promise.all(l.map(async f => { document.fonts.add(await new FontFace(fileName(f).replace(/\.\w+$/, ''), `url("${mediaUrl(f)}")`).load()) }))).catch(e => { fonts = null; throw e })

const imgs = new Map<string, HTMLImageElement | 'wait' | 'none'>()
let ready: () => void = () => {}
export const onReady = (f: () => void) => { ready = f }
export function image(base: string, rel: string): HTMLImageElement | null {
  const p = join(base, rel), v = imgs.get(p)
  if (v) return typeof v === 'string' ? null : v
  const el = new Image(); el.crossOrigin = 'anonymous'; imgs.set(p, 'wait')
  el.onload = () => { imgs.set(p, el); ready() }; el.onerror = () => { imgs.set(p, 'none'); ready() }
  el.src = mediaUrl(p)
  return null
}
export const isMissing = (base: string, rel?: string) => !!rel && imgs.get(join(base, rel)) === 'none'
/** 밖에서 파일이 바뀌었을 수 있을 때 다시 읽게 한다 */
export function forget() { imgs.clear(); cache.clear() }
async function settle(base: string, d: Doc) {
  await loadFonts()
  const need = d.layers.filter(l => !l.hidden && l.type === 'image').flatMap(l => [l.img, l.mask].filter(Boolean)) as string[]
  need.forEach(r => image(base, r))
  while (need.some(r => imgs.get(join(base, r)) === 'wait')) await new Promise(r => setTimeout(r, 20))
  const no = need.filter(r => isMissing(base, r))
  if (no.length) throw new Error(`없는 그림이 있어요: ${no.map(fileName).join(', ')}`)
}

export interface Bitmap { cv: HTMLCanvasElement; w: number; h: number } // w·h 는 테두리를 뺀 크기. cv 의 가운데가 레이어의 가운데
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(Math.ceil(w), 1); c.height = Math.max(Math.ceil(h), 1); return c }
const cache = new Map<string, { key: string; bit: Bitmap }>()
/** 붓질하는 동안에는 저장된 누끼 대신 이 캔버스를 쓴다 */
export const brushing: { id: string; mask: HTMLCanvasElement | null; n: number } = { id: '', mask: null, n: 0 }

export function bitmap(base: string, l: Layer): Bitmap | null {
  const { x, y, rot, opacity, hidden, lock, shadow, shadowColor, shadowX, shadowY, ...look } = l, key = JSON.stringify(look) + (brushing.id === l._id ? brushing.n : '')
  const old = cache.get(l._id); if (old?.key === key) return old.bit
  const bit = l.type === 'text' ? textBit(l) : imageBit(base, l)
  if (!bit) return old?.bit ?? null // 새 그림을 읽는 동안은 앞의 모습
  cache.set(l._id, { key, bit })
  return bit
}
function imageBit(base: string, l: Layer): Bitmap | null {
  const im = image(base, l.img), live = brushing.id === l._id ? brushing.mask : null, mask = live ?? (l.mask ? image(base, l.mask) : null)
  if (!im || (l.mask && !mask)) return null
  const nw = im.naturalWidth, nh = im.naturalHeight, [a, b, c, d] = cropOf(l), w = l.w, h = imageHeight(l, nw, nh), blur = l.blur ?? 0, st = l.stroke ?? 0
  const cut = canvas(w, h), g = cut.getContext('2d')!; g.imageSmoothingQuality = 'high'
  const part = (s: CanvasImageSource, sw: number, sh: number) => g.drawImage(s, a * sw, b * sh, (1 - a - c) * sw, (1 - b - d) * sh, 0, 0, w, h)
  if (l.flip) { g.translate(w, 0); g.scale(-1, 1) }
  part(im, nw, nh)
  if (mask) { g.globalCompositeOperation = 'destination-in'; part(mask, (mask as any).naturalWidth ?? mask.width, (mask as any).naturalHeight ?? mask.height) }
  const pad = Math.ceil(st + (mask ? blur * 3 : 0)) + 2, out = canvas(w + pad * 2, h + pad * 2), o = out.getContext('2d')!, full = canvas(out.width, out.height), f = full.getContext('2d')!
  const cx = out.width / 2, cy = out.height / 2
  f.filter = `brightness(${l.bright ?? 1}) contrast(${l.contrast ?? 1}) saturate(${l.sat ?? 1}) blur(${blur}px)`; f.imageSmoothingQuality = 'high'
  if (!mask) { f.beginPath(); f.roundRect(cx - w / 2, cy - h / 2, w, h, Math.min(l.radius ?? 0, w / 2, h / 2)); f.clip() }
  const grow = mask ? 0 : blur * 2.5 // 네모 그림은 흐려도 가장자리가 비지 않게 조금 크게 그리고 자른다
  f.drawImage(cut, cx - w / 2 - grow, cy - h / 2 - grow * h / w, w + grow * 2, h + grow * 2 * h / w)
  if (st) outline(o, full, st, l.strokeColor ?? '#ffffff')
  o.drawImage(full, 0, 0)
  return { cv: out, w, h }
}
/** 모양을 따라 두르는 테두리 (누끼면 스티커처럼) */
function outline(o: CanvasRenderingContext2D, src: HTMLCanvasElement, r: number, color: string) {
  const s = canvas(src.width, src.height), g = s.getContext('2d')!; g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, s.width, s.height)
  const n = Math.min(Math.max(Math.ceil(r * 4), 16), 96)
  for (const k of r > 6 ? [r, r / 2] : [r]) for (let i = 0; i < n; i++) o.drawImage(s, Math.cos(i / n * 2 * Math.PI) * k, Math.sin(i / n * 2 * Math.PI) * k)
}
const ruler = document.createElement('canvas').getContext('2d')!
function textBit(l: Layer): Bitmap {
  const font = `${l.size}px "${l.font ?? 'Cafe24Ssurround'}", "Malgun Gothic"`, lines = runs(l.text), lh = l.size * (l.lh ?? 1.1), st = l.stroke ?? 0, box = l.box ? l.boxPad ?? Math.round(l.size * 0.2) : 0
  ruler.font = font
  const plain = lines.map(r => r.map(x => x[0]).join('')), ws = plain.map(t => ruler.measureText(t).width), w = Math.max(...ws, l.size * 0.3) + box * 2, h = lh * lines.length + box * 2
  const pad = Math.ceil(st + l.size * 0.35) + 2, cv = canvas(w + pad * 2, h + pad * 2), c = cv.getContext('2d')!, x0 = cv.width / 2 - w / 2 + box, y0 = cv.height / 2 - h / 2 + box
  if (l.box) { c.fillStyle = l.box; c.beginPath(); c.roundRect(x0 - box, y0 - box, w, h, Math.min(l.radius ?? 0, w / 2, h / 2)); c.fill() }
  c.font = font; c.lineJoin = 'round'; c.textBaseline = 'alphabetic'
  const m = ruler.measureText('가'), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent
  for (const pass of st ? ['stroke', 'fill'] : ['fill']) lines.forEach((r, i) => { // 테두리를 먼저 다 그려야 옆 글자를 덮지 않는다
    let x = x0 + ({ left: 0, right: 1 }[l.align as string] ?? 0.5) * (w - box * 2 - ws[i]); const y = y0 + lh * (i + 0.5) + (up - down) / 2
    if (pass === 'stroke') { c.strokeStyle = l.strokeColor ?? '#000000'; c.lineWidth = st * 2; c.strokeText(plain[i], x, y); return }
    let done = ''
    for (const [t, hl] of r) { c.fillStyle = hl ? l.hl ?? '#ffd200' : l.color ?? '#ffffff'; c.fillText(t, x + ruler.measureText(done + t).width - ruler.measureText(t).width, y); done += t }
  })
  return { cv, w, h }
}
export function paint(c: CanvasRenderingContext2D, base: string, d: Doc) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, ...d.size); c.fillStyle = d.bg ?? '#000000'; c.fillRect(0, 0, ...d.size); c.imageSmoothingQuality = 'high'
  for (const l of d.layers) {
    const b = !l.hidden && bitmap(base, l); if (!b) continue
    c.save(); c.translate(l.x, l.y); c.rotate((l.rot ?? 0) * Math.PI / 180); c.globalAlpha = l.opacity ?? 1
    if (l.shadow || l.shadowX || l.shadowY) { c.shadowColor = l.shadowColor ?? '#000000'; c.shadowBlur = l.shadow ?? 0; c.shadowOffsetX = l.shadowX ?? 0; c.shadowOffsetY = l.shadowY ?? 0 }
    c.drawImage(b.cv, -b.cv.width / 2, -b.cv.height / 2); c.restore()
  }
  for (const id of cache.keys()) if (!d.layers.some(l => l._id === id)) cache.delete(id)
}
/** 완성본 파일 내용. JPG 는 유튜브 썸네일 한도(2MB) 안으로 화질을 맞춘다. */
export async function toFile(base: string, d: Doc, type: 'png' | 'jpg'): Promise<Uint8Array> {
  await settle(base, d)
  const cv = canvas(...d.size); paint(cv.getContext('2d')!, base, d)
  let blob: Blob
  for (let q = 0.95; ; q -= 0.05) { blob = await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('이미지를 저장하지 못했어요')), type === 'png' ? 'image/png' : 'image/jpeg', q)); if (type === 'png' || blob.size < 2e6 || q < 0.5) break }
  return new Uint8Array(await blob.arrayBuffer())
}
/** 그 점에 실제로 그려진 맨 위 레이어 (누끼의 빈 곳은 통과한다) */
export function hit(base: string, d: Doc, x: number, y: number): Layer | null {
  for (const l of [...d.layers].reverse()) {
    const b = !l.hidden && !l.lock && bitmap(base, l); if (!b) continue
    const a = -(l.rot ?? 0) * Math.PI / 180, dx = x - l.x, dy = y - l.y, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a)
    if (l.type === 'text' ? Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.h / 2 : (() => { const px = Math.floor(u + b.cv.width / 2), py = Math.floor(v + b.cv.height / 2); return px >= 0 && py >= 0 && px < b.cv.width && py < b.cv.height && b.cv.getContext('2d')!.getImageData(px, py, 1, 1).data[3] > 20 })()) return l
  }
  return null
}
