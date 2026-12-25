// 골라서 받는 추가 기능 (용량이 커서 설치 파일에 넣지 않는다)
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Pack } from '../core/settings'
import { OWN, ROOT } from './paths'

let gpu: Promise<boolean> | null = null
/** CUDA 12.8 을 쓸 수 있는 엔비디아 드라이버인지 */
const hasGpu = () => gpu ??= new Promise(ok => execFile('nvidia-smi', ['--query-gpu=driver_version', '--format=csv,noheader'], { windowsHide: true, timeout: 8000 }, (e, out) => ok(!e && parseFloat(out) >= 528)))
const voice = () => join(ROOT, '_packs', 'voice'), cut = () => join(ROOT, '_models', 'cutout')
const NEED = { voice: (g: boolean) => g ? { get: 7.1e9, disk: 11e9 } : { get: 2e9, disk: 3e9 }, cutout: () => ({ get: 0.355e9, disk: 0.4e9 }) }
export async function packs() {
  const g = await hasGpu()
  return {
    gpu: g, root: ROOT,
    voice: { ready: OWN || existsSync(join(voice(), 'ready.json')), own: OWN, ...NEED.voice(g) },
    cutout: { ready: ['isnet-anime', 'isnet-general-use'].every(n => existsSync(join(homedir(), '.rembg', 'models', n, n + '.onnx')) || existsSync(join(cut(), n + '.onnx'))), own: !existsSync(cut()), ...NEED.cutout() },
  }
}
/** 받기 전에 자리와 용량을 확인하고, 작업기에 넘길 값을 준다 */
export async function packArgs(p: Pack) {
  const g = await hasGpu(), need = NEED[p](g).disk
  await mkdir(ROOT, { recursive: true })
  const s = await statfs(ROOT), free = s.bavail * s.bsize
  if (free < need) throw new Error(`${ROOT.slice(0, 2)} 드라이브의 남은 용량이 모자라요. ${Math.ceil(need / 1e9)}GB가 필요한데 ${(free / 1e9).toFixed(1)}GB 남았어요. 설정의 경로에서 큰 파일 폴더를 다른 드라이브로 바꿀 수 있어요`)
  return { gpu: g }
}
/** AICut 이 받은 것만 지운다 */
export async function dropPack(p: Pack) {
  if (p === 'cutout') return rm(cut(), { recursive: true, force: true })
  if (OWN) throw new Error('직접 만든 도구라서 지우지 않아요')
  const m = join(ROOT, '_models')
  for (const d of [voice(), voice() + '.part', join(m, 'torch'), join(m, 'hf'), join(m, 'models--Systran--faster-whisper-large-v3'), join(m, 'models--mobiuslabsgmbh--faster-whisper-large-v3-turbo'), join(m, '.locks'), join(m, 'blobs')]) await rm(d, { recursive: true, force: true })
}
