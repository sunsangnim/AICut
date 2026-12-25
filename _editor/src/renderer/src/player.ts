// 미리보기: 영상·짤은 캔버스에 겹쳐 그리고, 자막은 완성본과 같은 libass 로 그린다. 계산은 compose_short.py 의 render() 를 따른다.
import JASSUB from 'jassub'
import { type Cam, camH } from '../../core/camera'
import { WarpLayer } from './warp'
import { joined, overlaysOn, outTime, type Placed, totalOf } from '../../core/timeline'
import { api, isAudio, isVideo, join, mediaUrl } from './api'
import { extras } from './extras'
import { S, height, placed, width } from './store'

const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b)
const smooth = (p: number) => p * p * (3 - 2 * p)
const db = (g = 0) => 10 ** (g / 20)
const lerp = (pts: number[][], t: number, k: number) => {
  if (t <= pts[0][0]) return pts[0][k]
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[k] + (b[k] - a[k]) * (t - a[0]) / (b[0] - a[0]) }
  return pts.at(-1)![k]
}
/** 장면 캡처: 원본의 네모 하나를 위쪽만 부드럽게 비치도록 얹는다 (compose_short.py 의 cam 과 같게) */
const camCv = document.createElement('canvas')
export function drawCam(c: CanvasRenderingContext2D, el: HTMLVideoElement, m: Cam, k: number) {
  const [x, y, w, h] = m.crop, H = camH(m), soft = Math.min((m.feather ?? 0) * m.w / w, H)
  if (soft <= 0) { c.drawImage(el, x, y, w, h, m.x, m.y, m.w, H); return }
  const cw = camCv.width = Math.max(Math.round(m.w * k), 1), ch = camCv.height = Math.max(Math.round(H * k), 1), g = camCv.getContext('2d')!
  g.drawImage(el, x, y, w, h, 0, 0, cw, ch)
  const f = g.createLinearGradient(0, 0, 0, soft * k); for (let n = 0; n <= 16; n++) f.addColorStop(n / 16, `rgba(0,0,0,${smooth(n / 16)})`)
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = f; g.fillRect(0, 0, cw, ch)
  c.drawImage(camCv, m.x, m.y, m.w, H)
}
interface Vid { el: HTMLVideoElement; path: string; gain?: GainNode; used: number; bad: boolean; tried: boolean }

export class Player {
  private warps: WarpLayer
  T = 0; playing = false; rate = 1; stats = { frames: 0, ms: 0, late: 0 }
  private c: CanvasRenderingContext2D; private top: CanvasRenderingContext2D; private tmp = document.createElement('canvas')
  private ac = new AudioContext({ latencyHint: 'interactive' }); private master = this.ac.createGain()
  private t0 = 0; private a0 = 0; private vids = new Map<string, Vid>(); private imgs = new Map<string, HTMLImageElement>()
  private bufs = new Map<string, AudioBuffer | null>(); private shots: AudioBufferSourceNode[] = []; private shotKey: any = null
  private sub: JASSUB | null = null; private assNow = ''; private subT = -1; private listeners = new Set<(t: number) => void>()
  private raf = 0; private dirty = true; private waitFrom = 0; private subBusy = false

  constructor(canvas: HTMLCanvasElement, top: HTMLCanvasElement, private host: HTMLElement) {
    this.c = canvas.getContext('2d', { alpha: false })!; this.top = top.getContext('2d')!
    this.warps = new WarpLayer(host, a => this.fontsOf(a))
    this.master.connect(this.ac.destination); this.setVolume(this.volume, this.muted)
    const loop = () => { this.raf = requestAnimationFrame(loop); this.tick() }
    loop()
  }
  destroy() { cancelAnimationFrame(this.raf); this.pause(); this.vids.forEach(v => { v.el.removeAttribute('src'); v.el.load() }); this.sub?.destroy(); this.warps.destroy(); this.ac.close() }
  onTime(f: (t: number) => void) { this.listeners.add(f); f(this.T); return () => { this.listeners.delete(f) } }
  /** 듣는 소리만 바꾼다 (완성본에는 영향 없음). 0~1 */
  volume = clamp(+(localStorage.getItem('volume') ?? 1) || 0); muted = localStorage.getItem('muted') === '1'
  setVolume(v: number, muted = false) {
    this.volume = clamp(v); this.muted = muted; localStorage.setItem('volume', String(this.volume)); localStorage.setItem('muted', muted ? '1' : '0')
    this.master.gain.setTargetAtTime(muted ? 0 : this.volume ** 2, this.ac.currentTime, 0.01) // 귀에 고르게 들리도록 제곱
  }
  /** 앞뒤 컷의 시작으로 */
  cut(dir: 1 | -1) {
    const p = placed(), T = this.now(), l = [...p.map(i => i.off), totalOf(p)]
    this.seek(dir > 0 ? l.find(t => t > T + 0.02) ?? T : l.findLast(t => t < T - (this.playing ? 0.7 : 0.02)) ?? 0)
  }
  skip(s: number) { this.seek(this.now() + s) }
  touch() { this.dirty = true }
  reset() { this.pause(); this.vids.forEach(v => { v.el.pause(); v.el.removeAttribute('src'); v.el.load() }); this.vids.clear(); this.imgs.clear(); this.bufs.clear(); this.seek(0) }

