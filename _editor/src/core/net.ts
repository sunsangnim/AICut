// 네트워크 경로(\\컴퓨터\폴더) 찾기. 윈도우는 이런 경로를 열 때 그 컴퓨터에 로그인 정보를 보내므로, 모르는 곳은 열기 전에 막는다.
const TEXT = new Set(['text', 'align_text', 'title', 'note', 'glossary', 'card']) // 파일 경로가 아니라 글이 들어가는 칸
/** 경로가 가리키는 다른 컴퓨터 이름. 내 컴퓨터 경로면 '' ('?'와 '.'은 \\?\ 같은 장치 경로). 두 빗금으로 시작하는데 이름을 못 읽으면 '?' 로 보고 막는다 */
export const hostOf = (s: string) => /^\s*[\\/]\?\?[\\/]/.test(s) ? '?' : /^\s*[\\/]\s*[\\/]/.test(s) ? /^\s*[\\/]{2}([^\\/\s]+)/.exec(s)?.[1].toLowerCase() ?? '?' : ''
/** 값 안의 모든 글자에서 */
export function hostsIn(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') { const h = hostOf(v); if (h) out.add(h) }
  else if (Array.isArray(v)) for (const x of v) hostsIn(x, out)
  else if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const [k, x] of Object.entries(v)) if (!TEXT.has(k)) hostsIn(x, out)
  return out
}
/** 사람이 쓴 말 속의 네트워크 경로 (웹 주소는 아니다) */
export const hostsSaid = (t: string) => new Set([...t.matchAll(/(?<![:\w\\/])[\\/]{2}([^\\/\s"']+)[\\/]/g)].map(m => m[1].toLowerCase()))
