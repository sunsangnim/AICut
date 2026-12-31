// 주소로 받기
const URL = /https?:\/\/(?:(?:m\.)?chzzk\.naver\.com\/(?:video|clips?|embed\/clip)\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?|shorts\/|live\/)|youtu\.be\/)[^\s"'<>]+/i
export const linkIn = (t: string) => URL.exec(t)?.[0] ?? ''
/** 채팅에 주소와 함께 받아 달라고만 쓴 글이면 그 주소. 다른 일도 시키는 긴 글은 AI에게 맡긴다 */
export function askedToGet(t: string) { const u = linkIn(t), rest = t.replace(u, '').trim(); return u && rest.length <= 40 && /받|다운|저장/.test(rest) ? u : '' }
const GET = String.raw`(?:(?:좀|하나)\s*)*(?:다운(?:로드)?\s*(?:좀\s*)?(?:받|해|$)|내려\s*받|받아)(?:아|기|을래|고\s*싶어|\s|줘|주세요|줄래|요|[.!?~])*$`
const LATEST = '(?:(?:가장|제일)\\s*)?(?:최근|최신|마지막)(?:에\\s*한|의)?', DAY = '오늘|어제|그제|그저께|지난번?'
const SOME = new RegExp(String.raw`^(?:(?:치지직|유튜브|다시\s*보기|클립|쇼츠|영상|최근|최신)(?:에서|을|를|의|도)?\s*)+${GET}`)
/** 주소 없이 "다시보기 다운 받아줘"처럼 받아 달라고만 쓴 글인지. 다른 말이 섞이면 AI에게 맡긴다 */
export const askedToGetSome = (t: string) => SOME.test(t.trim())
const FIND = new RegExp(String.raw`^(?:치지직(?:에서|의)?\s+)?(?:${LATEST}\s+)?(.{1,30}?)\s*(?:(?<=\s)(?:(${LATEST})|(${DAY}))\s*)?(?:(?<=\s)(?:생?방송|라이브)\s*)?(?:다시\s*보기|(?<=${LATEST}\s*생?방송\s*))(?:을|를)?\s*${GET}`)
/** "OO 최근 다시보기 받아줘"의 채널 이름. 날짜를 말했으면(latest: false) 목록에서 직접 고르게 한다 */
export function askedToFind(t: string): { who: string; latest: boolean } | null {
  const m = FIND.exec(t.trim()); if (!m || /https?:/i.test(t)) return null
  const who = m[1].trim().replace(/\s*채널(?:에서|의)?$/, '').replace(/(?<=\S)\s*님(?:의|이|꺼|거)?$/, '').replace(/(?<=\S\S)의$/, '').trim(), words = who.split(/\s+/)
  if (!who || words.length > 3 || /[,"']/.test(who) || words.some(w => /^(?:이|그|저|내|이거|그거|유튜브|치지직|클립|영상|방송|다시보기|가장|제일|최근|최신|마지막|오늘|어제|그제|그저께|지난번?)$/.test(w)) || words.slice(0, -1).some(w => /(?:고|서|면|줘)$/.test(w))) return null
  return { who, latest: !m[3] }
}
/** 최신순 목록에서 받을 것(오래된 것부터). 받아 둔 것들 사이나 그 뒤에 빠진 것만 고르고, 처음 받는 채널이면 가장 최근 하나만 */
export function missing<T extends { have: boolean }>(list: T[]): T[] {
  const last = list.map(v => v.have).lastIndexOf(true)
  return last < 0 ? list.slice(0, 1) : list.slice(0, last).filter(v => !v.have).reverse()
}