  private now() { return this.playing ? this.t0 + (this.ac.currentTime - this.a0) * this.rate : this.T }
  seek(t: number) {
    this.T = clamp(t, 0, Math.max(totalOf(placed()) - 0.001, 0)); this.t0 = this.T; this.a0 = this.ac.currentTime; this.dirty = true
    if (this.playing) this.schedule(true)
    this.listeners.forEach(f => f(this.T))
  }
  async play() {
    if (this.playing || !S.cfg.items.length) return
    await this.ac.resume()
    if (this.T >= totalOf(placed()) - 0.05) this.T = 0
    this.t0 = this.T; this.a0 = this.ac.currentTime; this.waitFrom = performance.now(); this.playing = true
    this.shotKey = null; this.stats = { frames: 0, ms: 0, late: 0 }
  }
  pause() { this.T = this.now(); this.playing = false; this.stopShots(); this.vids.forEach(v => v.el.pause()); this.dirty = true; this.listeners.forEach(f => f(this.T)) }
  toggle() { this.playing ? this.pause() : this.play() }
  setRate(r: number) { this.T = this.now(); this.t0 = this.T; this.a0 = this.ac.currentTime; this.rate = r; this.shotKey = null }

  private full = false // 완성본 크기로 그리는 중
  /** 지금 장면을 자막·짤까지 완성본 크기 그대로 */
  async snapshot(): Promise<Blob> {
    this.pause(); this.full = true; this.dirty = true; this.subT = -1
    try {
      const W = width(), H = height(), end = performance.now() + 10000, frame = () => new Promise(r => requestAnimationFrame(r))
      do { await frame(); if (performance.now() > end) throw new Error('장면을 그리지 못했어요. 미리보기에 장면이 보이는지 확인해 주세요') }
      while (this.dirty || this.c.canvas.width !== W || (S.info?.ass && (this.subBusy || this.assNow !== S.info.ass || Math.abs(this.subT - this.T) > 1e-4)))
      // 자막은 화면에 보이는 크기로 그려져 있어서, 완성본 크기로 한 번 더 그린다
      const subs = this.host.querySelector<HTMLCanvasElement>('canvas.subs'), sub = S.info?.ass && subs ? this.sub : null
      if (sub) { this.subBusy = true; await sub.renderer._resizeCanvas(W, H, 0, 0); await sub.renderer._draw(this.T, true); while (subs!.width !== W && performance.now() < end) await frame(); await frame() }
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; g.drawImage(this.c.canvas, 0, 0)
      if (sub) g.drawImage(subs!, 0, 0, W, H)
      this.paintWarp(g, W, H)
      g.drawImage(this.top.canvas, 0, 0)
      return await new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('장면을 저장하지 못했어요')), 'image/png'))
    } finally { this.full = false; this.dirty = true; this.sub?.resize(true).catch(() => {}); this.subBusy = false; this.subT = -1 }
  }

  // ------------------------------------------------ 소리
  private stopShots() { for (const s of this.shots) try { s.stop() } catch { /* 이미 끝남 */ } this.shots = [] }
  private buffer(rel: string) {
    const path = join(S.project!.base, rel)
    if (!this.bufs.has(path)) {
      this.bufs.set(path, null)
      fetch(mediaUrl(path)).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => this.ac.decodeAudioData(b)).then(b => { this.bufs.set(path, b); this.shotKey = null }).catch(() => {})
    }
    return this.bufs.get(path)
  }
  private schedule(force = false) {
    const { cfg } = S
    if (!force && this.shotKey === cfg) return
    this.shotKey = cfg; this.stopShots()
    const p = placed(), T = this.now(), list: { src: string; at: number; gain: number; from: number; dur: number; speed: number }[] = []
    for (const x of cfg.sfx ?? []) if (x.at != null || p[x.item ?? 0]) list.push({ src: x.src, at: x.at ?? outTime(p, x.item ?? 0, x.t), gain: x.gain_db, from: x.from ?? 0, dur: x.dur ?? 0, speed: 1 })
    if (cfg.comment_sfx) for (const m of cfg.comments ?? []) if (p[m.item]) list.push({ src: cfg.comment_sfx.src, at: outTime(p, m.item, m.s) + (cfg.comment_sfx.offset ?? 0), gain: cfg.comment_sfx.gain_db, from: 0, dur: 0, speed: 1 })
    for (const s of list) {
      if (isVideo(s.src)) continue
      const b = this.buffer(s.src); if (!b) continue
      const len = Math.min(s.dur || 1e9, b.duration - s.from), late = T - s.at
      if (late >= len) continue
      const n = this.ac.createBufferSource(), g = this.ac.createGain()
      n.buffer = b; n.playbackRate.value = this.rate; g.gain.value = db(s.gain); n.connect(g).connect(this.master)
      const when = this.ac.currentTime + Math.max(-late, 0) / this.rate, off = s.from + Math.max(late, 0), left = len - Math.max(late, 0)
      if (s.dur) { const end = when + left / this.rate; g.gain.setValueAtTime(db(s.gain), Math.max(end - 0.05, when)); g.gain.linearRampToValueAtTime(0, end) }
      n.start(when, off, left); this.shots.push(n)
    }
  }

  // ------------------------------------------------ 영상 준비
  private vid(key: string, rel: string, sound: boolean): Vid {
    const path = join(S.project!.base, rel)
    let v = this.vids.get(key)
    if (v && v.path !== path) { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); this.vids.delete(key); v = undefined }
    if (!v) {
      const el = document.createElement('video')
      el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.playsInline = true; el.muted = !sound
      const nv: Vid = v = { el, path, used: 0, bad: false, tried: false }
      const proxy = () => { if (nv.tried) { nv.bad = true; this.dirty = true; return } nv.tried = true; api.proxy(path).then(p => { el.src = mediaUrl(p) }).catch(() => { nv.bad = true; this.dirty = true }) }
      el.onerror = () => { if (el.getAttribute('src')) proxy() }
      el.onseeked = el.onloadeddata = () => { this.dirty = true }
      if (/\.mov$/i.test(path)) proxy(); else el.src = mediaUrl(path)
      if (sound) { nv.gain = this.ac.createGain(); nv.gain.gain.value = 0; this.ac.createMediaElementSource(el).connect(nv.gain).connect(this.master) }
      this.vids.set(key, v)
    }
    v.used = performance.now()
    return v
  }
  /** 영상이 t 초를 보여주게 한다. 준비가 안 됐으면 false */
  private sync(v: Vid, t: number, run: boolean): boolean {
    const el = v.el, end = Number.isFinite(el.duration) ? el.duration - 0.001 : t, want = clamp(t, 0, Math.max(end, 0))
    if (v.bad) return true
    if (el.readyState < 1) return false
    const go = run && t < end && t >= 0
    if (el.playbackRate !== this.rate) el.playbackRate = this.rate
    const far = Math.abs(el.currentTime - want)
    if (go) { if (el.paused && !el.seeking) { if (far > 0.04) el.currentTime = want; el.play().catch(() => {}) } else if (far > 0.15 * Math.max(this.rate, 1) && !el.seeking) el.currentTime = want }
    else { if (!el.paused) el.pause(); if (far > 0.008 && !el.seeking) el.currentTime = want }
    return el.readyState >= 2 && !(el.seeking && far > 0.15)
  }
  /** 그림이 준비될 때까지 (길어도 2초) 기다린다 */
  async ready(rel: string) { for (let n = 0; n < 100 && !this.image(rel); n++) await new Promise(r => setTimeout(r, 20)) }
  private image(rel: string) {
    const path = join(S.project!.base, rel); let i = this.imgs.get(path)
    if (!i) { i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { this.dirty = true }; i.src = mediaUrl(path); this.imgs.set(path, i) }
    return i.complete && i.naturalWidth ? i : null
  }

  // ------------------------------------------------ 그리기
  private tick() {
    if (!S.project) return
    if (!this.playing && !this.dirty) { this.subtitles(); return }
    const start = performance.now(), p = placed(), total = totalOf(p)
    let T = this.now()
    if (this.playing && T >= total) { this.T = this.t0 = Math.max(total - 0.001, 0); this.a0 = this.ac.currentTime; this.pause(); T = this.T }
    this.dirty = false
    const W = width(), H = height(), k = this.full ? 1 : Math.min(960 / Math.max(W, H) * (W > H ? 1.34 : 1), 1), cv = this.c.canvas
    const cw = Math.round(W * k), ch = Math.round(H * k)
    for (const x of [cv, this.top.canvas, this.tmp]) if (x.width !== cw || x.height !== ch) { x.width = cw; x.height = ch }
    const ready = this.frame(p, T, k)
    // 첫 화면이 준비될 때까지 시계를 멈춰 둔다 (소리와 화면이 같이 출발하게)
    if (this.playing) {
      if (!ready && performance.now() - this.waitFrom < 3000) { this.t0 = T = Math.min(T, this.T + 0.001); this.a0 = this.ac.currentTime; this.stopShots(); this.shotKey = null }
      else { if (ready) this.waitFrom = performance.now(); this.schedule(); this.T = T }
      const ms = performance.now() - start; this.stats.frames++; this.stats.ms += ms; if (ms > 16.7) this.stats.late++
      this.listeners.forEach(f => f(T))
    } else if (!ready) this.dirty = true
    this.subtitles()
    for (const [key, v] of this.vids) if (performance.now() - v.used > 4000 && this.vids.size > 6) { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); v.gain?.disconnect(); this.vids.delete(key) }
      else if (v.used < start) { if (!v.el.paused) v.el.pause(); if (v.gain) v.gain.gain.value = 0 }
  }
  private frame(p: Placed[], T: number, k: number) {
    const c = this.c, W = width(), H = height(), { cfg } = S
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none'; c.fillStyle = '#000'; c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    c.setTransform(k, 0, 0, k, 0, 0)
    let ready = true
    // 나누기만 한 컷들은 영상 하나로 이어서 튼다 (경계에서 새로 틀면 소리가 끊긴다)
    const isOn = (i: Placed) => T >= i.off - 1e-6 && (T < i.off + i.dd || i.n === p.length - 1)
    const key = (n: number): string => { while (joined(cfg, p, n)) n--; return cfg.items[n]._id }, live = new Set(p.filter(isOn).map(i => key(i.n)))
    for (const i of p) {
      if (T < i.off - 1.5 || T > i.off + i.dd + 0.05) continue
      const it = cfg.items[i.n], next = cfg.items[i.n + 1], on = isOn(i), id = key(i.n)
      if (!on && T < i.off) this.warm(cfg, p, i)
      if (!on && live.has(id)) continue
      const v = this.vid(id, it.src, true), local = T - i.off - i.lead, t = clamp(local, 0, i.d)
      const running = this.playing && on && local >= 0 && local < i.d
      const ok = this.sync(v, i.a + t, running)
      if (v.gain) {
        const xi = it.xfade && i.n ? clamp((T - i.off) / it.xfade) : 1, xo = next?.xfade ? clamp((i.off + i.dd - T) / next.xfade) : 1
        const fi = it.afade_in ?? (joined(cfg, p, i.n) ? 0 : 0.03), fo = it.afade_out ?? (joined(cfg, p, i.n + 1) ? 0 : 0.03)
        v.gain.gain.value = running ? db(it.gain_db) * (fi ? clamp(t / fi) : 1) * (fo ? clamp((i.d - t) / fo) : 1) * xi * xo : 0
      }
      if (!on) continue
      ready = ok && ready
      if (local >= i.d + 1e-3 && i.tail) continue // 뒤에 붙인 검은 화면
      c.save(); c.globalAlpha = it.xfade && i.n ? clamp((T - i.off) / it.xfade) : 1
      this.clip(it, i, v, t, W, H, k, running, local)
      c.restore()
    }
    // 효과 영상(vfx)은 자막 위
    const f = this.top; f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, f.canvas.width, f.canvas.height); f.setTransform(k, 0, 0, k, 0, 0)
    const band = cfg.title_band ?? 300, vh = cfg.video_h ?? H - band
    for (const x of cfg.vfx ?? []) {
      const sp = x.speed ?? 1, t = (T - x.at) * sp
      if (t < -1 || t > 60) continue
      const v = this.vid(x._id, x.src, x.audio !== false), dur = v.el.duration || 0, on = t >= 0 && t < dur
      this.sync(v, t, this.playing && on); if (sp !== 1) v.el.playbackRate = this.rate * sp
      if (v.gain) v.gain.gain.value = this.playing && on ? db(x.gain_db) : 0
      if (!on || v.el.readyState < 2) continue
      const s = x.fit ? W / v.el.videoWidth : vh / v.el.videoHeight, w = v.el.videoWidth * s, h = v.el.videoHeight * s
      f.save(); f.beginPath(); f.rect(0, band, W, vh); f.clip(); f.drawImage(v.el, (W - w) / 2, band + (vh - h) / 2, w, h); f.restore()
    }
    return ready
  }
  /** 곧 나올 컷의 첫 화면에 있는 짤을 미리 그 자리에 맞춰 둔다 (컷이 바뀌는 순간 불러오면 잠깐 사라져 깜빡인다) */
  private warm(cfg: typeof S.cfg, p: Placed[], i: Placed) {
    for (const o of overlaysOn(cfg, p, i.n)) {
      if (o.t[0] > i.a + 1 || o.t[1] <= i.a || (o.span && o.t[0] < i.a)) continue // 앞 컷에서 이어지는 짤은 지금 틀고 있는 그 영상이다
      if (o.video) this.sync(this.vid(o._id, o.video, false), this.clipAt(o, Math.max(i.a, o.t[0])), false); else this.image(o.img)
    }
  }
  /** 소스 시각 src 에 보여 줄 짤 영상의 자리. 다음 컷까지 이어지는 짤은 끝나면 처음부터 반복한다 */
  private clipAt(o: any, src: number) {
    const at = src - (o.video_t0 ?? 0), len = this.vids.get(o._id)?.el.duration ?? 0
    return o.span && at > 0 && len > 0 && len < Infinity ? at % len : at
  }
  private clip(it: any, i: Placed, v: Vid, t: number, W: number, H: number, k: number, run: boolean, local: number) {
    const c = this.c, cfg = S.cfg, src = i.a + t, el = v.el, sw = el.videoWidth || 1920, sh = el.videoHeight || 1080
    const mode = it.layout ?? (it.kind === 'clip' ? 'fill' : 'cover'), band = mode === 'cover' ? 0 : cfg.title_band ?? 300, vh = mode === 'cover' ? H : cfg.video_h ?? H - band
    const alpha = c.globalAlpha
    if (c.globalAlpha === 1) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H) }
    c.save(); c.beginPath(); c.rect(0, band, W, vh); c.clip()
    if (v.bad) { c.fillStyle = '#5b1f1f'; c.fillRect(0, band, W, vh); c.fillStyle = '#fff'; c.font = '48px sans-serif'; c.textAlign = 'center'; c.fillText('영상을 찾지 못했어요', W / 2, band + vh / 2) }
    else if (el.readyState >= 2) {
      const cover = (x: number, y: number, w: number, h: number) => { const s = Math.max(W / w, vh / h); c.drawImage(el, x, y, w, h, (W - w * s) / 2, band + (vh - h * s) / 2, w * s, h * s) }
      if (mode === 'fill' && it.views) {
        const q = [0, 1, 2].map(n => { let val = it.views.base[n], prev = val; for (const [m0, m1, g] of it.views.moves ?? []) { val += (g[n] - prev) * (m1 <= m0 ? +(src >= m0) : smooth(clamp((src - m0) / (m1 - m0)))); prev = g[n] } return val })
        const z = W / q[2]; c.drawImage(el, W / 2 - q[0] * z, band + vh / 2 - q[1] * z, sw * z, sh * z)
      } else if (mode === 'fill') {
        const [y0, y1] = it.crop_y ?? [0, sh], h = y1 - y0, w = Math.min(sw, h * W / vh), px = (f: number) => clamp(f * sw - w / 2, 0, sw - w)
        let x = px(it.focus_x ?? 0.5), prev = x
        for (const [m0, m1, f] of it.focus_moves ?? []) { const n = px(f); x += (n - prev) * smooth(clamp((src - m0) / (m1 - m0))); prev = n }
        c.drawImage(el, x, y0, w, h, 0, band, W, vh)
      } else if (mode === 'fit') {
        const [x, y, w, h] = it.crop ?? [0, 0, sw, sh], s = Math.min(W / w, vh / h)
        c.filter = `blur(${40 * k}px) brightness(.88)`; cover(x, y, w, h); c.filter = 'none'
        c.drawImage(el, x, y, w, h, (W - w * s) / 2, band + (vh - h * s) / 2, w * s, h * s)
      } else cover(0, 0, sw, sh)
    }
    c.restore()
    const blurTo = (a: number, b: any) => {
      if (a <= 0) return
      const g = this.tmp.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c.canvas, 0, 0)
      const h = (b.bottom ? H - band : vh), pad = (b.sigma ?? 22) * 2
      c.save(); c.beginPath(); c.rect(0, band, W, h); c.clip(); c.globalAlpha = alpha * a; c.filter = `blur(${(b.sigma ?? 22) * k}px)`
      // 가장자리가 어두워지지 않게 조금 크게 그린다
      c.drawImage(this.tmp, 0, band * k, W * k, h * k, -pad / 2, band - pad / 2, W + pad, h + pad); c.restore()
    }
    const bi = it.blur_in, ba = bi ? 1 - clamp((t - (bi.hold ?? 1.5)) / Math.max(bi.ease ?? 0.7, 1e-3)) : 0
    if (mode === 'fill' && bi && !bi.all) blurTo(ba, bi)
    if (it.cam && el.readyState >= 2 && !v.bad) drawCam(c, el, it.cam, k)
    const bubbles = (S.info?.bubbles ?? []).length ? (cfg.comments ?? []).map((m: any, n: number) => m.item === i.n && S.info!.bubbles[n] ? { ...S.info!.bubbles[n], t: [m.s, m.e], x: m.pos[0], y: m.pos[1] } : null).filter(Boolean) : []
    for (const o of [...overlaysOn(cfg, placed(), i.n), ...bubbles]) {
      const [o0, o1] = o.t
      if (src < o0 - 1 || src > o1) continue
      let pic: CanvasImageSource | null, pw = 0, ph = 0
      if (o.video) { const ov = this.vid(o._id, o.video, false); this.sync(ov, this.clipAt(o, src), run && src >= o0); pic = ov.el.readyState >= 2 && !ov.bad ? ov.el : null; pw = ov.el.videoWidth; ph = ov.el.videoHeight }
      else { const im = this.image(o.img); pic = im; pw = im?.naturalWidth ?? 0; ph = im?.naturalHeight ?? 0 }
      if (src >= o0 && o.back) { blurTo(1, { sigma: o.back.sigma }); c.globalAlpha = alpha * (1 - (o.back.dim ?? 0.45)); c.fillStyle = '#000'; c.fillRect(0, cfg.title_band ?? 300, W, cfg.video_h ?? H - (cfg.title_band ?? 300)); c.globalAlpha = alpha }
      if (src < o0 || !pic) continue
      const w = o.w_track ? lerp(o.w_track, src, 1) : o.w, h = w * ph / pw, [fi, fo] = o.fade ?? [0.15, 0]
      const [x, y] = o.track ? [lerp(o.track, src, 1), lerp(o.track, src, 2)] : o.anchor_br ? [o.anchor_br[0] - w, o.anchor_br[1] - h] : [o.x, o.y]
      c.globalAlpha = alpha * (o.opacity ?? 1) * (fi ? clamp((src - o0) / fi) : 1) * (fo ? clamp((o1 - src) / fo) : 1)
      c.drawImage(pic, x, y, w, h); c.globalAlpha = alpha
    }
    if (mode === 'fill' && bi?.all) blurTo(ba, bi)
    if (mode === 'fill' && it.blur_out) blurTo(clamp((src - it.blur_out.t) / (it.blur_out.ease ?? 0.7)), it.blur_out)
    const shade = (a: number, color = '000000') => { if (a > 0) { c.globalAlpha = alpha * a; c.fillStyle = '#' + color; c.fillRect(0, 0, W, H); c.globalAlpha = alpha } }
    if (it.fade_in) shade(1 - clamp(t / it.fade_in), it.fade_in_color)
    if (it.fade_out && local > i.d - it.fade_out) shade(clamp((t - i.d + it.fade_out) / it.fade_out), it.fade_out_color)
  }

  // ------------------------------------------------ 자막 (libass)
  private fontsIn = new Set<string>()
  /** 자막에 나오는 글꼴 파일만 (많이 더해 둬도 느려지지 않게) */
  private fontsOf(ass: string) { const names = new Set([...ass.matchAll(/^Style: [^,]+,([^,]+),/gm)].map(m => m[1])); return extras().fonts.filter(f => /^(Cafe24Ssurround|BlackHanSans-Regular)$/.test(f.id) || f.names.some(n => names.has(n))).map(f => f.file) }
  /** 글꼴이 늘거나 줄면 자막 그리는 도구를 새로 만든다 */
  newFonts() { if (this.subBusy) { setTimeout(() => this.newFonts(), 100); return } this.sub?.destroy(); this.warps.destroy(); this.sub = null; this.host.querySelector('canvas.subs')?.remove(); this.assNow = ''; this.subT = -1; this.dirty = true }
  private warpOf = () => typeof S.cfg.warp === 'object' && S.cfg.warp ? S.cfg.warp : {}
  /** 뒤틀기 자막을 g 에 얹는다 (화면을 떠서 쓰는 곳) */
  paintWarp(g: CanvasRenderingContext2D, W: number, H: number) { this.warps.paint(g, W, H, this.warpOf(), this.T, width()) }
  private async subtitles() {
    const ass = S.info?.ass, caps = S.infoFor?.captions
    if (extras().fonts.length) this.warps.draw(S.info?.warp ?? '', this.T, !!S.info?.warp && S.info.caps.some(c => caps?.[c[0]]?.warp && this.T >= c[1] - 0.05 && this.T <= c[2] + 0.5), this.warpOf(), width())
    if (!ass || this.subBusy || !extras().fonts.length) return
    const r = this.host.getBoundingClientRect(), w = Math.round(r.width * devicePixelRatio), h = Math.round(r.height * devicePixelRatio)
    if (!w || (this.sub && ass === this.assNow && Math.abs(this.T - this.subT) < 1e-4 && this.subW === w)) return
    this.subBusy = true
    try {
      if (!this.sub) {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.className = 'subs'; this.host.append(cv)
        this.fontsIn = new Set(this.fontsOf(ass))
        this.sub = new JASSUB({ canvas: cv, subContent: ass, fonts: [...this.fontsIn].map(mediaUrl), queryFonts: false, defaultFont: 'Cafe24 Ssurround' })
        await this.sub.ready
        setTimeout(() => { this.subT = -1 }, 700) // 글꼴이 늦게 들어오면 다시 그린다
      } else if (ass !== this.assNow) {
        const more = this.fontsOf(ass).filter(f => !this.fontsIn.has(f))
        if (more.length) { more.forEach(f => this.fontsIn.add(f)); await this.sub.renderer.addFonts(more.map(mediaUrl)) }
        await this.sub.renderer.setTrack(ass)
      }
      const T = this.T
      await this.sub.manualRender({ expectedDisplayTime: performance.now(), width: w, height: h, mediaTime: T }, ass !== this.assNow || this.subT < 0)
      if (this.subT >= 0 && ass !== this.assNow) (window as any).__subShown = performance.now()
      this.assNow = ass; this.subT = T; this.subW = w
    } catch (e) { console.error('자막', e) } finally { this.subBusy = false }
  }
  private subW = 0
  hasSound = (p: string) => isAudio(p)
}
export let player: Player
export const setPlayer = (p: Player) => { player = p }
