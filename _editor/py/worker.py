"""AICut의 Python 쪽.

    worker.py serve            표준입력으로 JSON 한 줄씩 받아 바로 답한다 (자막 ASS, 파형, 파일 정보)
    worker.py job <이름>       오래 걸리는 일 하나를 하고 끝난다 (인자는 표준입력 JSON). 끝나면 GPU 메모리도 같이 비워지고,
                               취소는 프로세스를 끄면 된다.

시각 계산과 자막 모양은 전부 기존 엔진(_tools/compose_short.py, auto_short.py)의 함수를 부른다.
"""
import contextlib
import gc
import hashlib
import json
import os
import subprocess
import sys
import traceback
from functools import lru_cache
from pathlib import Path

import numpy as np

TOOLS = Path(__file__).resolve().parents[2] / "_tools"
sys.path.insert(0, str(TOOLS))
import auto_short as A   # noqa: E402
import compose_short as C   # noqa: E402
from fmp4 import Frag   # noqa: E402

OUT = sys.stdout
STEM_EXT = (".vocals.wav", ".music.wav")
if os.environ.get("AICUT_ROOT"):   # 설정에서 고른 도구 폴더 (글꼴·모델)
    A.ROOT = Path(os.environ["AICUT_ROOT"])
    A.FONT_DIR = Path(os.environ.get("AICUT_FONTS") or A.ROOT / "_fonts")
VOICE = A.ROOT / "_packs" / "voice"   # 자막 초안용 꾸러미 (골라서 받는다)
if VOICE.is_dir():
    sys.path.append(str(VOICE))
real_probe, real_audio, real_align, real_stems = A.probe, A.load_audio, A.align_captions, A.ensure_stems


def send(obj):
    OUT.write(json.dumps(obj, ensure_ascii=False) + "\n")
    OUT.flush()


# 엔진은 자막마다 글꼴 파일을 새로 열고 목소리 크기를 다시 잰다 (한 번 고칠 때 3초). 결과가 같은 것만 여기서 기억해 둔다.
import fontTools.ttLib as _ttlib   # noqa: E402
_ttlib.TTFont = lru_cache(32)(_ttlib.TTFont)
C.char_advances = lru_cache(8192)(C.char_advances)
_loud = {"voice": None}


def voice_run_end(voice, t, min_gap=0.12):
    """compose_short.voice_run_end 와 같은 계산 (목소리 크기는 목소리 하나에 한 번만 잰다)."""
    if _loud["voice"] is not voice:
        hop = A.SR // 100
        n = len(voice) // hop
        db = 20 * np.log10(np.sqrt(np.mean(voice[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-9)
        _loud.update(voice=voice, quiet=(db < max(np.percentile(db, 95) - 30, -50)).tolist())
    quiet = _loud["quiet"]
    i = min(int(round(t * 100)), len(quiet) - 1)
    last, run = i, 0
    for j in range(i, len(quiet)):
        if quiet[j]:
            run += 1
            if run >= int(min_gap * 100):
                break
        else:
            last, run = j, 0
    return (last + 1) / 100


C.voice_run_end = voice_run_end


def stamp(path):
    st = os.stat(path)
    return st.st_mtime_ns, st.st_size


@lru_cache(512)
def _probe(path, _stamp):
    return real_probe(path)


@lru_cache(64)
def _audio(path, a, b, _stamp):
    return real_audio(path, a, b)


def ffprobe(src):
    raw = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "stream=codec_type,codec_name,width,height,pix_fmt,start_time,r_frame_rate:format=duration", "-of", "json", str(src)],
                         capture_output=True, text=True, encoding="utf-8", check=True).stdout
    d = json.loads(raw)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), None)
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    return {"dur": float(d["format"].get("duration", 0) or 0), "w": v and v["width"], "h": v and v["height"],
            "vcodec": v and v["codec_name"], "pix": v and v.get("pix_fmt"), "audio": bool(a),
            "astart": float((a or {}).get("start_time") or 0), "vstart": float((v or {}).get("start_time") or 0)}


