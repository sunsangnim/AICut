// media://f/<경로> 로 내 컴퓨터 파일을 화면에 흘려보낸다. 영상 탐색이 되려면 Range 에 206 으로 답해야 한다.
import { protocol } from 'electron'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import { guard } from './net'

const TYPES: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf',
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])
export function serveMedia() {
  protocol.handle('media', async req => {
    const path = decodeURIComponent(new URL(req.url).pathname.slice(1))
    const type = TYPES[extname(path).toLowerCase()]
    if (!type) return new Response('지원하지 않는 파일', { status: 403 })
    try { await guard(path) } catch { return new Response('허락하지 않은 네트워크 파일', { status: 403 }) }
    let size: number
    try { size = (await stat(path)).size } catch { return new Response('없는 파일', { status: 404 }) }
    const head: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-cache' }
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') ?? '')
    let a = 0, b = size - 1
    if (m) {
      if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(+m[2], b) } else a = Math.max(size - +m[2], 0)
      if (a > b) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
      head['Content-Range'] = `bytes ${a}-${b}/${size}`
    }
    head['Content-Length'] = String(b - a + 1)
    const s = createReadStream(path, { start: a, end: Math.max(b, a) })
    s.on('error', () => {})
    return new Response(Readable.toWeb(s) as any, { status: m ? 206 : 200, headers: head })
  })
}
