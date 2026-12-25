// 새 버전 확인, 받기, 설치. 설치판에서만 동작한다 (개발 실행은 소스가 곧 최신).
import { app } from 'electron'
import { autoUpdater as U } from 'electron-updater'
import type { Update } from '../core/settings'
import { signed } from '../core/signature'
import { aiBusy } from './ai'
import { getSettings } from './project'
import { busy, log } from './worker'

let now: Update = { step: 'idle' }, tell: (u: Update) => void = () => {}, going: Promise<void> | null = null, leaving = false
const put = (u: Update) => { now = u; tell(u) }
export const updateState = () => app.isPackaged ? now : { step: 'off' } as Update

export function check(): Promise<void> {
  if (!app.isPackaged || now.step === 'ready') return Promise.resolve()
  return going ??= (async () => {
    put({ step: 'check' })
    try {
      const r = await U.checkForUpdates()
      if (!r?.isUpdateAvailable) return put({ step: 'none' })
      const version = r.updateInfo.version
      if (!signed(r.updateInfo)) { log(`[업데이트] ${version}: 서명이 맞지 않음\n`); return put({ step: 'bad', version, fake: true }) }
      put({ step: 'down', version, progress: 0 })
      U.autoInstallOnAppQuit = true // 받기가 끝날 때 켜져 있어야 닫을 때 설치할 준비를 한다
      await U.downloadUpdate()
      put({ step: 'ready', version })
      onClose((await getSettings()).general.autoUpdate)
    } catch (e: any) { log(`[업데이트] ${e?.stack ?? e}\n`); put({ step: 'bad', version: now.version }) }
  })().finally(() => { going = null })
}
/** 앱을 닫을 때 설치할지. 자동 업데이트를 껐으면 버튼을 눌렀을 때만 설치한다 */
export const onClose = (on: boolean) => { if (now.step === 'ready') U.autoInstallOnAppQuit = on && !leaving }
/** 앱을 다시 켜거나 윈도우가 꺼지는 중이면 설치하지 않는다 */
export const leave = () => { leaving = true; U.autoInstallOnAppQuit = false }
export function install() {
  if (now.step !== 'ready') throw new Error('아직 업데이트가 준비되지 않았어요')
  if (busy() || aiBusy()) throw new Error('진행 중인 일이 끝난 뒤에 업데이트해 주세요')
  U.quitAndInstall(true, true)
}
export function watch(f: (u: Update) => void) {
  tell = f
  if (!app.isPackaged) return
  U.autoDownload = false; U.disableWebInstaller = true
  U.logger = { info: () => {}, warn: m => log(`[업데이트] ${m}\n`), error: m => log(`[업데이트] ${m}\n`) }
  U.on('error', () => {}) // 오류는 check 에서 다룬다
  U.on('download-progress', p => { if (now.step === 'down') put({ ...now, progress: p.percent / 100 }) })
  const look = async () => { if ((await getSettings()).general.autoUpdate) await check() }
  setTimeout(look, 5000); setInterval(look, 6 * 3600_000)
}
