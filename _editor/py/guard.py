"""클로드가 도구를 쓰기 직전에 부르는 검사기. 허락한 폴더 밖의 파일을 건드리면 막는다 (종료 코드 2 = 막기).

허락한 곳은 환경 변수 AICUT_ALLOW 로 받는다: {"dirs": [읽고 쓰는 폴더], "files": [Read 로만 읽는 파일], "media": [명령으로도 읽는 영상·그림]}
도구 설명과 규칙은 명령에 아예 넘기지 못한다. 명령은 읽는 척하며 덮어쓸 길이 많다.
"""
import json
import os
import re
import shlex
import sys

EDIT = {"Edit", "MultiEdit", "Write", "NotebookEdit"}


COMMANDS = {"ffmpeg", "ffprobe", "cp", "ls", "mkdir"}
CP = re.compile(r"-[rRfnvpa]+|--(recursive|force|no-clobber|verbose|preserve|archive)")
# ffmpeg 이 파일 대신 여는 것. http:주소 처럼 // 없이도 된다
NET = re.compile(r"(?<![\w+.-])(async|bluray|cache|concatf?|crypto|data|dtls|fd|ffrtmpcrypt|ffrtmphttp|file|ftps?|gophers?|hls|https?|httpproxy|icecast|md5|ip[fn]s|mms[ht]?|pipe|prompeg|rist|rtmp[a-z]*|rtp|rtsp|sctp|sftp|smb|srtp?|subfile|tcp|tee|tls|udp|udplite|unix|whip|zmq|amqp)[:,]", re.I)
DRIVE = re.compile(r"(?<![A-Za-z])[A-Za-z]:[\\/]")


def norm(p):
    p = re.sub(r"^/([A-Za-z])(?=/|$)", r"\1:", p)   # 깃 배시의 /d/폴더
    return os.path.normcase(os.path.realpath(p))


# ffmpeg 옵션은 아는 것만 받는다. 값이 있는지 없는지를 알아야 다음 낱말이 입력인지, 쓰는 곳인지 틀리지 않는다
FLAG = {
    "ffmpeg": set("y n nostdin hide_banner nostats stats an vn sn dn shortest re autorotate noautorotate copyts accurate_seek noaccurate_seek bitexact version formats codecs encoders decoders filters pix_fmts".split()),
    "ffprobe": set("hide_banner show_streams show_format show_frames show_packets show_chapters show_programs show_error count_frames count_packets pretty unit sexagesimal bitexact version".split()),
}
VALUE = {
    "ffmpeg": set("i f ss sseof t to itsoffset stream_loop loop framerate r s aspect c codec vcodec acodec scodec b maxrate minrate bufsize crf cq qp q qscale preset tune profile level g bf keyint_min sc_threshold pix_fmt ar ac sample_fmt channel_layout vf af filter filter_complex lavfi map map_metadata map_chapters metadata disposition frames vframes aframes vsync fps_mode update start_number movflags fflags flags sws_flags threads filter_threads max_muxing_queue_size avoid_negative_ts video_track_timescale tag vtag atag bsf color_primaries color_trc colorspace color_range compression_level lossless rc hwaccel v loglevel".split()),
    "ffprobe": set("i f v loglevel show_entries of print_format select_streams read_intervals threads framerate".split()),
}
FORMATS = set("lavfi null mp4 mov m4v ipod matroska webm avi gif apng webp image2 mp3 wav flac ogg opus adts aac ac3 mpegts srt ass webvtt rawvideo s16le s24le s32le f32le ffmetadata".split())
LOADERS = re.compile(r"(?<![A-Za-z0-9_./\\-])(a?movie|a?sendcmd|a?zmq|frei0r(_src)?|ladspa|lv2|vapoursynth|avisynth)\s*(?=[@=,;\[]|$)|format_opts", re.I)   # 다른 파일이나 명령을 불러오는 필터
SCRIPT = re.compile(r"\.(m3u8?|mpd|ffconcat|concat|sdp|ism|imf|avs|vpy)[. ]*$", re.I)
LIST = re.compile(r"\.(m3u8?|mpd|ffconcat|concat|sdp|ism|imf|xml|txt|avs|vpy)[. ]*$", re.I)   # 다른 파일이나 주소를 불러오는 목록


