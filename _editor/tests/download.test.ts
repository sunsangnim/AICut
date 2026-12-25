import { expect, it } from 'vitest'
import { askedToGet, linkIn } from '../src/core/download'
it('받을 수 있는 주소만 찾는다', () => {
  for (const u of ['https://chzzk.naver.com/video/123', 'https://chzzk.naver.com/clips/aB_1', 'https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/abcdefghijk', 'https://youtube.com/shorts/abcdefghijk']) expect(linkIn(`이거 ${u} 요`)).toBe(u)
  expect(linkIn('https://evil.com/youtube.com/watch?v=abcdefghijk')).toBe(''); expect(linkIn('https://chzzk.naver.com/live/abc')).toBe('')
})
it('받아 달라는 짧은 글만 바로 받기로', () => {
  const u = 'https://chzzk.naver.com/video/123'
  expect(askedToGet(`${u} 다운받아줘`)).toBe(u); expect(askedToGet(u)).toBe(''); expect(askedToGet(`${u} 보고 제목 지어줘`)).toBe('')
  expect(askedToGet(`${u} 다운받고 나서 재밌는 장면을 찾아서 앞에 붙이고 자막도 전부 달아 줘. 효과음도 넣고`)).toBe(''); expect(askedToGet('다운받아줘')).toBe('')
})
