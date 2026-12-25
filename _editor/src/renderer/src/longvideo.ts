// 긴 다시보기(조각 MP4)를 필요한 자리만 읽어서 튼다. 그냥 <video> 에 넣으면 크로뮴이 조각 3만 개를 다 훑느라 몇 분이 걸린다.
import { api, mediaUrl } from './api'

const STEP = 4 << 20, AHEAD = 20
export function playLong(v: HTMLVideoElement, src: string, m: { dur: number; frag: { mime: string; init: number; zero: number; size: number } }, fail: (e: any) => void) {
  const ms = new MediaSource(), url = URL.createObjectURL(ms); let dead = false, sb: SourceBuffer, pos = 0, gen = 0, busy = false
  const read = async (a: number, b: number) => { const r = await fetch(mediaUrl(src), { headers: { Range: `bytes=${a}-${b - 1}` } }); if (r.status !== 206) throw new Error('영상을 읽지 못했어요'); return r.arrayBuffer() }
  const done = () => new Promise<void>((ok, no) => { if (!sb.updating) return ok(); sb.addEventListener('updateend', () => ok(), { once: true }); sb.addEventListener('error', () => no(new Error('이 영상은 미리보기로 틀 수 없어요')), { once: true }) })
  const ahead = (t: number) => { for (let i = 0; i < sb.buffered.length; i++) if (t >= sb.buffered.start(i) - 0.1 && t < sb.buffered.end(i)) return sb.buffered.end(i) - t; return -1 }
  const pump = async () => {
    if (busy || dead) return
    busy = true
    try {
      while (!dead) {
        const t = v.currentTime, left = ahead(t), g = gen
        if (left > AHEAD || (left >= 0 && pos >= m.frag.size)) break
        if (left < 0) { // 안 받아 둔 자리로 옮겼다
          const at = await api.ask('locate', { src, t }); if (dead) return
          if (g !== gen) continue
          sb.abort(); sb.timestampOffset = -m.frag.zero; pos = at.off
          if (sb.buffered.length) { sb.remove(0, Infinity); await done() }
          // 첫 화면이 나올 때까지 이어서 받는다
          while (!dead && g === gen && ahead(t) < 0.5 && pos < m.frag.size) await more()
          continue
        }
        await more()
        if (sb.buffered.length && t - sb.buffered.start(0) > 60) { sb.remove(0, t - 30); await done() }
      }
    } catch (e) { if (!dead) fail(e) } finally { busy = false }
  }
  const more = async () => { const end = Math.min(pos + STEP, m.frag.size), b = await read(pos, end); if (dead) return; sb.appendBuffer(b); pos = end; await done() }
  const seek = () => { if (ahead(v.currentTime) < 0) gen++; pump() }
  ms.addEventListener('sourceopen', async () => {
    try { ms.duration = m.dur; sb = ms.addSourceBuffer(m.frag.mime); sb.timestampOffset = -m.frag.zero; sb.appendBuffer(await read(0, m.frag.init)); await done(); v.addEventListener('seeking', seek); v.addEventListener('timeupdate', pump); pump() } catch (e) { fail(e) }
  }, { once: true })
  v.src = url
  return () => { dead = true; v.removeEventListener('seeking', seek); v.removeEventListener('timeupdate', pump); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url) }
}