# ------------------------------------------------------------ 자막 (미리보기)
class Align:
    """강제 정렬은 GPU 로 몇 초 걸린다 → 미리보기에서는 저장해 둔 결과만 쓰고, 없으면 pending 으로 알린다."""

    def __init__(self, base, compute):
        self.file, self.compute, self.pending = Path(base) / ".edit" / "align.json", compute, False
        try:
            self.data = json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.data = {}

    def __call__(self, captions, voice, tolerance=2.0):
        h = hashlib.sha1(json.dumps([[round(s, 3), round(e, 3), t] for s, e, t in captions], ensure_ascii=False).encode())
        h.update(voice.tobytes())
        key = h.hexdigest()
        if key in self.data:
            return [tuple(x) for x in self.data[key]]
        if self.compute:
            r = [(float(s), float(e), t, bool(ok)) for s, e, t, ok in real_align(captions, voice, tolerance)]
            self.data = dict(list(self.data.items())[-19:] + [(key, r)])
            self.file.parent.mkdir(exist_ok=True)
            self.file.write_text(json.dumps(self.data, ensure_ascii=False), encoding="utf-8")
            return r
        self.pending = True
        return [(s, e, t, True) for s, e, t in captions]


def build(cfg, base, compute=False):
    base = Path(base)
    missing = sorted({p for p in referenced(cfg) if not (base / p).exists()})
    align, no_stems = Align(base, compute), []

    def probe(src):
        if not Path(src).exists():
            return 1920, 1080, A.Fraction(60)   # 없는 파일도 자리는 계산한다
        return _probe(str(src), stamp(src))

    def audio(src, a, b):
        if not Path(src).exists():
            return np.zeros(max(int(round((b - a) * A.SR)), 0), np.float32)
        return _audio(str(src), round(a, 4), round(b, 4), stamp(src))

    def stems(src):
        v, m = (src.with_name(src.stem + x) for x in STEM_EXT)
        if not (v.exists() and m.exists()):
            if compute and src.exists():
                return real_stems(src)
            no_stems.append(str(src))
        return v, m

    A.probe, A.load_audio, A.ensure_stems, A.align_captions = probe, audio, stems, align
    try:
        cfg = json.loads(json.dumps(cfg))
        for i, c in enumerate(cfg.get("captions", [])):
            c["_i"] = i
        if cfg.get("bubble_image") and not (base / cfg["bubble_image"]).exists():   # 말풍선 틀이 없어도 나머지는 열린다
            missing.append(cfg["bubble_image"])
            cfg["comments"] = []
        items, total, fps = C.resolve(cfg, base)
        caps = C.timed_captions(cfg, items, total)
        bubbles = C.bubble_layout(cfg, base, items)
        warp = any(c.get("warp") for c in caps)   # 뒤틀기 자막은 따로 그려서 화면에서 흔든다
        text = C.build_ass(cfg, items, caps, total, bubbles, mode="main" if warp else "all") if items else ""
        wtext = C.build_ass(cfg, items, caps, total, bubbles, mode="warp") if items and warp else ""
    finally:
        A.probe, A.load_audio, A.ensure_stems, A.align_captions = real_probe, real_audio, real_stems, real_align
    return {"ass": text, "warp": wtext, "total": total, "fps": fps, "missing": missing, "pending": align.pending or bool(no_stems),
            "caps": [[c["_i"], round(c["s"], 4), round(c["e"], 4), c.get("size") or cfg.get("caption_size", 84), c["text"]] for c in caps],
            "items": [{k: it[k] for k in ("n", "a", "b", "sw", "sh")}
                      | {"fps": float(probe(it["path"])[2])} for it in items],
            "bubbles": [ov for it in items for ov in it.get("overlays", []) if "_bubbles" in str(ov.get("img", ""))]}


def referenced(cfg):
    for it in cfg.get("items", []):
        yield it["src"]
        for o in it.get("overlays", []):
            yield o.get("video") or o.get("img")
    for x in cfg.get("sfx", []) + cfg.get("vfx", []):
        yield x["src"]
    if cfg.get("comments") and cfg.get("comment_sfx"):
        yield cfg["comment_sfx"]["src"]


