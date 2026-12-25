import { generateKeyPairSync, sign } from 'node:crypto'
import { expect, it } from 'vitest'
import { signed } from '../src/core/signature'
const mine = generateKeyPairSync('ed25519'), other = generateKeyPairSync('ed25519'), key = mine.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
const make = (k = mine) => ({ version: '1.2.3', files: [{ sha512: 'abc' }], signature: sign(null, Buffer.from('AICut 1.2.3 abc'), k.privateKey).toString('base64') })
it('서명이 맞는 업데이트만 받는다', () => {
  expect(signed(make(), key)).toBe(true)
  expect(signed(make(other), key)).toBe(false)
  expect(signed({ ...make(), version: '1.2.4' }, key)).toBe(false)
  expect(signed({ ...make(), files: [{ sha512: 'abd' }] }, key)).toBe(false)
  expect(signed({ ...make(), files: [{ sha512: 'abc' }, { sha512: 'evil' }] }, key)).toBe(false)
  expect(signed({ ...make(), signature: undefined }, key)).toBe(false)
  expect(signed({ ...make(), signature: '엉터리' }, key)).toBe(false)
  expect(signed(make())).toBe(false)
})
