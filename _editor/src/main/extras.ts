// 사용자가 더하는 것들: 글꼴, 효과, 소스 파일
import { existsSync } from 'node:fs'
import { copyFile, cp, readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { shell } from 'electron'
import { type Effect, readEffect } from '../core/effects'
import { fontFiles, FONTS, ownFonts, SOURCES } from './paths'
import { fresh, readJson, same, writeJson } from './project'
import { ask } from './worker'

export interface Font { file: string; id: string; name: string; label: string; names: string[]; own: boolean }
export interface Added { fonts: string[]; effects: string[]; files: string[]; folders: string[]; videos: string[]; skipped: string[] }
const FONT = /\.(ttf|otf)$/i, FX = /\.effect\.json$/i, MEDIA = /\.(mp4|mov|webm|mkv|m4v|mp3|wav|m4a|ogg|png|jpe?g|gif|webp)$/i
const BASE = new Set(['BagelFatOne-Regular', 'BlackHanSans-Regular', 'Cafe24Ssurround', 'DoHyeon-Regular', 'Gaegu-Bold', 'GamjaFlower-Regular', 'Jalnan2TTF', 'Jua-Regular', 'Pretendard-Black', 'Pretendard-Bold', 'Pretendard-ExtraBold', 'Pretendard-SemiBold'])
const stem = (f: string) => basename(f, extname(f))
export const effectDir = () => join(SOURCES, '효과')

export async function fontList(): Promise<Font[]> {
  const l: any[] = await ask('fonts', { dir: FONTS })
  return l.map(f => ({ ...f, id: stem(f.file), own: !BASE.has(stem(f.file)) }))
}
async function addFont(src: string, have: Font[]) {
  const f = await ask('font', { src }).catch(() => null)
  if (!f) throw new Error('글꼴 파일이 아니거나 깨져 있어요')
  const old = have.find(h => h.name === f.name)
  if (old) return old.label
  const dir = await ownFonts(), name = basename(src)
  let to = join(dir, name); for (let k = 2; existsSync(to); k++) to = join(dir, `${stem(name)}_${k}${extname(name)}`)
  await copyFile(src, to); have.push({ ...f, file: to, id: stem(to), own: true })
  return f.label as string
}
export async function dropFont(id: string) {
  const f = fontFiles().find(f => stem(f) === id)
  if (!f || BASE.has(id)) throw new Error('지울 수 없는 글꼴이에요')
  await ask('fonts', { dir: FONTS }) // 작업기가 열어 둔 글꼴을 놓게
  await shell.trashItem(f)
}

export async function effects(): Promise<(Effect & { file: string })[]> {
  const dir = effectDir(), all = await Promise.all((await readdir(dir).catch(() => [] as string[])).filter(f => FX.test(f)).map(async f => { try { return { ...readEffect(await readJson(join(dir, f))), file: join(dir, f) } } catch { return null } }))
  return all.filter(x => x !== null).sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
}
export async function saveEffect(v: Effect) {
  const e = readEffect(v)
  if ((await effects()).some(x => x.name === e.name)) throw new Error(`"${e.name}" 효과가 이미 있어요. 다른 이름을 적어 주세요`)
  await writeJson(await fresh(SOURCES, '효과', `${e.name}.effect.json`), e)
  return e.name
}
export async function dropEffect(file: string) {
  if (dirname(file) !== effectDir() || !FX.test(file)) throw new Error('지울 수 없는 효과예요')
  await shell.trashItem(file)
}
export const effectOut = async (src: string) => fresh(SOURCES, '효과', `${stem(src)}.mov`)

/** 고르거나 끌어다 놓은 것을 종류에 맞게 넣는다. 소스 파일은 dir 로 복사한다. */
export async function addFiles(list: string[], dir: string): Promise<Added> {
  const r: Added = { fonts: [], effects: [], files: [], folders: [], videos: [], skipped: [] }, have = list.some(f => FONT.test(f)) ? await fontList() : []
  for (const f of list) {
    try {
      if ((await stat(f)).isDirectory()) r.folders.push(f)
      else if (FONT.test(f)) r.fonts.push(await addFont(f, have))
      else if (FX.test(f)) {
        const e = readEffect(await readJson(f).catch(() => null)), names = (await effects()).map(x => x.name)
        let name = e.name; for (let k = 2; names.includes(name); k++) name = `${e.name} ${k}`
        r.effects.push(await saveEffect({ ...e, name }))
      } else if (MEDIA.test(f)) {
        if (!dir || !existsSync(dir)) throw new Error('넣을 소스 폴더가 없어요')
        if (dirname(f) === dir) { r.files.push(f); continue }
        const ext = extname(f)
        for (let k = 1; ; k++) {
          const to = join(dir, k > 1 ? `${basename(f, ext)}_${k}${ext}` : basename(f))
          if (existsSync(to)) { if (await same(f, to)) { r.files.push(to); break } continue }
          await cp(f, to, { errorOnExist: true, force: false }); r.files.push(to); break
        }
      } else throw new Error('넣을 수 없는 파일이에요')
    } catch (e: any) { r.skipped.push(`${basename(f)}: ${e.code === 'ENOSPC' ? '저장할 곳의 용량이 모자라요' : e.message}`) }
  }
  return r
}