def cmd_ass(q):
    return build(q["cfg"], q["base"])


@lru_cache(4)
def _frag(src, _stamp):
    return Frag(src)


def frag(src):
    """긴 조각 MP4 면 Frag, 아니면 None. 작은 파일은 원래 방식이 충분히 빠르다."""
    if not str(src).lower().endswith(".mp4") or os.path.getsize(src) < 300_000_000:
        return None
    f = _frag(str(src), stamp(src))
    return f if f.ok else None


def font_info(path):
    """글꼴 파일 → 자막에 쓸 이름(name), 화면에 보일 이름(label). 이름이 없거나 글자표가 없으면 오류."""
    with _ttlib.TTFont.__wrapped__(str(path), lazy=True) as t:
        names = [(k, lang, n) for k, lang, n in A.font_names(t) if n and "," not in n and len(n) <= 64 and n.isprintable()]
        if not t.getBestCmap() or not {"glyf", "CFF ", "CFF2"} & set(t.keys()):
            raise ValueError("글자가 없는 글꼴")
    pick = lambda *want: next(n for kinds, langs in want for k, lang, n in names if k in kinds and (not langs or lang in langs))
    name = pick(((4,), (0x409,)), ((4,), ()), ((6,), ()), ((1,), ()))
    korean = [n for k, lang, n in names if k in (4, 1) and lang == 0x412 and any("가" <= c <= "힣" for c in n)]
    return {"file": str(path), "name": name, "label": korean[0] if korean else name, "names": sorted({n for _, _, n in names})}


def cmd_font(q):
    return font_info(q["src"])


def cmd_fonts(q):
    """글꼴 폴더의 목록. 글꼴이 늘거나 줄었을 수 있으니 기억해 둔 폭도 지운다."""
    A.FONT_DIR = Path(q["dir"])
    A._FONT_FILES.clear()
    C.char_advances.cache_clear()
    _ttlib.TTFont.cache_clear()
    gc.collect()   # 열어 둔 글꼴 파일을 놓아야 지울 수 있다
    out = []
    for f in sorted(A.FONT_DIR.iterdir()):
        if f.suffix.lower() in (".ttf", ".otf"):
            with contextlib.suppress(Exception):
                out.append(font_info(f))
    return out


def cmd_card(q):
    import card
    return card.make(q)


def cmd_probe(q):
    f = frag(q["src"])
    if f:
        return {"dur": f.dur, "w": f.w, "h": f.h, "vcodec": "h264", "pix": "yuv420p", "audio": True, "astart": 0, "vstart": 0,
                "frag": {"mime": f.mime, "init": f.init, "zero": f.zero, "size": f.size}}
    return ffprobe(q["src"])


def cmd_locate(q):
    f = frag(q["src"])
    m = f.locate(q["t"])
    return {"off": m["off"], "t": min(m["times"].values()) - f.zero}


@lru_cache(64)
def _peaks(src, _stamp, rate):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vn", "-af", "aresample=async=1:first_pts=0", "-ac", "1", "-ar", "8000",
                          "-f", "s16le", "-"], capture_output=True).stdout
    x = np.abs(np.frombuffer(raw, np.int16).astype(np.float32))
    n = 8000 // rate
    x = x[:len(x) // n * n].reshape(-1, n).max(1) if len(x) >= n else np.zeros(1)
    return [int(v) for v in np.clip(np.sqrt(x / 32768) * 255, 0, 255)]


def cmd_peaks(q):
    return _peaks(q["src"], stamp(q["src"]), q.get("rate", 50))


# ------------------------------------------------------------ 오래 걸리는 일
def ff(*args, cwd=None):
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", *map(str, args)], check=True, stdout=sys.stderr, cwd=cwd)


def job_align(q):
    build(q["cfg"], q["base"], compute=True)


def job_download(q):
    """주소로 받기. 받는 도구는 이 PC 의 _tools 에 따로 둔 것만 쓴다 (설치 파일에는 없다)."""
    import aicut_download as D
    return D.info(q) if q.get("ask") else D.clean(q) if q.get("clean") else D.run(q, send)


def chzzk(path, **q):
    import urllib.parse
    import urllib.request
    url = f"https://api.chzzk.naver.com/service/v1/{path}?{urllib.parse.urlencode(q)}"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=15) as r:
        return (json.load(r).get("content") or {}).get("data") or []


