import { expect, it } from 'vitest'
import { camH, fitView, keepCorner, newCam, setView, viewAt, widest } from '../src/core/camera'
const c = { W: 1080, band: 342, vh: 1236 }
it('구도는 원본 밖으로 나가지 않고, 높이를 다 쓰면 가로 위치만 적는다', () => {
  expect(widest(c, 1920, 1080)).toBeCloseTo(943.7, 1)
  expect(fitView([0, 0, 5000], c, 1920, 1080)).toEqual([471.8, 540, 943.7])
  expect(viewAt({ focus_x: 0.5 }, 0, c, 1920, 1080)).toEqual([960, 540, 943.7])
  expect(setView({}, [1200, 540, 943.7], 0, c, 1920, 1080)).toMatchObject({ focus_x: 0.625, views: undefined, track: false })
  expect(setView({}, [1200, 400, 500], 0, c, 1920, 1080).views).toEqual({ base: [1200, 400, 500] })
  expect(setView({}, [180, 300, 360], 0, c, 360, 640).views).toEqual({ base: [180, 300, 360] }) // 세로 영상은 눌리지 않게
})
it('움직이는 컷은 그 시각의 구도만 바꾼다', () => {
  const it0 = { views: { base: [900, 500, 800], moves: [[5, 5, [300, 300, 400]], [9, 10, [900, 500, 800]]] } }
  expect(viewAt(it0, 6, c, 1920, 1080)).toEqual([300, 300, 400])
  const v = setView(it0, [310, 310, 410], 6, c, 1920, 1080).views
  expect(v.base).toEqual([900, 500, 800]); expect(v.moves[0]).toEqual([5, 5, [310, 310, 410]]); expect(v.moves[1]).toEqual(it0.views.moves[1])
  const f = setView({ focus_x: 0.4, focus_moves: [[3, 4, 0.6]] }, [900, 540, 700], 1, c, 1920, 1080).views
  expect(f.base).toEqual([900, 540, 700]); expect(f.moves).toEqual([[3, 4, [1152, 540, 943.7]]])
})
it('작은 화면은 영상 칸 오른쪽 아래에 붙고, 크기를 바꿔도 모서리를 지킨다', () => {
  const m = newCam(c, 1920, 1080)
  expect(m).toMatchObject({ crop: [1344, 452, 494, 626], w: 484, x: 596, feather: 70 }); expect(m.y + camH(m)).toBe(1578)
  const b = keepCorner(m, { ...m, w: 600, crop: [1344, 360, 494, 720] }, c)
  expect([b.x + b.w, b.y + camH(b)]).toEqual([1080, 1578])
  const big = keepCorner(m, { ...m, w: 5000 }, c); expect(big.x).toBeGreaterThanOrEqual(0); expect(big.y).toBeGreaterThanOrEqual(342)
})
