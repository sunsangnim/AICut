// 점검용: 앱을 따로 켜서(별도 설정 폴더) 화면 안에서 코드를 돌리고 캡처한다.  node scripts/drive.mjs <시험.mjs>
import { spawn, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const port = +(process.env.PORT ?? 9333), data = process.env.DATA ?? join(tmpdir(), 'aicut_test', 'profile' + port)
const env = { AICUT_SCREEN: 'MSI', ...process.env }; // 시험 창을 띄울 모니터 이름
delete env.ELECTRON_RUN_AS_NODE
const p = spawn(process.env.EXE ?? resolve('node_modules/electron/dist/electron.exe'), [...(process.env.EXE ? [] : ['.']), '--disable-features=CalculateNativeWinOcclusion', `--remote-debugging-port=${port}`, `--user-data-dir=${data}`], { env })
p.stderr.on('data', d => { if (/Error|error/.test(d) && !/DevTools|cache|GPU state/i.test(d)) console.log('[main]', String(d).trim().slice(0, 400)) })
p.on('exit', (c, s) => console.log('앱 종료', c, s))
const sleep = ms => new Promise(r => setTimeout(r, ms))
let page; for (let i = 0; i < 60 && !page; i++) { await sleep(250); page = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page' && x.url.startsWith('app'))).catch(() => null) }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
let n = 0; const w = new Map()
ws.onclose = () => console.log('연결 끊김')
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { w.get(d.id)?.(d); w.delete(d.id) } else if (d.method === 'Runtime.exceptionThrown') console.log('[예외]', d.params.exceptionDetails.exception?.description?.slice(0, 500)); else if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) console.log('[콘솔]', d.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 400)) }
const cdp = (method, params = {}) => new Promise(r => { w.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
await cdp('Runtime.enable')
const ev = async e => { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{const {S,...st}=__store,A=__actions,P=window.__player,wait=ms=>new Promise(r=>setTimeout(r,ms));${e}})()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value }
const shot = async f => writeFileSync(f, Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
const mouse = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o })
const drag = async (x, y, dx, dy, o) => { await mouse('mousePressed', x, y, o); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', x + dx * i / 8, y + dy * i / 8, o); await sleep(20) } await mouse('mouseReleased', x + dx, y + dy, o); await sleep(80) }
let up = false; for (let i = 0; i < 40 && !up; i++) { up = (await cdp('Runtime.evaluate', { expression: '!!(window.__store && window.__player)' })).result.result?.value; if (!up) await sleep(250) }
if (!up) console.log('화면이 안 떴어요', JSON.stringify((await cdp('Runtime.evaluate', { expression: 'document.documentElement.outerHTML.slice(0,800)' })).result.result))
let code = 0
try { await (await import(pathToFileURL(resolve(process.argv[2])))).default({ ev, shot, sleep, cdp, mouse, drag }) } catch (e) { console.log('실패:', e.stack ?? e); code = 1 }
spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F']); process.exit(code)
