"""클로드가 도구를 쓰기 직전에 부르는 검사기. 허락한 폴더 밖의 파일을 건드리면 막는다 (종료 코드 2 = 막기).

허락한 곳은 환경 변수 AICUT_ALLOW 로 받는다: {"dirs": [읽고 쓰는 폴더], "files": [읽기만 하는 파일]}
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


def shell(text):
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
        elif c in ";&|<>(){}*?\r\n":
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
        self.files = {norm(f) for f in allow.get("files", [])}
        self.shares = [os.path.normcase(os.path.normpath(d)) for d in [cwd, *allow.get("dirs", []), *allow.get("files", [])] if re.match(r"[\\/]{2}", d)]

    def inside(self, path, write=False):
        if re.match(r"[\\/]{2}", path):   # 모르는 네트워크 컴퓨터는 확인하려고 여는 것만으로 로그인 정보가 간다
            p = os.path.normcase(os.path.normpath(path))
            if not any(p == d or p.startswith(d.rstrip("\\") + "\\") for d in self.shares):
                return False
        full = norm(path if re.match(r"[A-Za-z]:[\\/]|[\\/]", path) else os.path.join(self.cwd, path))
        return any(full == d or full.startswith(d.rstrip("\\/") + os.sep) for d in self.dirs) or (not write and full in self.files)

    def word(self, w, write):
        """낱말 하나를 막을 까닭"""
        if re.match(r"[A-Za-z]:[\\/]|[\\/]", w):   # 통째로 경로
            return "" if self.inside(w, write) else f"허락한 폴더 밖이다: {w}"
        t = w.replace("'", "").replace('"', "")
        for _ in range(4):   # ffmpeg 은 필터 안의 \\ 를 여러 번 벗겨 읽는다. 벗길 때마다 다시 본다
            s = re.sub(r"(?<=[=:,;|\[\]])\s+", "", re.sub(r"\\+:", ":", t.strip()))
            if "://" in s or NET.search(s) or re.search(r"(^|[=:,|])~", s):
                return f"인터넷 주소, ffmpeg 의 다른 입력 방식, 홈 폴더는 쓸 수 없다: {w}"
            if re.search(r"(^|[\\/=:,;|\]])\.\.([\\/]|$)", s):
                return "상위 폴더(..)는 쓸 수 없다"
            if re.match(r"[A-Za-z]:(?![\\/])", s):
                return "드라이브 이름 뒤에는 전체 경로를 적는다"
            if re.search(r"(^|[=:,;|\]])[\\/]", DRIVE.sub("", s)):
                return f"허락한 폴더 밖이다: {w}"
            for m in re.finditer(DRIVE.pattern + r"[^:,;|\[\]]*", s):   # 옵션이나 필터 속의 경로
                if not self.inside(m[0], write):
                    return f"허락한 폴더 밖이다: {m[0]}"
            for part in [s, *re.split(r"[=:,;|\[\]]", DRIVE.sub("", s))]:   # 밖을 가리키는 바로 가기 폴더
                if part and not DRIVE.search(part) and os.path.lexists(os.path.join(self.cwd, part)) and not self.inside(part, write):
                    return f"허락한 폴더 밖을 가리킨다: {w}"
            n = re.sub(r"\\(.)", r"\1", t)
            if n == t:
                break
            t = n
        return ""

    def command(self, text):
        """막을 까닭. 괜찮으면 '' """
        try:
            words = shlex.split(text)
        except ValueError:
            return "명령의 따옴표가 맞지 않는다"
        if not words or words[0] not in COMMANDS:
            return "ffmpeg, ffprobe, cp, ls, mkdir 만 쓸 수 있다"
        c = shell(text)
        if c and not (words[0] == "ls" and c in "*?"):
            return f"따옴표 밖의 {c!r} 는 쓸 수 없다"
        name, last = words[0], len(words) - 1
        for i, w in enumerate(words[1:], 1):
            if name == "cp" and w.startswith("-") and not CP.fullmatch(w):
                return f"cp 의 {w} 옵션은 쓸 수 없다"
            if re.match(r"-(safe|protocol_\w+|\w*_script|/.*)(:|$)", w) or w.startswith("-/"):
                return f"{w} 옵션은 쓸 수 없다"
            read = name == "ls" or words[i - 1] == "-i" or (name == "ffprobe" and i == last) or (name == "cp" and i < last)   # 나머지는 쓰는 곳으로 본다
            why = self.word(w, not read)
            if why:
                return why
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
        for p in paths:
            own = tool == "Read" and re.search(r"[\\/]\.claude[\\/]projects[\\/].*[\\/]tool-results[\\/]", norm(p))   # 긴 결과를 클로드가 따로 적어 둔 것
            if not own and not self.inside(p, tool in EDIT):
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
