import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { app } from 'electron'
import { FONTS, kitEnv, PYTHON, ROOT, WORKER } from './paths'

const env = () => ({ ...kitEnv(), PYTHONUTF8: '1', AICUT_ROOT: ROOT, AICUT_FONTS: FONTS })
export const logFile = () => { const d = app.getPath('logs'); mkdirSync(d, { recursive: true }); return join(d, 'worker.log') }
export const log = (s: string) => { try { appendFileSync(logFile(), s) } catch { /* 로그는 못 써도 된다 */ } }
export const killTree = (p: ChildProcess) => { if (p.pid && p.exitCode === null) spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }) }

let server: ChildProcess | null = null, seq = 0
const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>()

function start() {
  const p = spawn(PYTHON, [WORKER, 'serve'], { env: env(), windowsHide: true })
  p.stderr!.on('data', d => log(String(d)))
  let worked = false
  createInterface({ input: p.stdout! }).on('line', line => {
    worked = true
    const r = JSON.parse(line), w = waiting.get(r.id)
    waiting.delete(r.id)
    r.ok ? w?.ok(r.result) : w?.no(new Error(r.error))
  })
  const dead = () => {
    if (server === p) server = null
    for (const w of waiting.values()) w.no(new Error(worked ? '편집 도구가 멈췄어요. 다시 해 보면 새로 켜져요.' : '편집 도구를 켜지 못했어요. AICut을 다시 설치해 보고, 그래도 안 되면 로그를 확인해 주세요.'))
    waiting.clear()
  }
  p.on('exit', dead); p.on('error', dead); p.stdin!.on('error', () => {})
  return p
}
export function ask(cmd: string, args: object): Promise<any> {
  server ??= start()
  const id = ++seq
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); server!.stdin!.write(JSON.stringify({ id, cmd, ...args }) + '\n') })
}

const GPU = new Set(['align', 'draft', 'render'])
let gpu: Promise<unknown> = Promise.resolve()
const jobs = new Map<string, { proc?: ChildProcess; cancelled?: boolean }>()

/** 오래 걸리는 일. GPU 를 쓰는 일은 하나씩 한다 (8GB). */
export function job(id: string, name: string, args: object, onEvent: (e: any) => void): Promise<any> {
  const j: { proc?: ChildProcess; cancelled?: boolean } = {}
  jobs.set(id, j)
  const run = () => new Promise<any>((ok, no) => {
    if (j.cancelled) return no(new Error('취소했어요'))
    const p = spawn(PYTHON, [WORKER, 'job', name], { env: env(), windowsHide: true })
    j.proc = p
    let last: any = null, tail = ''
    p.stderr!.on('data', d => { log(String(d)); tail = (tail + d).slice(-1500) })
    createInterface({ input: p.stdout! }).on('line', l => { const r = JSON.parse(l); 'ok' in r ? (last = r) : onEvent(r) })
    p.on('error', no)
    p.on('close', () => j.cancelled ? no(new Error('취소했어요')) : last?.ok ? ok(last.result) : no(new Error(last?.error ?? tail.trim().split('\n').pop() ?? '알 수 없는 오류')))
    p.stdin!.end(JSON.stringify(args) + '\n')
  }).finally(() => jobs.delete(id))
  if (!GPU.has(name)) return run()
  const r = gpu.then(run, run)
  gpu = r.catch(() => {})
  return r
}
export const busy = () => jobs.size > 0
export function cancel(id: string) { const j = jobs.get(id); if (j) { j.cancelled = true; if (j.proc) killTree(j.proc) } }
export function stopAll() { for (const j of jobs.values()) if (j.proc) killTree(j.proc); if (server) killTree(server) }
