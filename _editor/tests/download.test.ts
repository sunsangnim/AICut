import { expect, it } from 'vitest'
import { askedToFind, askedToGet, askedToGetSome, linkIn, missing } from '../src/core/download'
it('받을 수 있는 주소만 찾는다', () => {
  for (const u of ['https://chzzk.naver.com/video/123', 'https://chzzk.naver.com/clips/aB_1', 'https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/abcdefghijk', 'https://youtube.com/shorts/abcdefghijk']) expect(linkIn(`이거 ${u} 요`)).toBe(u)
  expect(linkIn('https://evil.com/youtube.com/watch?v=abcdefghijk')).toBe(''); expect(linkIn('https://chzzk.naver.com/live/abc')).toBe('')
})
it('받아 달라는 짧은 글만 바로 받기로', () => {
  const u = 'https://chzzk.naver.com/video/123'
  expect(askedToGet(`${u} 다운받아줘`)).toBe(u); expect(askedToGet(u)).toBe(''); expect(askedToGet(`${u} 보고 제목 지어줘`)).toBe('')
  expect(askedToGet(`${u} 다운받고 나서 재밌는 장면을 찾아서 앞에 붙이고 자막도 전부 달아 줘. 효과음도 넣고`)).toBe(''); expect(askedToGet('다운받아줘')).toBe('')
})
it('주소 없이 받아 달라고만 한 글은 받기 창으로', () => {
  for (const t of ['다시보기 다운 받아줘', '다시보기 다운받아줘', '치지직 다시보기 좀 받아 줘', '유튜브 영상을 다운로드 해줘', '클립 다운', '영상 받아주세요!']) expect(askedToGetSome(t), t).toBe(true)
  for (const t of ['다운받아줘', '다시보기 보고 제목 지어줘', '영상 다운받고 자막 달아줘', '영상 받아쓰기 해줘', '클립 저장해줘', '효과음 받아줘']) expect(askedToGetSome(t), t).toBe(false)
})
it('채널 이름과 함께 다시보기를 받아 달라는 글에서 이름을 찾는다', () => {
  for (const [t, who] of [['풍월량 최근 다시보기 받아줘', '풍월량'], ['풍월량님 최근 다시보기 다운 받아줘', '풍월량'], ['최근 풍월량 다시보기 받아줘', '풍월량'], ['치지직에서 풍월량 가장 최근 방송 다시보기 좀 받아줘', '풍월량'], ['풍월량의 마지막 방송 받아줘', '풍월량'], ['룩삼 오피셜 채널 최신 다시보기를 다운로드해줘', '룩삼 오피셜'], ['풍월량 다시보기 받아줘', '풍월량']]) expect(askedToFind(t), t).toEqual({ who, latest: true })
  expect(askedToFind('풍월량 어제 다시보기 받아줘')).toEqual({ who: '풍월량', latest: false })
  for (const t of ['다시보기 받아줘', '치지직 최근 다시보기 받아줘', '유튜브 다시보기 받아줘', '풍월량 다시보기 보고 제목 지어줘', '풍월량 최근 다시보기 받고 자막 달아줘', '자막 넣고 풍월량 다시보기 받아줘', '효과음 받아줘', '풍월량 방송 받아줘']) expect(askedToFind(t), t).toBe(null)
  expect(askedToGetSome('치지직 최근 다시보기 받아줘')).toBe(true)
})
it('폴더에 없는 다시보기만 오래된 것부터 고른다', () => {
  const pick = (s: string) => missing([...s].map((c, n) => ({ n, have: c === 'o' }))).map(v => v.n)
  expect(pick('xooo')).toEqual([0]); expect(pick('xxoxoxx')).toEqual([3, 1, 0]); expect(pick('ooxx')).toEqual([]); expect(pick('xxx')).toEqual([0]); expect(pick('')).toEqual([])
})
