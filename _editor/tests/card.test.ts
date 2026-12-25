import { expect, it } from 'vitest'
import { dropKin, hides, inSlot, moveKin, parts, rewrite, stale, tidy } from '../src/core/card'
const c: any = { items: [{ overlays: [{ _id: 'a', card: { name: '가' }, img: 'x.png', t: [1, 5] }, { _id: 'b', card_of: 'a', video: 'g.mp4', video_t0: 1, t: [1, 5] }] }, {}] }
it('짤은 칸 안에 비율대로 들어간다', () => {
  expect(inSlot([130, 470, 950, 1030], 1600, 900)).toEqual({ x: 130, y: 519, w: 820 }); expect(inSlot([130, 470, 950, 1030], 500, 500)).toEqual({ x: 260, y: 470, w: 560 })
})
it('익명이 아니면 이름을 가린다', () => { expect([hides('익명의 후원자'), hides('철수'), hides('')]).toEqual([false, true, false]); expect(hides('익명희')).toBe(true) })
it('옛 모자이크 선택이 새 이름을 드러내지 않는다', () => {
  expect(tidy({ name: '익명의 후원자', mosaic: false })).toEqual({ name: '익명의 후원자' })
  expect(tidy({ name: '철수', mosaic: false }, { name: '익명의 후원자', mosaic: false })).toEqual({ name: '철수' })
  expect(tidy({ name: '철수', mosaic: false }, { name: '철수' })).toEqual({ name: '철수', mosaic: false })
})
it('새로 넣거나 고친 카드만 다시 그린다', () => {
  expect(stale(c, c)).toEqual([]); const n = structuredClone(c); n.items[0].overlays[0].card.name = '나'; n.items[1].overlays = [{ card: { name: '다' }, t: [0, 1] }]
  expect(stale(c, n).map(([k, o]) => [k, o.card.name])).toEqual([[0, '나'], [1, '다']])
})
it('카드를 옮기거나 줄이거나 지우면 짤도 같이', () => {
  expect(moveKin(c, 'a', 2, 2, true).items[0].overlays[1]).toMatchObject({ t: [3, 7], video_t0: 3 }); expect(moveKin(c, 'a', 0, -1, false).items[0].overlays[1]).toMatchObject({ t: [1, 4], video_t0: 1 })
  expect(dropKin(c, 'a').items[0].overlays.length).toBe(1)
})
it('미리보기에서 글을 고치면 이름이 바뀔 때만 모자이크를 새로 정한다', () => {
  const to = { name: '철수', amount: ' 2,000 ', text: '안녕' }
  expect(rewrite({ name: '철수', mosaic: false }, to)).toEqual({ name: '철수', amount: '2,000', text: '안녕', mosaic: false })
  expect(rewrite({ name: '영희', mosaic: false }, to)).toEqual({ name: '철수', amount: '2,000', text: '안녕' })
  expect(rewrite({ name: '영희' }, { ...to, name: ' ' }).name).toBe('익명의 후원자')
})
it('카드 칸 높이는 폭을 따라간다', () => { expect(parts(430, false)).toEqual({ k: 0.5, line: 53, text: 140 }) })
