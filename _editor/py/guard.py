"""클로드가 도구를 쓰기 직전에 부르는 검사기. 허락한 폴더 밖의 파일을 건드리면 막는다 (종료 코드 2 = 막기).

허락한 곳은 환경 변수 AICUT_ALLOW 로 받는다: {"dirs": [읽고 쓰는 폴더], "files": [읽기만 하는 파일]}
"""
import json
import os
import re
import shlex
import sys

EDIT = {"Edit", "MultiEdit", "Write", "NotebookEdit"}


def norm(p):
    p = re.sub(r"^/([A-Za-z])(?=/|$)", r"\1:", p)   # 깃 배시의 /d/폴더
    return os.path.normcase(os.path.realpath(p))


class Guard:
    def __init__(self, allow, cwd):
        self.cwd = cwd
        self.dirs = [norm(d) for d in [cwd, *allow.get("dirs", [])]]
        self.files = {norm(f) for f in allow.get("files", [])}

    def inside(self, path, write=False):
        full = norm(path if re.match(r"[A-Za-z]:[\\/]|[\\/]", path) else os.path.join(self.cwd, path))
        return any(full == d or full.startswith(d.rstrip("\\/") + os.sep) for d in self.dirs) or (not write and full in self.files)

    def command(self, text):
        """막을 까닭. 괜찮으면 '' """
        try:
            words = shlex.split(text)
        except ValueError:
            return "명령의 따옴표가 맞지 않는다"
        for w in words:
            if w == "-safe" or w.startswith("-/") or re.match(r"-\w*_script\b", w):
                return f"{w} 옵션은 쓸 수 없다"
            t = re.sub(r"\\+(?=[:'])", "", w).replace("'", "")   # ffmpeg 필터 안의 D\:/폴더
            if "://" in t or re.search(r"(^|[=:,|])~", t):
                return "인터넷 주소와 홈 폴더는 쓸 수 없다"
            if re.search(r"(^|[\\/=:,|])\.\.([\\/]|$)", t):
                return "상위 폴더(..)는 쓸 수 없다"
            if re.match(r"[A-Za-z]:(?![\\/])", t):
                return "드라이브 이름 뒤에는 전체 경로를 적는다"
            whole = re.match(r"[A-Za-z]:[\\/]|[\\/]", t)
            if whole:
                if not self.inside(t):
                    return f"허락한 폴더 밖이다: {w}"
                continue
            if re.search(r"[=:,|][\\/]", re.sub(r"(?<![A-Za-z])[A-Za-z]:[\\/]", "", t)):
                return f"허락한 폴더 밖이다: {w}"
            for m in re.finditer(r"(?<![A-Za-z])[A-Za-z]:[\\/][^:,;|\[\]]*", t):   # 옵션이나 필터 속의 경로
                if not self.inside(m[0]):
                    return f"허락한 폴더 밖이다: {m[0]}"
            if os.path.lexists(os.path.join(self.cwd, t)) and not self.inside(t):   # 밖을 가리키는 바로 가기 폴더
                return f"허락한 폴더 밖을 가리킨다: {w}"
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