def playlist(full):
    """이름은 영상인데 속은 목록인 파일. ffmpeg 은 앞 5MB 안에서 형식을 짐작한다. 읽지 못하면 목록으로 본다"""
    if not os.path.isfile(full):
        return False
    try:
        with open(full, "rb") as f:
            head = f.read(5_000_000).lower()
    except OSError:
        return True
    return any(x in head for x in (b"#extm3u", b"ffconcat version", b"dash:profile", b"c=in ip", b"<compositionplaylist"))


def shell(text, ok=""):
    """따옴표 밖에서 셸이 바꿔 읽는 글자. 검사한 것과 실제로 실행되는 것이 달라지지 않게 막는다."""
    quote, bracket, i = "", False, 0
    while i < len(text):
        c = text[i]
        if c in "`$" and quote != "'":
            return c
        if quote:
            if c == "\\" and quote == '"':
                i += 1
            elif c == quote:
                quote = ""
        elif c == "\\":
            i += 1
        elif c in "'\"":
            quote = c
        elif c in ";&|<>(){}*?#\r\n" and c not in ok:
            return c
        elif c == "[":
            bracket = True
        elif c == " ":
            bracket = False
        elif c == "/" and bracket:
            return "["
        i += 1
    return ""


class Guard:
    def __init__(self, allow, cwd):
        self.cwd = cwd
        self.dirs = [norm(d) for d in [cwd, *allow.get("dirs", [])]]
        self.media = {norm(f) for f in allow.get("media", [])}
        self.files = {norm(f) for f in allow.get("files", [])} | self.media
        self.shares = [os.path.normcase(os.path.normpath(d)) for d in [cwd, *allow.get("dirs", []), *allow.get("files", []), *allow.get("media", [])] if re.match(r"[\\/]{2}", d)]

    def foreign(self, path):
        """모르는 네트워크 컴퓨터. 확인하려고 여는 것만으로 로그인 정보가 가서, 디스크를 보기 전에 글자로만 가린다"""
        if not re.match(r"[\\/]{2}", path):
            return False
        p = os.path.normcase(os.path.normpath(path))
        return not any(p == d or p.startswith(d.rstrip("\\") + "\\") for d in self.shares)

    def inside(self, path, files=()):
        if self.foreign(path):
            return False
        full = self.full(path)
        return any(full == d or full.startswith(d.rstrip("\\/") + os.sep) for d in self.dirs) or full in files

    def full(self, path):
        return norm(path if re.match(r"[A-Za-z]:[\\/]|[\\/]", path) else os.path.join(self.cwd, path))

    def word(self, w, files, ff=False):
        """낱말 하나를 막을 까닭"""
        hidden = f"다른 파일을 불러오는 목록은 열 수 없다: {w}"
        if re.match(r"[A-Za-z]:[\\/]|[\\/]", w):   # 통째로 경로
            if not self.inside(w, files):
                return f"허락한 폴더 밖이다: {w}"
            return hidden if ff and playlist(self.full(w)) else ""
        t = w.replace("'", "").replace('"', "")
        for _ in range(4):   # ffmpeg 은 필터 안의 \\ 를 여러 번 벗겨 읽는다. 벗길 때마다 다시 본다
            s = re.sub(r"(?<=[=:,;|\[\]])\s+", "", re.sub(r"\\+:", ":", t.strip()))
            if ff and LOADERS.search(s):
                return f"다른 파일을 불러오는 ffmpeg 필터는 쓸 수 없다: {w}"
            if "://" in s or NET.search(s) or re.search(r"(^|[=:,|])~", s):
                return f"인터넷 주소, ffmpeg 의 다른 입력 방식, 홈 폴더는 쓸 수 없다: {w}"
            if re.search(r"(^|[\\/=:,;|\]])\.\.([\\/]|$)", s):
                return "상위 폴더(..)는 쓸 수 없다"
            if re.match(r"[A-Za-z]:(?![\\/])", s):
                return "드라이브 이름 뒤에는 전체 경로를 적는다"
            if re.search(r"(^|[=:,;|\]])[\\/]", DRIVE.sub("", s)):
                return f"허락한 폴더 밖이다: {w}"
            for m in re.finditer(DRIVE.pattern + r"[^:,;|\[\]]*", s):   # 옵션이나 필터 속의 경로
                if not self.inside(m[0]):
                    return f"허락한 폴더 밖이다: {m[0]}"
                if ff and (SCRIPT.search(m[0]) or playlist(self.full(m[0]))):
                    return hidden
            whole = [s] if ":" not in s or os.path.lexists(os.path.join(self.cwd, s)) else []   # 쌍점이 든 이름은 파일이 될 수 없다
            for part in [*whole, *re.split(r"[=:,;|\[\]]", DRIVE.sub("", s))]:   # 밖을 가리키는 바로 가기 폴더
                if part and not DRIVE.search(part):   # 아직 없는 파일도 본다. 새로 쓰는 곳일 수 있다
                    if not self.inside(part, files):
                        return f"허락한 폴더 밖을 가리킨다: {w}"
                    if ff and (SCRIPT.search(part) or playlist(self.full(part))):
                        return hidden
            n = re.sub(r"\\(.)", r"\1", t)
            if n == t:
                return ""
            t = n
        return f"역슬래시가 너무 많다: {w}"

    def command(self, text):
        """막을 까닭. 괜찮으면 '' """
        if re.search(r"[\x00-\x1f\x7f]", text):   # 역슬래시 뒤의 줄바꿈은 셸이 지워서 .. 이 다시 이어진다
            return "명령은 한 줄로 적는다"
        try:
            words = shlex.split(text)
        except ValueError:
            return "명령의 따옴표가 맞지 않는다"
        if not words or words[0] not in COMMANDS:
            return "ffmpeg, ffprobe, cp, ls, mkdir 만 쓸 수 있다"
        c = shell(text, "*?" if words[0] == "ls" else "")
        if c:
            return f"따옴표 밖의 {c!r} 는 쓸 수 없다"
        name, last, plain = words[0], len(words) - 1, 0
        if name in FLAG:
            return self.ff(name, words[1:])
        for i, w in enumerate(words[1:], 1):
            if name == "cp" and not w.startswith("-"):
                plain += 1
            elif name == "cp" and plain:
                return "cp 의 옵션은 맨 앞에 적는다"
            if name == "cp" and w.startswith("-") and not CP.fullmatch(w):
                return f"cp 의 {w} 옵션은 쓸 수 없다"
            why = self.word(w, self.media if name == "ls" or i < last else ())   # 나머지는 쓰는 곳으로 본다
            if why:
                return why
        return ""

    def ff(self, name, words):
        words = iter(words)
        for w in words:
            source = name == "ffprobe"   # 옵션이 아닌 낱말: ffprobe 는 입력, ffmpeg 은 쓰는 곳
            if w.startswith("-") and w != "-":
                key, _, stream = w[1:].partition(":")
                if not re.fullmatch(r"[A-Za-z0-9:_]*", stream):
                    return f"{w} 옵션은 쓸 수 없다"
                if key in FLAG[name] and not stream:
                    continue
                if key not in VALUE[name] or stream and key in ("i", "f"):
                    return f"{w} 옵션은 쓸 수 없다"
                w = next(words, None)
                if w is None:
                    return f"-{key} 의 값이 없다"
                if key == "f" and w not in FORMATS:
                    return f"-f {w} 는 쓸 수 없다"
                source = key == "i"
            why = self.word(w, self.media if source else (), True)
            if why:
                return why
            if source and LIST.search(w) or SCRIPT.search(w):
                return f"다른 파일을 불러오는 목록은 열 수 없다: {w}"
        return ""

    def check(self, tool, q):
        if tool == "Bash":
            return self.command(q.get("command", ""))
        if tool == "PowerShell":
            return "PowerShell 은 쓸 수 없다"
        paths = [q[k] for k in ("file_path", "path", "notebook_path") if q.get(k)]
        if tool == "Glob" and q.get("pattern"):
            p = q["pattern"]
            if re.search(r"(^|[\\/])\.\.([\\/]|$)", p):
                return "상위 폴더(..)는 쓸 수 없다"
            if re.match(r"[A-Za-z]:|[\\/~]", p):
                paths.append(re.split(r"[*?\[{]", p)[0])
        home = norm(os.path.join(os.path.expanduser("~"), ".claude", "projects")) + os.sep
        for p in paths:
            own = tool == "Read" and not self.foreign(p) and norm(p).startswith(home) and "\\tool-results\\" in norm(p)   # 긴 결과를 클로드가 따로 적어 둔 것
            if not own and not self.inside(p, () if tool in EDIT else self.files):
                return f"허락한 폴더 밖이다: {p}"
        return ""


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        q = json.load(sys.stdin)
        why = Guard(json.loads(os.environ["AICUT_ALLOW"]), q["cwd"]).check(q["tool_name"], q["tool_input"])
    except Exception as e:   # 검사하지 못하면 막는다
        why = f"검사하지 못했다 ({type(e).__name__})"
    if why:
        print(f"AICut 이 막았다. {why}. 작업 폴더와 소스 폴더 안에서만 일한다.", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
