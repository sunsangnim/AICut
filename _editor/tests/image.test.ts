import { expect, it } from 'vitest'
import { cropEdge, imageHeight, imageIds, isDoc, mergeDoc, runs, toLocal, type Doc } from '../src/core/image'
const doc = (): Doc => ({ size: [1280, 720], bg: '#000', layers: [
  { _id: 'a', type: 'image', img: 'a.png', x: 640, y: 360, w: 1000 }, { _id: 'b', type: 'text', text: '미끄덩', size: 100, x: 300, y: 500 }] })
it('변을 끌어 자르면 반대쪽 변은 움직이지 않는다', () => {
  for (const rot of [0, 30]) for (const flip of [false, true]) for (const side of [0, 1, 2, 3] as const) {
    const l: any = { ...doc().layers[0], rot, flip }, edge = (q: any) => { // 반대쪽 변의 가운데
      const h = imageHeight(q, 2000, 1000), o = [[q.w / 2, 0], [0, h / 2], [-q.w / 2, 0], [0, -h / 2]][side], [x, y] = toLocal(o[0], o[1], -rot); return [q.x + x, q.y + y] }
    const n: any = { ...l, ...cropEdge(l, side, 120, 2000, 1000) }, [a, b] = [edge(l), edge(n)]
    expect(b[0]).toBeCloseTo(a[0], 6); expect(b[1]).toBeCloseTo(a[1], 6)
    expect(side % 2 ? imageHeight(l, 2000, 1000) - imageHeight(n, 2000, 1000) : l.w - n.w).toBeCloseTo(120, 6)
    const back: any = { ...n, ...cropEdge(n, side, -500, 2000, 1000) }; expect(back.w).toBeCloseTo(1000, 6); expect(back.x).toBeCloseTo(l.x, 6)
  }
})
it('AI 가 고친 것과 직접 고친 것을 레이어별로 합친다', () => {
  const b = doc(), m = doc(), t = doc(); m.layers[0].x = 100; t.layers[1].size = 150; t.layers.push({ type: 'text', text: '새', size: 50, x: 1, y: 1 } as any)
  const r = mergeDoc(b, m, imageIds(t)); expect(r.conflicts).toEqual([]); expect(r.doc.layers.map(l => [l.x, l.size])).toEqual([[100, undefined], [300, 150], [1, 50]]); expect(r.doc).not.toHaveProperty('items')
})
it('깨진 이미지 파일은 받지 않는다', () => {
  expect(isDoc(doc())).toBe(true)
  for (const f of [(d: any) => { delete d.layers }, (d: any) => { d.layers[0].w = 0 }, (d: any) => { d.layers[1].x = '3' }, (d: any) => { d.layers[0].type = 'video' }]) { const d = doc(); f(d); expect(isDoc(d)).toBe(false) }
})
it('별표로 감싼 글만 강조한다', () => { expect(runs('나는 *빨강*\n*두 줄\n강조* 끝')).toEqual([[['나는 ', false], ['빨강', true]], [['두 줄', true]], [['강조', true], [' 끝', false]]]) })
