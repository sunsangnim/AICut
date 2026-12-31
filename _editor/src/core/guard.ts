// 채팅 AI 가 만질 수 있는 곳을 좁힌다. 클로드는 도구를 쓸 때마다 py/guard.py 가 검사하고, 여기 있는 것은 나머지 AI 용이다.
const esc = (s: string) => [...s].map(c => /[\\/]/.test(c) ? '[\\\\/]' : /[()]/.test(c) ? `\\x${c.charCodeAt(0).toString(16)}` : /[.*+?^${}|[\]]/.test(c) ? '\\' + c : /[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c).join('')
// 제미나이가 쓰는 ffmpeg 옵션과 필터. 아는 것만 받는다. 파일을 읽는 필터(movie, drawtext, subtitles …)는 넣지 않는다
const FLAG = 'y|n|nostdin|hide_banner|nostats|stats|an|vn|sn|dn|shortest|copyts|show_streams|show_format|show_frames|show_chapters|count_frames|pretty'
const VALUE = 'ss|sseof|t|to|itsoffset|stream_loop|loop|framerate|r|s|aspect|c|codec|vcodec|acodec|b|maxrate|bufsize|crf|cq|qp|q|qscale|preset|tune|profile|level|g|pix_fmt|ar|ac|map|frames|vframes|fps_mode|vsync|update|start_number|movflags|threads|v|loglevel|show_entries|of|print_format|select_streams'
const FORMAT = 'null|mp4|mov|matroska|webm|gif|image2|mp3|wav|flac|ogg|adts|s16le'
const FILTER = 'scale|crop|pad|overlay|fps|trim|atrim|setpts|asetpts|format|aformat|null|anull|split|asplit|concat|hstack|vstack|xstack|tile|select|aselect|transpose|hflip|vflip|rotate|setsar|setdar|fade|afade|volume|loudnorm|amix|amerge|atempo|adelay|aresample|boxblur|gblur|unsharp|eq|hue|thumbnail|reverse|areverse|tpad|apad|zoompan|xfade|acrossfade|colorkey|chromakey|palettegen|paletteuse|showinfo|cropdetect|blackdetect|silencedetect|volumedetect'
/** 제미나이의 명령 허용 규칙(정규식, 앞보기 없음). 명령 하나만, 드라이브 경로는 dirs·files 안만 된다. 인터넷 주소와 .. 도 걸린다 */
export function commandRule(cmd: string, dirs: string[], files: string[] = []) {
  const safe = (p: string) => !/[$`;&|<>{}"'^%\u2013-\u2015\u2018-\u201f\x00-\x1f]/.test(p) // 남이 준 작업의 파일 이름이 명령으로 읽히지 않게
  dirs = dirs.filter(safe); files = files.filter(safe)
  const no = ';&|<>`$(){}~\\r\\n\\t\\v\\f\u0085\u00a0\u1680\u2000-\u200b\u2028\u2029\u202f\u205f\u3000\ufeff' // 빈칸은 보통 빈칸 하나만
  const roots = dirs.length ? dirs.map(d => esc(d.replace(/[\\/]+$/, ''))) : ['\\x00'], any = (l: string[]) => l.length ? l.join('|') : '\\x00', plain = files.filter(f => !/[\s(),@#]/.test(f)) // \x00: 아무것도 맞지 않는다
  if (/^ff/.test(cmd)) {
    const bad = no.replace('()', '') + ':"\'^%\u2013-\u2015\u2018-\u201f', num = '%0?[0-9]*d' // 셸이 따옴표나 줄표, 변수로 읽는 글자
    const quoted = (p: string) => `"${p}"|'${p}'`, one = (more: string, dash = '') => `(?:[^${dash}\\\\/${bad}${more}]|${num})`, file = (more: string) => `(?:[\\\\/]?${one(more)})*` // 역슬래시로 끝나면 뒤의 빈칸이나 따옴표를 먹는다
    const place = (more: string) => `(?:(?:${any(roots)})[\\\\/]${one(more)}${file(more)}|(?:\\.[\\\\/])?${one(more, '-')}${file(more)})`
    const bare = '() ,@#', path = `(?:${quoted(place(''))}|${place(bare)})`
    const input = `(?:${path}|${quoted(`(?:${any(files.map(esc))})`)}|${any(plain.map(esc))})`
    const value = '(?:[A-Za-z0-9_+.][A-Za-z0-9_+.:=/-]*(?:,[A-Za-z0-9_][A-Za-z0-9_+.:=/-]*)*)', val = `(?:-[0-9][0-9.:a-z]*|${value}|${quoted(`(?:-[0-9][0-9.:a-z]*|\\[[A-Za-z0-9_]+\\]|${value})`)})`
    const args = (q: string, more: string) => `(?:=(?:[A-Za-z0-9_.*+()|-]|[=:]+[A-Za-z0-9_.*+\\x28-]|[A-Za-z0-9_\\x29]/${more}${q})*)?`
    const pads = '(?:\\[[A-Za-z0-9_:]+\\])*', chain = (a: string, sep: string) => `${pads}(?:${FILTER})${a}${pads}(?:${sep}${pads}(?:${FILTER})${a}${pads})*`
    const filter = `(?:"${chain(args("|'[A-Za-z0-9_.*+()/, -]*'", '| '), '[,;] ?')}"|'${chain(args('', '| '), '[,;] ?')}'|(?:${FILTER})(?:=[A-Za-z0-9_.*+][A-Za-z0-9_.*+:=-]*)?)`
    return `^${cmd}(?: (?:-(?:${FLAG})|-(?:${VALUE})(?::[A-Za-z0-9:]+)? ${val}|-f (?:${FORMAT})|-(?:vf|af|filter:[av]|filter_complex) ${filter}|-i ${input}|${cmd === 'ffprobe' ? input : path}|-))*$`
  }
  const path = roots.map(d => d + '(?:[\\\\/"\' ]|$)').join('|'), one = files.length ? `(?:["'](?:${any(files.map(esc))})["']|${any(plain.map(esc))})(?: |$)` : '' // files 는 읽기만: cp 의 첫 자리
  const first = one && /^(cp|Copy-Item)$/.test(cmd) ? `(?:${one})?` : ''
  return `^${cmd}(?: ${first}(?:${path}|[^:.${no}]|:[^\\\\/.:${no}]|[:.]*\\.(?:[^\\\\/:.${no}]|$)|\\.[\\\\/])*)?$`
}
/** 허용 규칙이 놓치는 것: 드라이브 없이 / 로 시작하는 경로, D:이름, 다른 파일을 읽게 하는 ffmpeg 옵션 */
export const DENY = ['\\.\\.', '[ "\'=,;|\\[\\]][\\\\/]', ' -[A-Za-z]+[\\\\/]', '[ "\'][A-Za-z]:[^\\\\/]', '\\\\\\.+[\\\\/]', `\\.(?:${['m3u', 'm3u8', 'mpd', 'ffconcat', 'concat', 'sdp', 'ism', 'imf', 'avs', 'vpy'].map(esc).join('|')})(?:["' ]|$)`,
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
