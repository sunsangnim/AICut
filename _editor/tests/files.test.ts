import { existsSync, globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ensureIds, stripIds } from '../src/core/merge'
import { layout, removeItem, splitAt, totalOf } from '../src/core/timeline'
const dir = process.env.AICUT_WORKS ?? '' // 실제 편집본 폴더를 주면 그 파일들로 확인한다
it.runIf(existsSync(dir))('기존 편집본을 열었다 저장해도 내용이 같다 (읽기만 한다)', () => {
  const files = globSync('**/*.compose.json', { cwd: dir }); expect(files.length).toBeGreaterThan(100)
  for (const f of files) {
    const v = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8').replace(/^\uFEFF/, '')), c = ensureIds(v)
    expect(stripIds(JSON.parse(JSON.stringify(c))), f).toEqual(stripIds(v))
    const t = totalOf(layout(c)); expect(totalOf(layout(splitAt(c, t / 2))), f).toBeCloseTo(t, 1); removeItem(c, 0)
  }
}, 60000)