def job_find(q):
    """치지직 채널 이름 → 비슷한 채널들과, 그중 하나(고른 채널, 없으면 이름이 같고 팔로워가 많은 채널)의 최근 다시보기."""
    import re

    def flat(s):
        return "".join(s.split()).casefold()
    found = [d["channel"] for d in chzzk("search/channels", keyword=q["who"], offset=0, size=10)]
    found.sort(key=lambda c: (flat(c["channelName"]) != flat(q["who"]), -(c.get("followerCount") or 0)))
    have = set()   # 받아 둔 번호. 도구가 받는 동안 쓰는 이름("날짜 다시보기")이면 받다 만 것이라 없는 것으로 본다
    for f in Path(q["root"]).glob("*/info.json") if q.get("root") else ():
        with contextlib.suppress(OSError, ValueError, AttributeError):
            if not re.fullmatch(r"\d{8} 다시보기( \d+)?", f.parent.name):
                have.add(str(json.loads(f.read_text(encoding="utf-8")).get("video")))
    now = q.get("channel") or (found[0]["channelId"] if found else None)
    videos = chzzk(f"channels/{now}/videos", sortType="LATEST", pagingType="PAGE", page=0, size=15, publishDateAt="", videoType="REPLAY") if now else []
    return {"channel": now, "exact": bool(found) and flat(found[0]["channelName"]) == flat(q["who"]), "channels": [{"id": c["channelId"], "name": c["channelName"], "fans": c.get("followerCount") or 0} for c in found[:5]],
            "videos": [{"url": f"https://chzzk.naver.com/video/{v['videoNo']}", "title": v["videoTitle"].strip(), "date": v["publishDate"][:16], "dur": v.get("duration") or 0, "adult": bool(v.get("adult")), "have": str(v["videoNo"]) in have} for v in videos]}


def job_render(q):
    spec = Path(q["spec"])
    cfg, part = q["cfg"], q.get("part")
    try:
        C.render(cfg, spec.parent, q["stem"], part=part, progress=lambda t: send({"progress": t}))
    finally:
        for ext in ("ass", "warp.ass", "warpm.ass", "warp.mov") if part else ():   # 구간 렌더의 중간 파일은 남기지 않는다
            (spec.parent / f"{q['stem']}.{ext}").unlink(missing_ok=True)
    return {"out": part["out"] if part else str(spec.parent / "render" / f"{q['stem']}.mp4")}


def job_extract(q):
    """원본에서 a~b 만 잘라 온다. 정확히 자르려고 다시 인코딩하고, 늦게 시작하는 소리는 앞을 무음으로 채운다."""
    a, d, src, tmp = q["a"], q["b"] - q["a"], q["src"], None
    f = frag(src)
    if f:   # 긴 다시보기는 필요한 조각만 작은 파일로 떼어 낸 뒤 자른다
        src = tmp = q["out"] + ".part.mp4"
        a = f.cut(q["a"], q["b"], tmp)
    try:
        cut_out(q, a, d, src)
    finally:
        if tmp:
            os.unlink(tmp)
    return {"out": q["out"], **ffprobe(q["out"])}


def cut_out(q, a, d, src):
    ff("-ss", f"{a:.3f}", "-t", f"{d:.3f}", "-i", src, "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "fast",
       "-crf", "14", "-pix_fmt", "yuv420p", "-r", "60", "-g", "60", "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-b:a", "256k",
       "-movflags", "+faststart", "-t", f"{d:.3f}", q["out"])


