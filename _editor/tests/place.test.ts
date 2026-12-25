import { expect, it } from 'vitest'
import { seen } from '../src/core/place'
const main = { x: 0, y: 0, width: 1920, height: 1040 }, up = { x: 0, y: -1080, width: 1920, height: 1040 }, at = (x: number, y: number) => ({ x, y, width: 1600, height: 960 })
it('보이는 자리에만 다시 띄운다', () => {
  expect([seen(at(100, 50), [main]), seen(at(160, -1044), [main, up]), seen(at(-8, -8), [main])]).toEqual([true, true, true])
  expect([seen(at(160, -1044), [main]), seen(at(1900, 50), [main]), seen(at(100, 1035), [main]), seen(null as any, [main]), seen({ ...at(0, 0), x: NaN }, [main])]).toEqual([false, false, false, false, false])
})
