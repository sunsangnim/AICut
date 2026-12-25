import { describe, expect, it } from 'vitest'
import { layout, outTime, removeItem, splitAt, srcTime, totalOf, trimItem } from '../src/core/timeline'
import { ensureIds, merge3, stripIds } from '../src/core/merge'

const cfg = () => ensureIds({
  items: [
    { src: 'a', in: 0, out: 14, lead: 1, overlays: [{ img: 'x', t: [5, 7], x: 1, y: 2, w: 3 }] },
    { src: 'a', in: 30, out: 40, tail: 2, fade_out: 1 },
    { src: 'b', in: 5, out: 10, xfade: 0.5 }],
  captions: [{ item: 0, s: 2, e: 3, text: '하나' }, { item: 0, s: 8, e: 9, text: '둘' }, { item: 1, s: 31, e: 32, text: '셋' }],
  sfx: [{ src: 'p.mp3', at: 16 }, { src: 'q.mp3', at: 3 }],
})
describe('시각', () => {
  it('lead·tail·xfade 배치', () => {
    const p = layout(cfg())
    expect(p.map(x => x.off)).toEqual([0, 15, 26.5]); expect(totalOf(p)).toBe(31.5)
    expect(outTime(p, 0, -1)).toBe(0); expect(outTime(p, 1, 31)).toBe(16)
    expect(srcTime(p, 16)).toEqual({ item: 1, t: 31 })
  })
  it('나눠도 완성본 시각이 같다', () => {
    const a = cfg(), b = splitAt(a, 6), pa = layout(a), pb = layout(b)
    expect(b.items.length).toBe(4); expect(b.captions.map((c: any) => c.item)).toEqual([0, 1, 2])
    b.captions.forEach((c: any, i: number) => expect(outTime(pb, c.item, c.s)).toBeCloseTo(outTime(pa, a.captions[i].item, a.captions[i].s)))
    expect(totalOf(pb)).toBeCloseTo(totalOf(pa)); expect(b.items[0].lead).toBe(1); expect(b.items[1].lead).toBeUndefined()
  })
  it('앞 컷을 줄이면 효과음이 같은 장면을 따라간다', () => {
    const { cfg: c, lost } = trimItem(cfg(), 0, 0, 12)
    expect(c.sfx[0].at).toBe(14); expect(c.sfx[1].at).toBe(3); expect(lost).toEqual([])
  })
  it('지운 컷에 있던 것을 알려 준다', () => {
    const { cfg: c, lost } = removeItem(cfg(), 0)
    expect(lost).toEqual(['하나', '둘', 'q.mp3']); expect(c.sfx.length).toBe(2); expect(c.sfx[1]._lost).toBe(true)
    expect(c.captions[0].item).toBe(0); expect(c.sfx[0].at).toBe(1)
  })
})
describe('합치기', () => {
  it('서로 다른 곳을 고치면 둘 다 들어간다', () => {
    const b = cfg(), m = structuredClone(b), t = structuredClone(b)
    m.captions[0].text = '내가'; t.items[0].overlays[0].w = 9; t.sfx.push({ src: 'new', at: 1, _id: 'n' })
    const r = merge3(b, m, t)
    expect(r.conflicts).toEqual([]); expect(r.cfg.captions[0].text).toBe('내가'); expect(r.cfg.items[0].overlays[0].w).toBe(9); expect(r.cfg.sfx.length).toBe(3)
  })
  it('같은 값을 고치면 내 값', () => {
    const b = cfg(), m = structuredClone(b), t = structuredClone(b)
    m.captions[0].text = '내가'; t.captions[0].text = 'AI'
    const r = merge3(b, m, t); expect(r.cfg.captions[0].text).toBe('내가'); expect(r.conflicts.length).toBe(1)
  })
  it('내가 지운 항목을 AI 가 고쳤으면 지운 채로', () => {
    const b = cfg(), m = structuredClone(b), t = structuredClone(b)
    m.captions.splice(0, 1); t.captions[0].text = 'AI'
    const r = merge3(b, m, t); expect(r.cfg.captions.length).toBe(2); expect(r.conflicts.length).toBe(1)
  })
  it('AI 가 컷을 나눠도 내 자막이 맞는 컷에 붙는다', () => {
    const b = cfg(), m = structuredClone(b), t = ensureIds(removeItem(b, 0).cfg)
    m.captions[2].text = '셋!'
    const r = merge3(b, m, t); expect(r.cfg.items.length).toBe(2)
    expect(r.cfg.captions.find((c: any) => c.text === '셋!').item).toBe(0)
  })
  it('_id 를 빼면 원본 그대로', () => { const o = { items: [{ in: 0, views: { base: [1] } }], _메모: 'x' }; expect(stripIds(ensureIds(o))).toEqual(o) })
})
