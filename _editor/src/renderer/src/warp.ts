// 뒤틀기 자막 미리보기: 그 자막만 따로 그린 층에 노이즈 변위를 건다. 완성본은 compose_short.py 의 make_warp_layer 가 만든다
import JASSUB from 'jassub'
import { mediaUrl } from './api'

export interface Warp { amount?: number; size?: number; fps?: number }
const NS = 'http://www.w3.org/2000/svg'
export class WarpLayer {
  private sub: JASSUB | null = null; private cv: HTMLCanvasElement | null = null; private svg: SVGSVGElement | null = null
  private out: HTMLCanvasElement | null = null; private still = 0; private seen = -1 // out = 휘어서 보여 주는 층
  private ass = ''; private t = -1; private w = 0; private busy = false; private fonts = new Set<string>()
  constructor(private host: HTMLElement, private fontsOf: (ass: string) => string[]) {}
  destroy() { this.sub?.destroy(); this.sub = null; this.cv?.remove(); this.cv = null; this.out?.remove(); this.out = null; this.svg?.remove(); this.svg = null; this.ass = ''; this.t = -1 }
  /** k = 화면 px / 완성본 px. 덩어리 크기와 흔들림을 완성본과 비슷하게 맞춘다 (fractalNoise 는 가운데로 몰려 있어 배율을 키운다) */
  private noise(o: Warp, T: number, k: number) {
    if (!this.svg) {
      this.svg = document.createElementNS(NS, 'svg'); this.svg.setAttribute('width', '0'); this.svg.setAttribute('height', '0'); this.svg.style.position = 'absolute'
      this.svg.innerHTML = `<filter id="warp" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" numOctaves="1" result="n"/><feColorMatrix in="n" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G"/></filter>`
      document.body.append(this.svg)
    }
    const f = this.svg.firstElementChild!, [n, , d] = f.children, put = (e: Element, a: string, v: number) => { const s = String(v); if (e.getAttribute(a) !== s) e.setAttribute(a, s) }
    put(n, 'baseFrequency', +(0.7 / ((o.size ?? 20) * k)).toFixed(5)); put(n, 'seed', Math.floor(T * (o.fps ?? 5) + 1e-6) + 1); put(d, 'scale', +((o.amount ?? 20) * 3.4 * k).toFixed(2))
  }
  /** on = 지금 보이는 뒤틀기 자막이 있다 */
  async draw(ass: string, T: number, on: boolean, o: Warp, W: number) {
    if (this.out) this.out.style.visibility = on ? '' : 'hidden'
    const r = this.host.getBoundingClientRect()
    if (!on || !ass || !r.width) return
    // 작은 화면에서 바로 휘면 가장자리가 거칠다. 크게 그려서 휜 다음 줄여 보인다
    const w = Math.max(Math.round(r.width * devicePixelRatio), Math.round(W * 0.7)), h = Math.round(w * r.height / r.width), same = !!this.sub && ass === this.ass && Math.abs(T - this.t) < 1e-4 && this.w === w
    this.still = same && this.seen === T ? this.still + 1 : 0; this.seen = T
    if (this.out && this.sub && this.still < 60) { // 자막 그림이 조금 늦게 도착하므로 멈춘 뒤에도 잠깐 더 그린다
      if (this.out.width !== w || this.out.height !== h) { this.out.width = w; this.out.height = h }
      const g = this.out.getContext('2d')!; g.clearRect(0, 0, w, h); this.paint(g, w, h, o, T, W)
    }
    if (this.busy || same) return
    this.busy = true
    try {
      if (!this.sub) {
        const cv = this.cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.style.opacity = '0'
        const out = this.out = document.createElement('canvas'); out.className = 'warps'
        const under = this.host.querySelector('canvas.subs'); under ? under.after(cv, out) : this.host.append(cv, out)
        this.fonts = new Set(this.fontsOf(ass))
        this.sub = new JASSUB({ canvas: cv, subContent: ass, fonts: [...this.fonts].map(mediaUrl), queryFonts: false, defaultFont: 'Cafe24 Ssurround' })
        await this.sub.ready
        setTimeout(() => { this.t = -1 }, 700) // 글꼴이 늦게 들어오면 다시 그린다
      } else if (ass !== this.ass) {
        const more = this.fontsOf(ass).filter(f => !this.fonts.has(f))
        if (more.length) { more.forEach(f => this.fonts.add(f)); await this.sub.renderer.addFonts(more.map(mediaUrl)) }
        await this.sub.renderer.setTrack(ass)
      }
      await this.sub.manualRender({ expectedDisplayTime: performance.now(), width: w, height: h, mediaTime: T }, ass !== this.ass || this.t < 0)
      this.ass = ass; this.t = T; this.w = w
    } catch (e) { console.error('뒤틀기 자막', e) } finally { this.busy = false }
  }
  /** 지금 모습을 g 에 W×H 로 얹는다 */
  paint(g: CanvasRenderingContext2D, W: number, H: number, o: Warp, T: number, all: number) {
    if (!this.cv?.width || this.out?.style.visibility === 'hidden') return
    this.noise(o, T, W / all); g.save(); g.filter = 'url(#warp)'; g.drawImage(this.cv, 0, 0, W, H); g.restore()
  }
}
