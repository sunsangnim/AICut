// 채팅 AI 가 만질 수 있는 곳을 좁힌다. 클로드는 도구를 쓸 때마다 py/guard.py 가 검사하고, 여기 있는 것은 나머지 AI 용이다.
const esc = (s: string) => [...s].map(c => /[\\/]/.test(c) ? '[\\\\/]' : /[()]/.test(c) ? `\\x${c.charCodeAt(0).toString(16)}` : /[.*+?^${}|[\]]/.test(c) ? '\\' + c : /[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c).join('')
/** 제미나이의 명령 허용 규칙(정규식, 앞보기 없음). 명령 하나만, 드라이브 경로는 dirs·files 안만 된다. 인터넷 주소와 .. 도 걸린다 */
export function commandRule(cmd: string, dirs: string[], files: string[] = []) {
  const no = ';&|<>`$(){}~\\r\\n\\t\\v\\f\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff' // 빈칸은 보통 빈칸 하나만
  const path = dirs.map(d => esc(d.replace(/[\\/]+$/, '')) + '(?:[\\\\/"\' ]|$)').join('|'), one = files.length ? `["']?(?:${files.map(esc).join('|')})["']?(?: |$)` : '' // files 는 읽기만: ffmpeg 의 -i 뒤, cp 의 첫 자리
  const first = one && /^(cp|Copy-Item)$/.test(cmd) ? `(?:${one})?` : '', input = one && /^ff/.test(cmd) ? `(?:(?:(?:-(?:y|n|nostdin|hide_banner|an|vn|sn|show_streams|show_format)|-(?:ss|t|to|v|loglevel|show_entries|of|print_format|select_streams) [A-Za-z0-9.:=,_]+) )*-i (?:${one}|[^-:${no} "'\\\\/][^:${no} "']* ))*` : '' // 다른 옵션의 값 자리에 온 -i 는 입력이 아니라서, 맨 앞에 이어지는 입력만 받는다
  return `^${cmd}(?: ${first}${input}(?:${path}|[^:.${no}]|:[^\\\\/.:${no}]|[:.]*\\.(?:[^\\\\/:.${no}]|$)|\\.[\\\\/])*)?$`
}
/** 허용 규칙이 놓치는 것: 드라이브 없이 / 로 시작하는 경로, D:이름, 다른 파일을 읽게 하는 ffmpeg 옵션 */
export const DENY = ['\\.\\.', '[ "\'=,;|\\[\\]][\\\\/]', ' -[A-Za-z]+[\\\\/]', '[ "\'][A-Za-z]:[^\\\\/]', '\\\\\\.+[\\\\/]', 'safe[ =]', 'protocol_', 'format_opts', 'allowed_', 'extension_picky', '\\.(?:[mM]3[uU]8?|[mM][pP][dD]|ff[cC]oncat|concat|sdp)(?:["\' ]|$)', ' -f ["\']?(?:concat|hls|dash|sdp|tee)', '_script', ' -/',
  '^(?:cp|Copy-Item) (?:.* )?-(?:[PpLlTtDd]|-)', '[^A-Za-z0-9_+.-](?:async|bluray|cache|concatf?|crypto|data|dtls|fd|ffrtmpcrypt|ffrtmphttp|file|ftps?|gophers?|hls|https?|httpproxy|icecast|md5|ip[fn]s|mms[ht]?|pipe|prompeg|rist|rtmp[a-z]*|rtp|rtsp|sctp|sftp|smb|srtp?|subfile|tcp|tee|tls|udp|udplite|unix|whip|zmq|amqp)[:,]']
/** 제미나이가 폴더에서 찾아 실행하는 설정. 남이 준 작업 폴더에 들어 있으면 명령이 묻지 않고 실행된다 */
export const AGENT_DIRS = ['.agents', '.agent', '_agents', '_agent']
/** 작업 폴더에서 위로, 내 폴더(stop)나 드라이브 끝에 닿을 때까지 */
export function upTo(base: string, stop: string[]) {
  const key = (p: string) => p.replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase(), ends = new Set(stop.map(key)), out: string[] = []
  for (let p = base.replaceAll('/', '\\').replace(/\\+$/, ''); p.includes('\\') && !ends.has(key(p)); p = p.slice(0, p.lastIndexOf('\\'))) out.push(p)
  return out
}
/** 편집 내용이 쓰는, 작업 폴더 밖의 영상·그림·소리 (읽어도 되는 파일) */
export function mediaIn(v: unknown, out = new Set<string>()): string[] {
  if (typeof v === 'string') { if (/^[a-z]:[\\/].+\.(mp4|mov|webm|mkv|m4v|mp3|wav|m4a|ogg|png|jpe?g|gif|webp)$/i.test(v)) out.add(v) }
  else if (v && typeof v === 'object') for (const x of Object.values(v)) mediaIn(x, out)
  return [...out]
}