def job_draft(q):
    """목소리 분리 → Whisper → 자막 줄. 시각은 소스 기준 초."""
    src = Path(q["src"])
    send({"stage": "목소리 분리 중"})
    vocals, _ = A.ensure_stems(src)
    import torch
    torch.cuda.empty_cache()
    send({"stage": "받아쓰는 중"})
    words = A.transcribe({"cuts": [{"in": a, "out": b} for a, b in q["ranges"]], "glossary": q.get("glossary", [])}, vocals)
    return {"captions": [[{"s": c["s"], "e": c["e"], "text": c["text"]} for c in A.build_captions(words, [(a, b)], {})]
                         for a, b in q["ranges"]]}


def job_proxy(q):
    """크로뮴이 못 트는 파일의 미리보기용 사본. 투명한 영상은 투명을 유지한다(VP9)."""
    src, out = Path(q["src"]), Path(q["out"])
    out.parent.mkdir(parents=True, exist_ok=True)
    alpha = "a" in (ffprobe(src)["pix"] or "").replace("gray", "")
    tmp = out.with_name("_" + out.name)
    ff("-i", src, "-vf", "scale='min(1280,iw)':-2", *(
        ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", "-b:v", "4M", "-c:a", "libopus"] if alpha else
        ["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", "-b:v", "6M", "-c:a", "libopus"]), tmp)
    tmp.replace(out)
    return {"out": str(out)}


