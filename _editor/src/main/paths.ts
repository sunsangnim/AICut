import { copyFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import { app } from 'electron'
import type { PathKey } from '../core/settings'
export const APP = resolve(app.getAppPath())
export const WORKER = join(APP, 'py', 'worker.py'), TOOLS = resolve(APP, '..', '_tools')
/** 설치 파일에 같이 든 도구 (개발 중에는 vendor/) */
const KIT = app.isPackaged ? process.resourcesPath : join(APP, 'vendor')
export let ROOT = '', PYTHON = '', FONTS = '', CHANNEL = '', WORKS = '', SOURCES = '', RULES = ''
/** 큰 파일 폴더에 직접 만든 파이썬(_venv)이 있으면 그 도구를 그대로 쓴다 */
export let OWN = false
type Paths = Partial<Record<PathKey, string>>
/** 비워 둔 곳은 기본값을 쓴다. 문서 폴더는 원드라이브로 올라가기 쉬워서 영상 폴더를 쓴다. */
export function resolvePaths(p: Paths) {
  const root = p.root || join(process.env.LOCALAPPDATA ?? app.getPath('home'), 'AICut')
  const channel = p.channel || process.env.AICUT_CHANNEL || join(app.getPath('videos'), 'AICut') // 환경 변수는 점검용
  return { root, channel, works: p.works || join(channel, '편집본'), sources: p.sources || join(channel, '소스'), rules: p.rules || join(channel, '규칙.md') }
}
const trio = (p: Paths) => { const r = resolvePaths(p); return [r.sources, join(r.channel, '편집소스'), r.works] }
export const libraryOf = (p: Paths) => trio(p).filter((f, i) => i !== 1 || existsSync(f))
/** 소스 목록에 있던 기본 폴더를 새 위치로 */
export const moveLibrary = (folders: string[], from: Paths, to: Paths) => { const a = trio(from), b = trio(to); return [...new Set(folders.map(f => a.includes(f) ? b[a.indexOf(f)] : f))] }
/** 큰 파일 폴더(root)는 켤 때 한 번만 정한다. 돌고 있는 작업기와 글꼴이 섞이지 않게. */
export function applyPaths(p: Paths, start = false) {
  const r = resolvePaths(p)
  if (start) {
    ROOT = r.root
    const own = join(ROOT, '_venv', 'Scripts', 'python.exe'), fonts = join(ROOT, '_fonts')
    OWN = existsSync(own); PYTHON = OWN ? own : join(KIT, 'python', 'python.exe'); FONTS = existsSync(fonts) ? fonts : join(KIT, 'fonts')
    if (!OWN && FONTS === fonts) for (const f of readdirSync(join(KIT, 'fonts'))) if (!existsSync(join(fonts, f))) try { copyFileSync(join(KIT, 'fonts', f), join(fonts, f)) } catch { /* 새 버전에 더해진 글꼴. 못 옮겨도 켜지게 한다 */ }
  }
  CHANNEL = r.channel; WORKS = r.works; SOURCES = r.sources; RULES = r.rules
}
export const fontFiles = () => readdirSync(FONTS).filter(f => /\.(ttf|otf)$/i.test(f)).map(f => join(FONTS, f))
/** 글꼴을 더할 수 있는 폴더. 설치 폴더 안의 글꼴은 업데이트하면 바뀌므로, 처음 더할 때 큰 파일 폴더로 옮겨 쓴다. */
export async function ownFonts() {
  const dir = join(ROOT, '_fonts')
  if (FONTS !== dir) { await cp(FONTS, dir, { recursive: true }); FONTS = dir }
  return dir
}
/** 같이 든 ffmpeg 를 먼저 찾게 한다. 직접 만든 도구를 쓰면 원래 PATH 그대로. */
export function kitEnv(env: NodeJS.ProcessEnv = process.env) {
  const e: NodeJS.ProcessEnv = { ...env, PYTHONIOENCODING: 'utf-8', NoDefaultCurrentDirectoryInExePath: '1' } // 지금 폴더에 든 프로그램을 켜지 않는다
  if (OWN) return e
  const key = Object.keys(e).find(k => k.toUpperCase() === 'PATH') ?? 'PATH'
  e[key] = join(KIT, 'bin') + delimiter + (e[key] ?? ''); e.PYTHONNOUSERSITE = '1'; delete e.PYTHONPATH; delete e.PYTHONHOME
  return e
}
export function checkPath(key: PathKey, p: string) {
  if (!existsSync(p)) throw new Error('그 위치를 찾지 못했어요')
  if (statSync(p).isDirectory() === (key === 'rules')) throw new Error(key === 'rules' ? '파일을 골라 주세요' : '폴더를 골라 주세요')
}
