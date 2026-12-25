// 새 작업의 날짜와 제목을 소스에서 정한다
const DATED = /^(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})(?!\d)[\s_-]*(.*)$/
/** 파일 이름이나 가까운 상위 폴더가 "20261206 저챗 + 엘든링 2부" 꼴이면 그 날짜와 제목. 없으면 파일 이름만 */
export function workName(src: string): { day?: string; title: string } {
  const parts = src.split(/[\\/]/).filter(Boolean), stem = (parts.pop() ?? '').replace(/\.[^.]+$/, '')
  const cut = (s: string) => s.replace(/\s+(쇼츠|롱폼)$/, '').slice(0, 40).trim()
  for (const s of [stem, ...parts.reverse()]) {
    const m = DATED.exec(s); if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) continue
    return { day: m[1] + m[2] + m[3], title: cut(m[4]) || cut(stem) }
  }
  return { title: cut(stem) }
}