def job_effect(q):
    """효과 영상을 배경이 투명한 .mov 로. 이미 투명하면 그대로 옮기고, 배경색은 첫 장면 네 모서리로 알아본다."""
    src, out, info = Path(q["src"]), Path(q["out"]), ffprobe(q["src"])
    if not info["w"]:
        raise RuntimeError("영상 파일이 아니에요")
    if info["pix"] and "a" in info["pix"].replace("gray", ""):
        mode, graph = "alpha", "[0:v]format=yuva444p10le[o]"
    else:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
        im = np.frombuffer(raw, np.uint8).reshape(-1, info["w"], 3) if len(raw) == info["w"] * info["h"] * 3 else np.frombuffer(raw, np.uint8).reshape(-1, info["h"], 3)   # 세워 찍은 영상
        p = min(32, im.shape[0] // 4, im.shape[1] // 4)
        r, g, b = (int(np.median([c[..., k] for c in (im[:p, :p], im[:p, -p:], im[-p:, :p], im[-p:, -p:])])) for k in range(3))
        mode = "black" if max(r, g, b) < 50 else "green" if g > max(r, b) + 30 else "blue" if b > max(r, g) + 30 else None
        if not mode:
            raise RuntimeError("배경색을 알아보지 못했어요. 배경이 초록, 파랑, 검정이거나 투명한 영상을 넣어 주세요")
        if mode == "black":   # 가장 밝은 값을 투명도로 쓰고 색은 그만큼 되돌려 가장자리가 어둡지 않게
            graph = ("[0:v]format=gbrp,split=2[a][b];[a]extractplanes=r+g+b[r][g][bl];[r][g]blend=all_mode=lighten[rg];[rg][bl]blend=all_mode=lighten[mx];"
                     "[mx]curves=all='0/0 0.05/0 1/1'[al];[b]format=gbrap[b2];[b2][al]alphamerge,unpremultiply=inplace=1,format=yuva444p10le[o]")
        else:
            graph = f"[0:v]chromakey=color=0x{r:02X}{g:02X}{b:02X}:similarity=0.18:blend=0.08,despill=type={mode},format=yuva444p10le[o]"
    part = out.with_name("_" + out.name)
    try:
        ff("-i", src, "-filter_complex", graph, "-map", "[o]", "-map", "0:a:0?", "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-c:a", "pcm_s16le", part)
        part.replace(out)
    finally:
        part.unlink(missing_ok=True)
    return {"out": str(out), "mode": mode}


def job_gif(q):
    """움짤을 dur 초가 되도록 반복한 영상으로. 투명하면 ProRes 4444(.mov), 아니면 mp4."""
    from PIL import Image
    src = Path(q["src"])
    im = Image.open(src)
    n, alpha, ms = getattr(im, "n_frames", 1), False, []
    tmp = Path(q["out"]).parent / ("_" + src.stem)
    tmp.mkdir(parents=True, exist_ok=True)
    rows = []
    for i in range(n):
        im.seek(i)
        fr = im.convert("RGBA")
        alpha = alpha or fr.getextrema()[3][0] < 250
        ms.append(max(im.info.get("duration", 100), 20))
        fr.save(tmp / f"{i:04}.png")
        rows.append(f"file '{i:04}.png'\nduration {ms[-1] / 1000:.3f}")
    (tmp / "list.txt").write_text("\n".join(rows + [f"file '{n - 1:04}.png'"]), encoding="utf-8")
    out = Path(q["out"]).with_suffix(".mov" if alpha else ".mp4")
    codec = ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le"] if alpha else ["-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p"]
    ff("-stream_loop", "-1", "-f", "concat", "-i", "list.txt", "-t", f"{q['dur']:.3f}", "-vf", "fps=60,scale=trunc(iw/2)*2:trunc(ih/2)*2", *codec, out, cwd=tmp)   # 그 폴더에서 돌린다: 경로에 % 가 있으면 ffmpeg 가 번호 자리로 읽는다
    for f in tmp.iterdir():
        f.unlink()
    tmp.rmdir()
    return {"out": str(out), "loop": sum(ms) / 1000, **ffprobe(out)}


def job_frames(q):
    """AI 에게 넘길 장면 캡처."""
    outs = []
    for k, t in enumerate(q["times"]):
        out = Path(q["dir"]) / f"{q['name']}_{k + 1}.jpg"
        ff("-ss", f"{t:.3f}", "-i", q["src"], "-frames:v", "1", "-vf", "scale='min(960,iw)':-2", out)
        outs.append(str(out))
    return {"out": outs}


def job_still(q):
    """영상의 한 장면을 원래 크기 그대로 PNG 로."""
    src, t, tmp = q["src"], q["t"], None
    f = frag(src)
    if f:
        src = tmp = q["out"] + ".part.mp4"
        t = f.cut(t, t + 0.5, tmp)
    try:
        ff("-ss", f"{max(t, 0):.3f}", "-i", src, "-frames:v", "1", q["out"])
    finally:
        if tmp:
            os.unlink(tmp)
    if not os.path.exists(q["out"]):
        raise RuntimeError("그 시각의 장면을 찾지 못했어요")
    return {"out": q["out"]}


CUT = {"char": ("isnet-anime", (0.485, 0.456, 0.406)), "thing": ("isnet-general-use", (0.5, 0.5, 0.5))}


def cut_models(name):
    return Path.home() / ".rembg" / "models" / name / f"{name}.onnx", A.ROOT / "_models" / "cutout" / f"{name}.onnx"


def job_cutout(q):
    """누끼. 남길 곳을 알파 PNG(mask)로 만들고, 가장자리에 밴 배경색을 뺀 그림(out)을 준다."""
    import cv2
    import onnxruntime as ort
    from PIL import Image, ImageOps
    name, mean = CUT[q["kind"]]
    model = next((p for p in cut_models(name) if p.exists()), None)
    if not model:
        raise RuntimeError("누끼에 필요한 파일이 없어요. 설정의 일반에서 받아 주세요")
    im = np.asarray(ImageOps.exif_transpose(Image.open(q["src"])).convert("RGBA"))
    rgb, had = im[..., :3], im[..., 3].astype(np.float32) / 255
    h, w = had.shape
    l, t, r, b = q.get("crop") or (0, 0, 0, 0)   # 잘라서 보이는 곳만 넣어야 작은 캐릭터도 잘 딴다
    x0, y0, x1, y1 = int(round(l * w)), int(round(t * h)), int(round((1 - r) * w)), int(round((1 - b) * h))
    x = cv2.resize(rgb[y0:y1, x0:x1], (1024, 1024), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    x = x / max(x.max(), 1e-6) - np.array(mean, np.float32)
    s = ort.InferenceSession(str(model), providers=["CPUExecutionProvider"])
    p = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None]})[0][0, 0]
    p = (p - p.min()) / max(p.max() - p.min(), 1e-6)
    a = np.zeros((h, w), np.float32)
    a[y0:y1, x0:x1] = cv2.resize(p, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LINEAR)
    a *= had
    if (a > 0.5).mean() < 0.0005:
        raise RuntimeError("딸 대상을 찾지 못했어요. 대상이 크게 보이게 자른 뒤 다시 해 주세요")
    sure = (a > 0.95).astype(np.float32)   # 반투명한 가장자리의 색을 가까운 안쪽 색으로 바꾼다
    k = (0, 0), max(min(w, h) / 250, 2)
    den = cv2.GaussianBlur(sure, *k)
    fg = cv2.GaussianBlur(rgb.astype(np.float32) * sure[..., None], *k) / np.maximum(den, 1e-4)[..., None]
    mix = (np.clip((0.95 - a) / 0.5, 0, 1) * (a > 0.02) * (den > 0.01))[..., None]
    out = rgb * (1 - mix) + fg * mix
    Image.fromarray(np.dstack([out.clip(0, 255).astype(np.uint8), im[..., 3]])).save(q["out"])
    Image.fromarray(np.dstack([np.full((h, w, 3), 255, np.uint8), (a * 255).round().astype(np.uint8)])).save(q["mask"])
    return {"out": q["out"], "mask": q["mask"]}


