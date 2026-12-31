import './media'
import { existsSync, statSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { app, nativeTheme, BrowserWindow, dialog, ipcMain, protocol, screen, shell } from 'electron'
import { runTurn, stopAi } from './ai'
import { aiModels, aiStatus, openAiWindow } from './ais'
import { serveMedia } from './media'
import { APP, applyPaths, CHANNEL, checkPath, fontFiles, moveLibrary, resolvePaths, ROOT, TOOLS, WORKS } from './paths'
import type { AiId } from '../core/ai'
import type { Pack, PathKey } from '../core/settings'
import * as X from './extras'
import { dropPack, packArgs, packs } from './packs'
import { guard, trust } from './net'
import { keepPlace, lastPlace } from './place'
import * as P from './project'
import * as U from './update'
import * as W from './worker'

let win: BrowserWindow
const seen = new Map<string, number>() // 편집 파일별로 마지막에 본 수정 시각 (밖에서 고쳤는지 확인)
const mark = (f: string) => seen.set(f, statSync(f).mtimeMs)
const proxies = new Map<string, Promise<string>>(), using = new Set<string>()
const cacheDir = () => join(app.getPath('userData'), 'proxy')

const api: Record<string, (...a: any[]) => any> = {
  open: async (spec: string) => { const r = await P.openProject(spec); mark(spec); await P.setSettings(s => ({ recent: [spec, ...s.recent.filter(x => x !== spec)].slice(0, 12) })); return r },
  create: async (name: string, wide: boolean, free = false, src?: string) => { const r = await P.createProject(name, wide, free, src); return api.open(r.spec) },
  save: async (spec: string, cfg: any) => {
    if (existsSync(spec) && seen.get(spec) !== statSync(spec).mtimeMs) { const theirs = await P.readJson(spec); mark(spec); return { theirs } }
    await P.writeJson(spec, cfg); mark(spec); return {}
  },
  check: async (spec: string) => { if (!existsSync(spec) || seen.get(spec) === statSync(spec).mtimeMs) return {}; const theirs = await P.readJson(spec); mark(spec); return { theirs } },
  version: P.saveVersion, bring: P.bring, fresh: P.fresh, list: P.listFolder, settings: P.getSettings, setSettings: async (v: any) => { const s = await P.setSettings(v); if (v.general) U.onClose(v.general.autoUpdate !== false); return s },
  updateState: U.updateState, checkUpdate: U.check, installUpdate: U.install,
  exists: (p: string) => existsSync(p),
  isDir: (p: string) => existsSync(p) && statSync(p).isDirectory(),
  pick: async (what: 'file' | 'files' | 'folder' | 'project' | 'image' | 'exe' | 'text' | 'font' | 'effect' | 'source') => {
    const r = await dialog.showOpenDialog(win, {
      defaultPath: what === 'project' ? WORKS : what === 'exe' ? process.env.USERPROFILE : CHANNEL,
      properties: what === 'folder' ? ['openDirectory'] : ['files', 'image', 'font', 'effect', 'source'].includes(what) ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: what === 'font' ? [{ name: '글꼴', extensions: ['ttf', 'otf'] }] : what === 'effect' ? [{ name: '효과', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'json'] }] : what === 'source' ? [{ name: '소스', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'mov', 'webm', 'mkv', 'm4v', 'mp3', 'wav', 'm4a', 'ogg'] }] : what === 'exe' ? [{ name: '실행 파일', extensions: ['exe', 'cmd', 'js'] }] : what === 'text' ? [{ name: '글 파일', extensions: ['md', 'txt'] }] : what === 'project' ? [{ name: '편집 파일', extensions: ['json'] }] : what === 'files' ? [] : what === 'image' ? [{ name: '이미지', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] : what === 'file' ? [{ name: '영상', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v'] }] : [],
    })
    await trust(r.filePaths); return r.filePaths
  },
  ask: W.ask, cancel: W.cancel,
  job: (id: string, name: string, args: object) => W.job(id, name, args, e => win.webContents.send('job', id, e)),
  proxy: (src: string) => {
    const out = P.proxyPath(src); using.add(out)
    if (existsSync(out)) return out
    if (!proxies.has(out)) proxies.set(out, W.job(out, 'proxy', { src, out }, () => {}).then(r => r.out).finally(() => proxies.delete(out)))
    return proxies.get(out)
  },
  ai: (t: any) => runTurn(t, e => win.webContents.send('ai', e)),
  aiStop: stopAi,
  aiStatus: async (id: AiId) => aiStatus(id, (await P.getSettings()).ais[id]?.path),
  aiModels: async (id: AiId, again = false) => aiModels(id, (await P.getSettings()).ais[id]?.path, again),
  aiWindow: async (id: AiId, what: 'login' | 'install') => openAiWindow(id, what, (await P.getSettings()).ais[id]?.path),
  setAi: (id: AiId, v: object) => P.setSettings(s => ({ ais: { ...s.ais, [id]: { ...s.ais[id], ...v } } })),
  paths: async () => { const p = (await P.getSettings()).paths; return { now: resolvePaths(p), own: p, restart: resolvePaths(p).root !== ROOT } },
  setPath: async (key: PathKey, value: string | null) => {
    if (value) checkPath(key, value)
    const s = await P.setSettings(s => { const paths = { ...s.paths, [key]: value || undefined }; return { paths, folders: moveLibrary(s.folders, s.paths, paths) } })
    applyPaths(s.paths); return s
  },
  /** 처음 설정: 고른 곳에 폴더를 만들고 바로 적용한다 */
  makeDirs: async (channel: string, root: string) => {
    for (const d of ['소스\\짤', '소스\\효과음', '편집본']) await mkdir(join(channel, d), { recursive: true }).catch(e => { throw new Error(`그 위치에 폴더를 만들 수 없어요. 다른 곳을 골라 주세요 (${e.code})`) })
    await mkdir(root, { recursive: true }).catch(e => { throw new Error(`큰 파일 폴더를 만들 수 없어요. 다른 곳을 골라 주세요 (${e.code})`) })
    const s = await P.setSettings(s => { const paths = { ...s.paths, channel, root }; return { paths, folders: moveLibrary(s.folders, s.paths, paths) } })
    if (resolvePaths(s.paths).root !== ROOT) W.stopAll()
    applyPaths(s.paths, true); return s
  },
  canGet: () => existsSync(join(TOOLS, 'aicut_download.py')),
  setupDone: () => P.setSettings({ setup: true }),
  packs, packArgs: (p: Pack) => packArgs(p), dropPack: (p: Pack) => dropPack(p),
  restart: () => { U.leave(); app.relaunch(); app.quit() },
  about: async () => { const l = await readdir(cacheDir()).catch(() => [] as string[]); return { version: app.getVersion(), cache: (await Promise.all(l.map(f => stat(join(cacheDir(), f)).then(s => s.size, () => 0)))).reduce((a, b) => a + b, 0) } },
  clearCache: async () => { // 지금 연 작업이 쓰는 것은 남긴다
    for (const f of await readdir(cacheDir()).catch(() => [] as string[])) if (!using.has(join(cacheDir(), f)) && !proxies.has(join(cacheDir(), f))) await rm(join(cacheDir(), f), { force: true }).catch(() => {})
  },
  paste: async (base: string, bytes: Uint8Array, ext: string) => { const f = await P.fresh(base, '.edit/첨부', `붙여넣기.${ext}`); await writeFile(f, bytes); return f },
  images: P.listImages,
  createImage: async (base: string, size: [number, number]) => { const f = await P.freshImage(base); await P.writeJson(f, { size, bg: '#000000', layers: [] }); return f },
  openImage: async (f: string) => { const doc = await P.readJson(f); mark(f); return doc },
  bytes: async (base: string, folder: string, name: string, bytes: Uint8Array, over = false) => { const f = over ? join(base, folder, name) : await P.fresh(base, folder, name); await mkdir(dirname(f), { recursive: true }); await writeFile(f, bytes); return f },
  fonts: fontFiles, fontList: X.fontList, dropFont: X.dropFont,
  effects: X.effects, saveEffect: X.saveEffect, dropEffect: X.dropEffect, effectOut: X.effectOut, effectDir: async () => X.effectDir(),
  addFiles: X.addFiles, openDir: async (p: string) => { if (p === X.effectDir()) await mkdir(p, { recursive: true }); if (existsSync(p) && statSync(p).isDirectory()) return shell.openPath(p) },
  reveal: (p: string) => shell.showItemInFolder(p),
  play: (p: string) => { if (/\.(mp4|mov|webm|mkv)$/i.test(p)) return shell.openPath(p) },
  log: () => shell.openPath(W.logFile()),
}

const FREE = new Set(['ai', 'save', 'version', 'setSettings', 'setAi']) // 받은 경로를 열지 않는 일 (ai 는 답을 따로 검사한다)
async function check(name: string, args: any[]) {
  if (FREE.has(name)) return
  await guard(args)
  if (name === 'job' && args[1] === 'render') { const cfg = await P.readJson(args[2].spec); await guard(cfg); args[2] = { ...args[2], cfg } } // 검사한 내용 그대로 렌더한다
}

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { win?.restore(); win?.focus() })
app.whenReady().then(async () => {
  applyPaths((await P.getSettings()).paths, true)
  serveMedia()
  const root = join(APP, 'out', 'renderer'), types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
  protocol.handle('app', async req => {
    const p = join(root, decodeURIComponent(new URL(req.url).pathname))
    if (!p.startsWith(root) || !existsSync(p)) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(await readFile(p)), { headers: { 'Content-Type': types[extname(p)] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } })
  })
  ipcMain.handle('api', async (e, name: string, args: any[]) => {
    if (e.senderFrame !== win.webContents.mainFrame || !Object.hasOwn(api, name)) throw new Error('허용되지 않은 요청')
    try { await check(name, args); return { ok: await api[name](...args) } } catch (x: any) { return { error: String(x?.message ?? x) } }
  })
  nativeTheme.themeSource = 'dark'
  const want = process.env.AICUT_SCREEN, on = want ? screen.getAllDisplays().find(d => d.label.includes(want))?.workArea : null // 점검용: 이름이 맞는 모니터에 연다
  const last = on ? null : lastPlace()
  win = new BrowserWindow({
    ...(on ? { x: on.x + Math.max(0, (on.width - 1600) >> 1), y: on.y + Math.max(0, (on.height - 960) >> 1) } : {}),
    icon: join(APP, 'assets', 'icon.ico'),
    width: 1600, height: 960, minWidth: 1000, minHeight: 640, backgroundColor: '#191919', title: 'AICut', autoHideMenuBar: true, ...last?.bounds,
    webPreferences: { preload: join(APP, 'out', 'preload', 'index.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  })
  if (last?.max) win.maximize()
  keepPlace(win)
  win.on('query-session-end', () => U.leave()) // 윈도우가 꺼지는 중에 설치를 시작하면 앱이 망가질 수 있다
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.loadURL('app://ui/index.html')
  U.watch(u => { if (!win.isDestroyed()) win.webContents.send('update', u) })
})
app.on('window-all-closed', () => app.quit())
app.on('will-quit', () => { stopAi(); W.stopAll() })
