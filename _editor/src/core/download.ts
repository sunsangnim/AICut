// 주소로 받기
const URL = /https?:\/\/(?:(?:m\.)?chzzk\.naver\.com\/(?:video|clips?|embed\/clip)\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?|shorts\/|live\/)|youtu\.be\/)[^\s"'<>]+/i
export const linkIn = (t: string) => URL.exec(t)?.[0] ?? ''
/** 채팅에 주소와 함께 받아 달라고만 쓴 글이면 그 주소. 다른 일도 시키는 긴 글은 AI에게 맡긴다 */
export function askedToGet(t: string) { const u = linkIn(t), rest = t.replace(u, '').trim(); return u && rest.length <= 40 && /받|다운|저장/.test(rest) ? u : '' }