# ------------------------------------------------------------ 추가 기능 받기
def fetch(url, to, before, total):
    """파일 하나를 받는다. before/total 은 전체 진행률 계산용 바이트."""
    import ssl
    import urllib.request
    safe = ssl.create_default_context()   # 새 윈도우는 인증서 목록이 덜 차 있어서 같이 든 목록도 믿는다
    with contextlib.suppress(ImportError):
        from pip._vendor import certifi
        safe.load_verify_locations(certifi.where())
    to.parent.mkdir(parents=True, exist_ok=True)
    part, got, shown = to.with_name(to.name + ".part"), 0, 0
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "AICut"}), timeout=60, context=safe) as r, open(part, "wb") as f:
        size = int(r.headers.get("Content-Length") or 0)
        while block := r.read(1 << 20):
            f.write(block)
            got += len(block)
            if got - shown > 4e6:
                shown = got
                send({"progress": (before + got) / total})
    if size and got != size:
        raise RuntimeError("받다가 끊겼어요. 인터넷을 확인하고 다시 눌러 주세요")
    part.replace(to)


def job_setup_cutout(q):
    size, done = 355e6, 0
    for name, _ in CUT.values():
        send({"stage": "모델 받는 중"})
        to = A.ROOT / "_models" / "cutout" / f"{name}.onnx"
        if not to.exists():
            fetch(f"https://github.com/danielgatis/rembg/releases/download/v0.0.0/{name}.onnx", to, done, size)
        done += to.stat().st_size


def folder_size(path):
    n = 0
    for d, _, files in os.walk(path):
        for f in files:
            with contextlib.suppress(OSError):
                n += os.lstat(os.path.join(d, f)).st_size
    return n


