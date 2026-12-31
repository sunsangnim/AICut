// AI 도구 찾기·로그인 확인·로그인 창 열기. 계정 정보는 각 도구가 보관하고 AICut 은 저장하지 않는다.
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { app } from 'electron'
import { type AiId, type Model, readModels } from '../core/ai'
import { kitEnv } from './paths'

const HOME = process.env.USERPROFILE ?? '', LOCAL = process.env.LOCALAPPDATA ?? '', NPM = join(process.env.APPDATA ?? '', 'npm')
const CODEX = 'node_modules/@openai/codex/bin/codex.js', CLAUDE = 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'
const DEF: Record<AiId, { exe: string; at: string[]; pkg?: string; login: string[]; status?: string[]; install: string }> = {
  claude: { exe: 'claude.exe', at: [join(HOME, '.local/bin/claude.exe'), join(NPM, CLAUDE)], pkg: CLAUDE, login: ['auth', 'login'], status: ['auth', 'status'], install: 'irm https://claude.ai/install.ps1 | iex' },
  codex: { exe: 'codex.exe', at: [join(NPM, CODEX), join(LOCAL, 'Programs/OpenAI/Codex/bin/codex.exe')], pkg: CODEX, login: ['login'], status: ['login', 'status'], install: 'irm https://chatgpt.com/codex/install.ps1 | iex' },
  gemini: { exe: 'agy.exe', at: [join(LOCAL, 'agy/bin/agy.exe')], login: ['login'], status: ['login', '--status'], install: 'irm https://antigravity.google/cli/install.ps1 | iex' },
  grok: { exe: 'grok.exe', at: [join(HOME, '.grok/bin/grok.exe')], login: ['login', '--oauth'], install: 'irm https://x.ai/cli/install.ps1 | iex' },
}
/** 클로드 코드 안에서 켜졌어도 새 대화로 */
export function cleanEnv() {
  const env: any = kitEnv()
  for (const k of Object.keys(env)) if (/^CLAUDE(CODE|_CODE)|^ELECTRON_RUN/.test(k)) delete env[k]
  return env
}
/** 이름만 주면 작업 폴더에 든 같은 이름의 파일이 먼저 켜질 수 있어서 전체 경로로 바꾼다 */
const onPath = (exe: string) => (process.env.PATH ?? '').split(';').filter(p => /^[a-z]:[\\/]/i.test(p)).map(p => join(p, exe)).find(p => existsSync(p)) ?? join(process.env.ProgramFiles ?? 'C:\\Program Files', 'nodejs', exe)
/** 실행 파일 찾기. 직접 고른 경로가 있으면 그것만 본다. */
export function findAi(id: AiId, custom?: string): { file: string; cmd: string; pre: string[] } | null {
  const d = DEF[id], real = (p: string) => /^\.(exe|js)$/i.test(extname(p)) ? p : d.pkg ? join(dirname(p), d.pkg) : '' // npm 이 만든 .cmd 는 바로 켤 수 없어서 진짜 파일을 찾는다
  const list = custom ? [real(custom)] : [...d.at, ...(process.env.PATH ?? '').split(';').filter(Boolean).map(p => join(p, d.exe))]
  const file = list.find(p => p && existsSync(p))
  return file ? /\.js$/i.test(file) ? { file, cmd: onPath('node.exe'), pre: [file] } : { file, cmd: file, pre: [] } : null
}
export async function aiStatus(id: AiId, custom?: string) {
  const f = findAi(id, custom)
  if (!f) return { file: '', login: false, install: DEF[id].install }
  const st = DEF[id].status
  const login = st ? await new Promise<boolean>(ok => execFile(f.cmd, [...f.pre, ...st], { env: cleanEnv(), windowsHide: true, timeout: 20000 }, (e, out) => ok(!e && !/"loggedIn":\s*false/.test(out))))
    : existsSync(process.env.GROK_AUTH_PATH || join(process.env.GROK_HOME || join(HOME, '.grok'), 'auth.json')) || !!process.env.XAI_API_KEY
  return { file: f.file, login, install: DEF[id].install }
}
/** 클로드: 작업 폴더에 든 설정과 MCP 를 읽지 않는다 (남이 준 폴더의 훅이 묻지 않고 실행된다) */
export const ALONE = ['--setting-sources', 'user', '--strict-mcp-config']
const LIST: Record<AiId, { args: string[]; input?: string }> = {
  claude: { args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', ...ALONE, '--settings', '{"enabledPlugins":{}}'], input: '{"type":"control_request","request_id":"1","request":{"subtype":"initialize"}}\n' }, // 묻기만 하고 대화는 하지 않는다
  codex: { args: ['debug', 'models'] }, gemini: { args: ['models'] }, grok: { args: ['models'] },
}
const lists = new Map<string, Promise<Model[]>>()
/** 지금 계정으로 쓸 수 있는 모델. 앱을 켠 동안 기억해 둔다 */
export function aiModels(id: AiId, custom?: string, again = false) {
  const f = findAi(id, custom); if (!f) throw new Error('실행 파일을 찾지 못했어요')
  const key = id + f.file, old = lists.get(key); if (old && !again) return old
  const cwd = join(app.getPath('userData'), 'ai-list'); mkdirSync(cwd, { recursive: true }) // 앱만 쓰는 빈 폴더. 남이 둔 설정이나 실행 파일을 읽지 않게 한다
  const p = new Promise<Model[]>((ok, no) => {
    const c = execFile(f.cmd, [...f.pre, ...LIST[id].args], { cwd, env: cleanEnv(), windowsHide: true, timeout: 30000, maxBuffer: 1 << 26 }, (_, out) => { try { ok(readModels(id, out)) } catch { no(new Error('모델 목록을 받지 못했어요. 로그인과 인터넷을 확인해 주세요')) } })
    c.stdin!.on('error', () => {}); c.stdin!.end(LIST[id].input ?? '')
  })
  lists.set(key, p); p.catch(() => { if (lists.get(key) === p) lists.delete(key) })
  return p
}
/** 설치나 로그인은 사용자가 보는 창에서 한다 (브라우저가 열리거나 코드를 붙여 넣을 수 있다) */
export async function openAiWindow(id: AiId, what: 'login' | 'install', custom?: string) {
  const q = (s: string) => `'${s.replaceAll("'", "''")}'`, f = findAi(id, custom)
  if (what === 'login' && !f) throw new Error('먼저 설치해 주세요')
  const run = what === 'install' ? DEF[id].install : `& ${[f!.cmd, ...f!.pre, ...DEF[id].login].map(q).join(' ')}`
  const file = join(app.getPath('userData'), `ai-${what}-${id}.ps1`)
  await writeFile(file, `\uFEFF$Host.UI.RawUI.WindowTitle = 'AICut ${what === 'install' ? '설치' : '로그인'}'\n$global:LASTEXITCODE = 0\ntry { ${run} } catch { Write-Host $_ -ForegroundColor Red; $global:LASTEXITCODE = 1 }\nif ($LASTEXITCODE) { Read-Host '끝나지 않았어요. 위 내용을 확인하고 엔터를 누르면 창이 닫혀요' } else { Write-Host '끝났어요. AICut으로 돌아가 주세요.' -ForegroundColor Green; Start-Sleep 3 }\n`, 'utf8')
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "AICut" powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${file}""`], { env: cleanEnv(), windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' })
}
