import { describe, expect, it } from 'vitest'
import { closeGap, endTime, joined, layout, outTime, overlaysOn, removeItem, spans, splitAt, srcTime, totalOf, trimItem } from '../src/core/timeline'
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
    const { cfg: g, lost } = trimItem(cfg(), 0, 0, 12), c = closeGap(g, 1); expect(g.sfx[0].at).toBe(16) // 빈 곳이 남아 있으면 제자리, 붙이면 같이 당겨진다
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
it('컷을 줄이면 빈 곳이 남아 다른 컷이 움직이지 않는다', () => {
  const c0: any = { items: [{ in: 0, out: 10 }, { in: 10, out: 20 }, { in: 20, out: 25 }], sfx: [{ at: 12, src: 'a' }] }, off = (c: any) => layout(c).map(i => i.off)
  const l = trimItem(c0, 1, 13, 20).cfg; expect(off(l)).toEqual([0, 13, 20]); expect(l.items[1].gap).toBe(3)
  const r = trimItem(l, 1, 13, 18).cfg; expect(off(r)).toEqual([0, 13, 20]); expect(r.items[2].gap).toBe(2)
  const back = trimItem(r, 1, 10, 20).cfg; expect(back.items.map((i: any) => i.gap)).toEqual([undefined, undefined, undefined]); expect(off(back)).toEqual([0, 10, 20])
  expect(off(trimItem(c0, 0, 4, 10).cfg)).toEqual([0, 6, 16]); expect(off(trimItem(c0, 1, 8, 20).cfg)).toEqual([0, 10, 22])
  const s = closeGap(trimItem(c0, 0, 4, 10).cfg, 0); expect(off(s)).toEqual([0, 6, 16]); expect(s.sfx[0].at).toBe(8)
  const x = { ...c0, items: c0.items.map((i: any, n: number) => n === 1 ? { ...i, xfade: 0.5 } : i) }; expect(trimItem(x, 0, 0, 8).cfg.items[1].gap).toBeUndefined()
})
describe('컷을 넘는 짤 (span)', () => {
  const two = () => ({ items: [
    { src: 'a', in: 0, out: 10, overlays: [{ _id: 'o', video: 'g.mp4', video_t0: 8, t: [8, 13], span: true, fade: [0.5, 0.2] }] },
    { src: 'a', in: 50, out: 52 }, { src: 'b', in: 5, out: 10, gap: 0.5 }] }) as any
  it('끝이 다음 컷 안이면 이어진다', () => {
    const p = layout(two()); expect([spans(p, 0, 10), spans(p, 0, 10.5), spans(p, 2, 99)]).toEqual([undefined, true, undefined])
  })
  it('뒤 컷에서는 완성본 시각이 같은 사본으로 보인다', () => {
    const c = two(), p = layout(c), [o] = overlaysOn(c, p, 1), [q] = overlaysOn(c, p, 2)
    expect(o).toMatchObject({ _id: 'o', t: [48, 53], video_t0: 48, fade: [0, 0.2] })
    expect(outTime(p, 2, q.t[1])).toBeCloseTo(13) // 빈 곳이 있어도 끝나는 시각은 그대로
    delete c.items[0].overlays[0].span; expect(overlaysOn(c, p, 1)).toEqual([])
  })
  it('나눠도 두 번 겹쳐 그리지 않는다', () => {
    const c = splitAt(two(), 9), p = layout(c); expect(p.map((_, n) => overlaysOn(c, p, n).length)).toEqual([1, 1, 1, 1])
  })
})
describe('나눈 자리와 첫 컷', () => {
  const one = () => ({ items: [{ _id: 'i', src: 'a', in: 0, out: 20, overlays: [{ _id: 'c', card: {}, t: [8, 12] }, { _id: 'm', card_of: 'c', video: 'g.mp4', video_t0: 8, t: [8, 12] }] }] }) as any
  it('첫 컷의 앞을 잘라도 검은 화면이 생기지 않는다', () => {
    const c = trimItem(one(), 0, 18, 20).cfg; expect(c.items[0].gap).toBeUndefined(); expect(layout(c)[0].off).toBe(0)
  })
  it('나누기만 한 자리는 이어지고, 한 프레임 어긋난 것도 붙는다', () => {
    const c = splitAt(one(), 10.0071); expect(joined(c, layout(c), 1)).toBe(true); expect(totalOf(layout(c))).toBeCloseTo(20)
    c.items[1].in = 10.012; const p = layout(c); expect(p[1].a).toBe(p[0].b); expect(totalOf(p)).toBeCloseTo(20)
    c.items[1].in = 10.1; expect(joined(c, layout(c), 1)).toBe(false)
  })
  it('나눈 카드의 짤은 자기 쪽 카드를 따라간다', () => {
    const [k, m] = splitAt(one(), 10).items[1].overlays; expect(k._id).not.toBe('c'); expect(m.card_of).toBe(k._id); expect(m._id).not.toBe('m')
  })
})
describe('나눈 자리에 걸친 것', () => {
  it('자막은 잘리지 않고 이어지고, 짤은 한 프레임도 비지 않는다', () => {
    const c = splitAt({ items: [{ _id: 'i', src: 'a', in: 0, out: 20, overlays: [{ _id: 'o', img: 'x', t: [8, 12] }] }], captions: [{ _id: 'q', item: 0, s: 9, e: 11, text: '가' }] } as any, 10.0071), p = layout(c)
    expect(c.captions[0]).toMatchObject({ item: 0, span: true }); expect(endTime(p, c.captions[0])).toBeCloseTo(11)
    c.items[1].overlays[0].t[0] = 10.0071; expect(overlaysOn(c, p, 1)[0].t[0]).toBeLessThanOrEqual(p[1].a)
  })
})
