// 처음 보는 네트워크 컴퓨터의 파일은 사용자가 허락해야 연다 (편집 파일을 AI나 다른 사람이 고쳤을 수 있다)
import { BrowserWindow, dialog } from 'electron'
import { hostsIn } from '../core/net'
import { getSettings, setSettings } from './project'

const asked = new Map<string, Promise<boolean>>() // 막은 곳은 앱을 다시 켤 때까지 다시 묻지 않는다
/** 이미 믿는 곳: 허락한 곳, 설정에 넣은 폴더, 전에 연 작업 */
export async function knownHosts() { const s = await getSettings(); return hostsIn([s.hosts, s.paths, s.folders, s.recent].flatMap(v => Array.isArray(v) ? v : Object.values(v ?? {})), new Set(s.hosts)) }
/** 사용자가 직접 고른 파일의 컴퓨터는 믿는다 */
export async function trust(v: unknown) { const l = hostsIn(v); if (l.size) await setSettings(s => ({ hosts: [...new Set([...s.hosts ?? [], ...l])] })) }
export async function guard(v: unknown) {
  const l = hostsIn(v); if (!l.size) return
  const known = await knownHosts()
  for (const h of l) {
    if (h === '?' || h === '.') throw new Error('쓸 수 없는 형식의 경로예요')
    if (known.has(h)) continue
    if (!asked.has(h)) asked.set(h, ask(h))
    if (!await asked.get(h)) throw new Error(`네트워크 컴퓨터 "${h}"의 파일이라 열지 않았어요. 아는 곳이면 앱을 다시 켠 뒤 허락해 주세요`)
  }
}
async function ask(h: string) {
  const o = { type: 'warning' as const, title: 'AICut', message: `네트워크의 다른 컴퓨터 "${h}"에 있는 파일을 열려고 해요.`, detail: '직접 쓰는 공유 폴더나 NAS라면 허락해 주세요. 모르는 이름이면 막아 주세요. 열면 윈도우 로그인 정보가 그 컴퓨터로 전해질 수 있어요.', buttons: ['막기', '허락'], defaultId: 0, cancelId: 0, noLink: true }
  const w = BrowserWindow.getAllWindows()[0], ok = (await (w ? dialog.showMessageBox(w, o) : dialog.showMessageBox(o))).response === 1
  if (ok) await setSettings(s => ({ hosts: [...new Set([...s.hosts ?? [], h])] }))
  return ok
}