def job_setup_voice(q):
    """자막 초안: 꾸러미(pip) → 모델. 중간에 멈춰도 다음에 이어서 한다."""
    import re
    import shutil
    import threading
    import time
    gpu, kind = q["gpu"], VOICE / ".kind"
    want = "cu128" if gpu else "cpu"
    if not kind.exists() or kind.read_text() != want:
        part = VOICE.with_name("voice.part")
        for d in (VOICE, part):
            shutil.rmtree(d, ignore_errors=True)
        part.mkdir(parents=True)
        need = [x for x in (Path(__file__).parent / ("voice-gpu.txt" if gpu else "voice-cpu.txt")).read_text(encoding="utf-8").split("\n") if x.strip()]
        send({"stage": "프로그램 받는 중"})
        p = subprocess.Popen([sys.executable, "-X", "utf8", "-m", "pip", "install", "--target", str(part), "--no-deps", "--no-cache-dir", "--no-compile", "--no-warn-conflicts",
                              "--disable-pip-version-check", "--no-input", "--progress-bar", "raw", "--extra-index-url", f"https://download.pytorch.org/whl/{want}", *need],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        total, before, now, last = (3.9e9 if gpu else 2.6e8), 0, 0, 0
        for line in p.stdout:
            m = re.match(r"\s*Progress (\d+) of (\d+)", line)
            if m:
                if int(m[1]) < now:
                    before += now
                now = int(m[1])
                if time.time() - last > 0.5:
                    last = time.time()
                    send({"progress": min((before + now) / total, 1) * 0.5})
            else:
                print(line, end="")
                if line.startswith("Installing collected"):
                    send({"stage": "프로그램 푸는 중"})
        if p.wait():
            raise RuntimeError("프로그램을 받지 못했어요. 인터넷과 남은 용량을 확인하고 다시 눌러 주세요")
        for k in range(20):   # 백신이 검사하는 동안에는 이름을 못 바꾼다
            try:
                part.rename(VOICE)
                break
            except PermissionError:
                if k == 19:
                    raise
                time.sleep(1)
        kind.write_text(want)
    if str(VOICE) not in sys.path:
        sys.path.append(str(VOICE))
    send({"stage": "음성 모델 받는 중"})
    models, size, done = A.ROOT / "_models", 3.2e9 if gpu else 1.75e9, threading.Event()

    def watch():
        while not done.wait(1):
            send({"progress": 0.5 + min(folder_size(models) / size, 1) * 0.5})
    threading.Thread(target=watch, daemon=True).start()
    try:
        os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
        os.environ.setdefault("TORCH_HOME", str(models / "torch"))
        os.environ.setdefault("HF_HOME", str(models / "hf"))
        from demucs.pretrained import get_model
        get_model("htdemucs")
        from faster_whisper import download_model
        download_model("large-v3" if gpu else "large-v3-turbo", cache_dir=str(models))
    finally:
        done.set()
    (VOICE / "ready.json").write_text(json.dumps({"kind": want}))


def explain(e):
    if isinstance(e, FileNotFoundError) and getattr(e, "winerror", None) == 2 and not e.filename:   # 프로그램 자체가 없을 때
        return "영상 처리 도구(ffmpeg)를 찾지 못했어요. AICut을 다시 설치해 주세요"
    if isinstance(e, ImportError):
        return "이 기능에 필요한 파일이 없어요. 설정의 일반에서 받아 주세요"
    if type(e).__name__ in ("URLError", "ConnectError", "LocalEntryNotFoundError", "TimeoutError", "ConnectionResetError"):
        return "인터넷에 연결하지 못했어요. 확인하고 다시 해 주세요"
    if isinstance(e, OSError) and e.errno == 28:
        return "저장할 곳의 용량이 모자라요"
    if isinstance(e, RuntimeError) and not str(e).isascii():
        return str(e)
    if isinstance(e, subprocess.CalledProcessError):
        return "영상 처리(ffmpeg)에 실패했어요. 자세한 내용은 로그에 있어요"
    if "out of memory" in str(e).lower():
        return "그래픽카드 메모리가 모자라요. 다른 AI 프로그램을 끄고 다시 해 주세요"
    return f"{type(e).__name__}: {e}"


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    OUT.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    with contextlib.redirect_stdout(sys.stderr):   # 엔진의 print 는 로그로
        if sys.argv[1] == "job":
            try:
                send({"ok": True, "result": globals()["job_" + sys.argv[2]](json.loads(sys.stdin.readline()))})
            except Exception as e:
                traceback.print_exc()
                send({"ok": False, "error": explain(e)})
                sys.exit(1)
            return
        for line in sys.stdin:
            q = json.loads(line)
            try:
                send({"id": q["id"], "ok": True, "result": globals()["cmd_" + q["cmd"]](q)})
            except Exception as e:
                traceback.print_exc()
                send({"id": q["id"], "ok": False, "error": explain(e)})


if __name__ == "__main__":
    main()
