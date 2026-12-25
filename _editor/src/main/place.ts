// 창의 마지막 위치와 크기를 기억한다
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, type BrowserWindow, type Rectangle, screen } from 'electron'
import { seen } from '../core/place'

const file = () => join(app.getPath('userData'), 'window.json')
/** 저장한 자리. 모니터가 빠져서 안 보이는 자리면 쓰지 않는다 */
export function lastPlace(): { bounds: Rectangle; max: boolean } | null {
  try {
    const v = JSON.parse(readFileSync(file(), 'utf8')), b = v.bounds
    return seen(b, screen.getAllDisplays().map(d => d.workArea)) ? { bounds: { x: b.x, y: b.y, width: b.width, height: b.height }, max: !!v.max } : null
  } catch { return null }
}
export function keepPlace(win: BrowserWindow) {
  let t: NodeJS.Timeout | undefined
  const save = () => { clearTimeout(t); if (!win.isDestroyed()) try { writeFileSync(file(), JSON.stringify({ bounds: win.getNormalBounds(), max: win.isMaximized() })) } catch { /* 못 적으면 다음에 기본 자리에 뜬다 */ } }
  const later = () => { clearTimeout(t); t = setTimeout(save, 500) }
  win.on('move', later); win.on('resize', later); win.on('close', save)
}
