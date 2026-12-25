import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, isAbsolute } from 'node:path'
import { app } from 'electron'
import { fill, type Settings } from '../core/settings'
import { workName } from '../core/naming'
import { libraryOf, WORKS } from './paths'

export const slash = (p: string) => p.replaceAll('\\', '/')
const safe = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim()

export const readJson = async (p: string) => JSON.parse((await readFile(p, 'utf8')).replace(/^\uFEFF/, ''))
/** 쓰다가 꺼져도 원래 파일이 깨지지 않게 옆에 쓰고 바꿔 끼운다 */
export async function writeJson(p: string, v: any) {
  await mkdir(dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  await writeFile(tmp, JSON.stringify(v, null, 2), 'utf8')
  await rename(tmp, p)
}
export const stemOf = (spec: string) => basename(spec).replace(/\.compose\.json$/i, '')

export async function openProject(spec: string) {
  const cfg = await readJson(spec)
  if (!Array.isArray(cfg.items)) throw new Error('편집 파일(compose.json)이 아니에요')
  return { spec, base: dirname(spec), stem: stemOf(spec), cfg }
}
const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
/** free: 같은 이름이 있으면 뒤에 번호를 붙인다. src: 날짜를 따올 소스 영상 (없으면 오늘) */
export async function createProject(name: string, wide: boolean, free = false, src?: string) {
  let n = safe(name)
  if (!n) throw new Error('이름을 적어 주세요')
  const day = (src && workName(src).day) || ymd(src && existsSync(src) ? statSync(src).mtime : new Date())
  const at = () => join(WORKS, `${day} ${n} ${wide ? '롱폼' : '쇼츠'}`, n), first = n
  if (free) for (let k = 2; existsSync(at()); k++) n = `${first} ${k}`
  const base = at()
  if (existsSync(base)) throw new Error('같은 이름의 작업이 이미 있어요')
  for (const x of ['source', '사용소스', 'render']) await mkdir(join(base, x), { recursive: true })
  const { edit } = await getSettings(), look = { caption_size: edit.captionSize, caption_outline: edit.captionOutline, caption_fade_out: edit.captionFade, ...(edit.font ? { fonts: { title: edit.font, caption: edit.font } } : {}) }
  const cfg = wide ? { size: [1920, 1080], fps: 60, title_band: 0, ...look, caption_bottom: 1000, items: [], captions: [], sfx: [] }
    : { fps: 60, title_band: 342, video_h: 1236, ...look, caption_y: 1540, caption_bottom: 1468, title_center: true, title_dy: 6, title_size: 100, items: [], captions: [], sfx: [] }
  const spec = join(base, `${n}.compose.json`)
  await writeJson(spec, cfg)
  return openProject(spec)
}
/** 내용이 같은 파일인지 (아주 큰 파일은 크기만 본다) */
export const same = async (a: string, b: string) => statSync(a).size === statSync(b).size && (statSync(a).size > 5e8 || await hash(a) === await hash(b))
const hash = async (p: string) => createHash('sha1').update(await readFile(p)).digest('hex')
/** 쓴 소스를 작업 폴더로 복사하고 compose 에 적을 상대 경로를 준다. 이미 그 안에 있으면 그대로. */
export async function bring(base: string, src: string, folder: string) {
  const rel = relative(base, src)
  if (!rel.startsWith('..') && !isAbsolute(rel)) return slash(rel)
  const dir = join(base, folder); await mkdir(dir, { recursive: true })
  const ext = extname(src), name = basename(src, ext)
  for (let k = 1; ; k++) {
    const to = join(dir, k > 1 ? `${name}_${k}${ext}` : name + ext)
    if (existsSync(to)) {
      if (await same(src, to)) return slash(relative(base, to))
      continue
    }
    await copyFile(src, to); return slash(relative(base, to))
  }
}
/** 겹치지 않는 새 파일 경로 */
export async function fresh(base: string, folder: string, name: string) {
  await mkdir(join(base, folder), { recursive: true })
  const ext = extname(name), n = safe(basename(name, ext))
  for (let k = 1; ; k++) { const p = join(base, folder, `${n}${k > 1 ? `_${k}` : ''}${ext}`); if (!existsSync(p)) return p }
}
export const listImages = async (base: string) => (await readdir(join(base, '썸네일')).catch(() => [] as string[])).filter(f => /\.image\.json$/i.test(f))
  .sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).map(f => ({ name: f.replace(/\.image\.json$/i, ''), file: join(base, '썸네일', f) }))
export async function freshImage(base: string) {
  const stem = basename(base)
  for (let k = 1; ; k++) { const f = join(base, '썸네일', `${stem}_썸네일${k > 1 ? `_${k}` : ''}.image.json`); if (!existsSync(f)) return f }
}
/** 최종 렌더 직전: 지금 설정을 _v번호 로 남기고, 예전 완성본도 버전 이름으로 옮긴다 */
export async function saveVersion(spec: string, cfg: any) {
  const base = dirname(spec), stem = stemOf(spec)
  const used = [...await readdir(base), ...await readdir(join(base, 'render')).catch(() => [])]
    .map(f => f.startsWith(stem + '_v') ? parseInt(f.slice(stem.length + 2)) : 0).filter(Boolean)
  const v = Math.max(0, ...used) + 1, old = join(base, 'render', `${stem}.mp4`)
  if (existsSync(old)) await rename(old, join(base, 'render', `${stem}_v${v}_이전.mp4`))
  const file = join(base, `${stem}_v${v}.compose.json`)
  await writeJson(file, cfg)
  return file
}
const MEDIA = /\.(mp4|mov|webm|mkv|m4v|mp3|wav|m4a|ogg|png|jpe?g|gif|webp)$/i
export async function listFolder(dir: string) {
  if (!existsSync(dir)) return null // 지워졌거나 드라이브가 빠졌다
  const all = await readdir(dir, { withFileTypes: true })
  return all.filter(e => !e.name.startsWith('_') && (e.isDirectory() || MEDIA.test(e.name) || /\.compose\.json$/i.test(e.name)))
    .map(e => ({ name: e.name, path: join(dir, e.name), dir: e.isDirectory(), big: !e.isDirectory() && statSync(join(dir, e.name)).size > 3e8 }))
    .sort((a, b) => +b.dir - +a.dir || a.name.localeCompare(b.name, 'ko', { numeric: true }))
}
export const proxyPath = (src: string) => {
  const s = statSync(src)
  return join(app.getPath('userData'), 'proxy', createHash('sha1').update(`${resolve(src)}|${s.size}|${s.mtimeMs}`).digest('hex') + '.webm')
}
const settingsFile = () => join(app.getPath('userData'), 'settings.json')
export const getSettings = async (): Promise<Settings> => { const v = await readJson(settingsFile()).catch(() => ({})); return fill(v, libraryOf(v.paths ?? {})) }
let writing: Promise<unknown> = Promise.resolve() // 동시에 저장해도 서로 덮어쓰지 않게 한 줄로
export const setSettings = (v: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => {
  const r = writing.then(async () => { const s = await getSettings(), n = { ...s, ...typeof v === 'function' ? v(s) : v }; await writeJson(settingsFile(), n); return n })
  writing = r.catch(() => {}); return r
}
