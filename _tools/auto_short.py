r"""구간 json → 완성된 세로 쇼츠 mp4. 자르기·공백 줄이기·자막·ㅋㅋ·확대·효과음·제목까지 자동.

두 단계로 돈다.
  1) plan   : Whisper 받아쓰기 + 웃음 감지 → 컷 경계를 말에 맞추고, 조용한 공백을 줄이고, 자막 초안을 만든다
              → <이름>.plan.json  (여기서 자막 교정·강조·효과를 손본다)
  2) render : plan.json 대로 ffmpeg로 완성본을 뽑는다 → render/<이름>.mp4

사용법 (큰 파일 폴더의 _venv 파이썬으로 실행):
    _venv\Scripts\python.exe auto_short.py plan   <구간.json>
    _venv\Scripts\python.exe auto_short.py render <구간.json>

구간 json (cuts_to_fcpxml.py 와 같은 형식) 에 더 쓸 수 있는 항목 (모두 선택):
    "headline": ["윗줄", "아랫줄"],   # 화면 위쪽 제목. 마지막 줄은 노란색
    "layout": "fill",                 # 세로 화면을 영상으로 채움 (기본은 위아래 검은 여백)
    "title_band": 300,                # fill 일 때 위쪽 제목 띠 높이
    "focus_x": 0.5,                   # 캐릭터를 못 찾을 때 가로 중심 (0=왼쪽, 1=오른쪽)
    "track_x": [0.3, 0.6],            # 캐릭터를 찾을 가로 범위 (방송 채팅창 등은 빼 둔다)
    "mask": [[x0, y0, x1, y1],        # 방송 오버레이 영역 (0~1 비율) → 그 자리 원래 배경으로 덮는다
             {"rect": [...], "t": [a, b]}],   # 원본 a~b초에만 덮기 (유난히 긴 채팅 줄 등)
    "zoom": 1.3,                      # 여백 배치일 때 영상 확대 (양옆을 잘라 세로 공간을 더 씀)
    "punch_focus": [0.5, 0.45],       # 웃음 때 확 당기는 확대의 중심 (영상 안 비율)
    "fonts": {"title": "...", "caption": "...", "laugh": "..."},   # 기본은 전부 Cafe24 Ssurround
    "glossary": ["이름", "도네"],    # 받아쓰기 힌트 (이름·고유명사)

plan.json 에서 손볼 수 있는 것 (시각은 모두 원본 영상 기준 초):
    captions[].text  — 자막 문구. *이렇게* 감싸면 노란색 강조
    laughs[]         — 자동 감지된 웃음 → ㅋㅋ + 확대 + 효과음. 틀린 건 지우면 된다
    zooms[]          — {"s", "e"} 웃음 말고도 확 당길 구간
    sfx[]            — {"at", "name"} 효과음. name 은 _sfx 폴더 파일 이름 (pop, boing, ding, whoosh)
    chat_pops[]      — {"at", "text"} 시청자 채팅 말풍선 (방송 채팅 기록에서 골라 넣는다)
"""
import argparse
import difflib
import json
import os
import re
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(os.environ.get("AICUT_ROOT") or Path(sys.prefix).parent)   # 글꼴·모델이 있는 큰 파일 폴더. 직접 실행하면 _venv 가 들어 있는 폴더
FONT_DIR = ROOT / "_fonts"
W, H = 1080, 1920
SR = 16000
PAD_IN, PAD_OUT = 0.12, 0.3        # 첫 말 앞, 마지막 말 뒤에 남길 여유(초)
SNAP_LIMIT = 1.5                   # 이보다 멀리 떨어진 말에는 경계를 맞추지 않는다
PHRASE_GAP = 0.35                  # 말 사이가 이보다 벌어지면 다른 구절로 본다
GAP_MAX, GAP_KEEP, GAP_QUIET_DB = 1.0, 0.4, 6   # 1초 넘는 공백이 컷 평균보다 6dB 조용하면 0.4초만 남긴다
CAP_MAX_CHARS, CAP_GAP = 12, 0.5   # 자막 한 덩어리 최대 글자 수(공백 제외), 끊을 말 간격(초)
LAUGH_WIN, LAUGH_HOP, LAUGH_TH, LAUGH_MIN = 1.5, 0.25, 0.3, 0.4   # 웃음 감지 창·간격·기준 확률·최소 길이
PUNCH = 0.15                       # 웃음 때 확대 정도 (1.15배)
X264 = ["-preset", "slow", "-crf", "14"]   # 인코딩 화질 (방송 원본의 8Mbps 이상을 유지한다). compose_short.py 도 이걸 쓴다
FONTS = {"title": "Cafe24 Ssurround", "caption": "Cafe24 Ssurround", "laugh": "Cafe24 Ssurround",
         "chat": "Cafe24 Ssurround"}
HALLUCINATION = re.compile(r"다음 영상에서 만나요|시청해\s?주셔서 감사|구독과 좋아요|한글자막|자막 제공|MBC 뉴스")
WHITE, YELLOW, PINK = "&HFFFFFF&", "&H00D4FF&", "&HB56FFF&"   # ASS 색은 BGR 순서
SFX = {   # 저작권 걱정 없게 ffmpeg로 합성한 기본 효과음. 같은 이름 파일로 바꿔 끼우면 그걸 쓴다
    "pop": "aevalsrc='0.8*sin(2*PI*(900*t-2500*t*t))*exp(-28*t)':s=48000:d=0.18",
    "boing": "aevalsrc='0.6*sin(2*PI*300*t-6.7*cos(2*PI*12*t))*exp(-3.5*t)':s=48000:d=0.7",
    "ding": "aevalsrc='0.5*sin(2*PI*1568*t)*exp(-5*t)+0.25*sin(2*PI*3136*t)*exp(-7*t)':s=48000:d=1.0",
    "whoosh": "anoisesrc=d=0.45:c=pink:a=0.6:r=48000,bandpass=f=1500:w=1200,"
              "afade=t=in:d=0.2,afade=t=out:st=0.2:d=0.25",
}


_FONT_FILES = {}


def font_names(font):
    """글꼴 파일 안에 적힌 이름들 → [(이름 종류, 언어, 이름)]. 4 = 전체 이름, 1 = 묶음 이름, 6 = 영문 이름."""
    return [(r.nameID, r.langID, r.toUnicode().strip()) for r in font["name"].names if r.platformID == 3 and r.nameID in (1, 4, 6)]


def find_font(name):
    """글꼴 이름 → 파일 (없으면 None). 전체 이름이 맞는 파일을 먼저 고른다."""
    from fontTools.ttLib import TTFont
    if FONT_DIR not in _FONT_FILES:
        found = {}
        for f in sorted(FONT_DIR.iterdir()) if FONT_DIR.is_dir() else ():
            if f.suffix.lower() in (".ttf", ".otf"):
                try:
                    with TTFont(str(f), lazy=True) as t:
                        for kind, _, n in font_names(t):
                            old = found.get(n.lower())
                            if not old or kind != 1 and old[0] == 1:
                                found[n.lower()] = kind, f
                except Exception:
                    pass   # 못 읽는 글꼴은 없는 것으로 친다
        _FONT_FILES[FONT_DIR] = found
    hit = _FONT_FILES[FONT_DIR].get(name.lower())
    return hit and hit[1]


def filter_arg(text):
    """ffmpeg 필터 안에 넣을 파일 이름. 쉼표·따옴표·대괄호·드라이브 콜론이 필터 문법으로 읽히지 않게 한다 (없으면 그대로)."""
    return re.sub(r"([\\'\[\],;])", r"\\\1", re.sub(r"([\\':])", r"\\\1", str(text)))


def fonts_arg(base):
    """글꼴 폴더를 필터에 넣을 모양으로. 작업 폴더와 드라이브가 다르면 상대 경로가 없어서 전체 경로를 쓴다."""
    try:
        path = os.path.relpath(FONT_DIR, base)
    except ValueError:
        path = FONT_DIR
    return filter_arg(Path(path).as_posix())


def device():
    """엔비디아 그래픽카드가 있으면 cuda, 없으면 cpu (느리지만 된다)."""
    import torch
    return "cuda" if torch.cuda.is_available() else "cpu"


def load_cfg(path):
    path = Path(path).resolve()
    cfg = json.loads(path.read_text(encoding="utf-8"))
    cfg["_dir"], cfg["_stem"] = path.parent, path.stem
    cfg["_src"] = (path.parent / cfg["source"]).resolve()
    return cfg


def plan_path(cfg):
    return cfg["_dir"] / f'{cfg["_stem"]}.plan.json'


def probe(src):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,r_frame_rate", "-of", "json", str(src)],
        capture_output=True, text=True, encoding="utf-8", check=True).stdout
    v = json.loads(out)["streams"][0]
    return v["width"], v["height"], Fraction(v["r_frame_rate"])


def load_audio(src, start, end):
    import numpy as np
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", str(src),
         "-vn", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


# ---------------------------------------------------------------- 목소리 분리

def ensure_stems(src):
    """Demucs(htdemucs)로 원본을 목소리 / 음악으로 나눠 원본 옆에 저장 (한 번만). 구간 파일(수 분)용.
    방송은 배경음악이 계속 깔려 있어서, 말 시작·끝과 받아쓰기는 목소리 트랙으로 봐야 정확하다."""
    vocals, music = src.with_name(src.stem + ".vocals.wav"), src.with_name(src.stem + ".music.wav")
    if vocals.exists() and music.exists():
        return vocals, music
    import numpy as np
    import torch
    os.environ.setdefault("TORCH_HOME", str(ROOT / "_models" / "torch"))
    from demucs.apply import apply_model
    from demucs.pretrained import get_model
    model = get_model("htdemucs").to(device()).eval()
    sr = model.samplerate
    # aresample=async=1:first_pts=0 — 오디오가 영상보다 늦게 시작하는 파일(방송 다시보기 구간 다운로드에서 생긴다)은
    # 앞을 무음으로 채워서 분리 트랙의 시각이 영상 시각과 같게 한다 (안 하면 받아쓰기·자막 정렬·컷 경계 점검이 전부 그만큼 어긋난다)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-vn", "-af", "aresample=async=1:first_pts=0",
                          "-ac", "2", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    wav = torch.from_numpy(np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy())
    ref = wav.mean(0)
    mean, std = ref.mean(), ref.std()
    with torch.no_grad():
        stems = apply_model(model, ((wav - mean) / std)[None].to(device()), split=True, overlap=0.25,
                            progress=False)[0].cpu() * std + mean
    k = model.sources.index("vocals")
    for path, audio in ((vocals, stems[k]), (music, stems.sum(0) - stems[k])):
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(sr), "-ac", "2", "-i", "-",
                        str(path)], input=audio.T.contiguous().numpy().tobytes(), check=True)
    return vocals, music


def cut_at_quiet(vocals, start, end, limit=0.4):
    """컷 경계를 목소리 트랙이 조용한 지점으로 옮긴다. 말 첫소리·끝소리가 뭉개지지 않게
    시작은 뒤로 0.12초, 끝은 앞으로 0.12초가 조용해야 통과. 시작은 앞쪽, 끝은 뒤쪽을 먼저 찾는다.
    그런 지점이 없으면(말이 붙어 있으면) 경고를 찍는다 → 앞/뒤 대사까지 포함하도록 컷을 넓힐 것."""
    import numpy as np
    a = max(0.0, start - limit - 0.1)
    x = load_audio(vocals, a, end + limit + 0.1)
    hop = SR // 100   # 10ms
    db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + hop] ** 2)) + 1e-9)
                   for i in range(0, len(x) - hop, hop)])
    if not len(db):
        return start, end
    quiet = db < max(np.percentile(db, 95) - 30, -50)

    def ok(t, pre, post):   # 자르는 지점 앞 pre, 뒤 post (10ms 단위)가 조용해야 한다
        i = int(round((t - a) * 100))
        return i - pre >= 0 and i + post <= len(quiet) and quiet[i - pre:i + post].all()

    def find(t, is_start):
        pre, post = (5, 12) if is_start else (12, 5)
        for d in np.arange(0, limit + 1e-6, 0.01):
            for c in ((t - d, t + d) if is_start else (t + d, t - d)):
                if ok(c, pre, post):
                    return round(float(c), 3)
        # 조용한 틈이 없으면(말이 붙어 있으면) 소리가 가장 작은 지점에서 자르고 경고한다
        i0 = max(int(round((t - limit - a) * 100)), 0)
        i1 = min(int(round((t + limit - a) * 100)), len(db) - 1)
        if i1 <= i0:
            return t
        c = round(a + (i0 + int(np.argmin(db[i0:i1 + 1]))) / 100, 3)
        print(f"  ⚠ {'시작' if is_start else '끝'} {t:.2f}: 말이 붙어 있어 깔끔하게 못 자름 ({c:.2f}) "
              "→ 앞/뒤 대사까지 포함하도록 컷을 넓힐 것")
        return c

    return find(start, True), find(end, False)


# ---------------------------------------------------------------- plan: 받아쓰기

def load_whisper():
    places = [Path(sys.executable).parent.parent / "Lib" / "site-packages", *map(Path, sys.path)]
    nvidia = next((p / "nvidia" for p in places if (p / "nvidia").is_dir()), places[0] / "nvidia")
    for sub in ("cublas", "cudnn", "cuda_nvrtc"):
        bin_dir = nvidia / sub / "bin"
        if bin_dir.exists():
            os.add_dll_directory(str(bin_dir))
            os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ["PATH"]
    os.environ.setdefault("HF_HOME", str(ROOT / "_models" / "hf"))
    from faster_whisper import WhisperModel
    import torch
    if device() == "cpu":   # 그래픽카드가 없으면 가벼운 모델로
        return WhisperModel("large-v3-turbo", device="cpu", compute_type="int8", download_root=str(ROOT / "_models"))
    small = torch.cuda.get_device_properties(0).total_memory < 6e9   # 메모리가 작은 카드는 절반만 쓰게
    return WhisperModel("large-v3", device="cuda", compute_type="int8_float16" if small else "float16",
                        download_root=str(ROOT / "_models"))


def whisper_words(model, audio, offset, prompt):
    """16kHz 오디오 배열 → 단어 [{s, e, w}] (offset 만큼 시각을 민다)."""
    segs, _ = model.transcribe(audio, language="ko", word_timestamps=True,
                               condition_on_previous_text=False, initial_prompt=prompt)
    words = []
    for s in segs:
        if HALLUCINATION.search(s.text) or (s.no_speech_prob > 0.6 and s.avg_logprob < -0.8):
            continue   # 음악만 나오는 구간에서 Whisper가 지어내는 문장
        for w in s.words:
            if w.word.strip():
                words.append({"s": round(offset + w.start, 3), "e": round(offset + w.end, 3), "w": w.word.strip()})
    return words


def transcribe(cfg, audio_src):
    # 원본 전체에 clip_timestamps 를 주면 단어 시각이 실행마다 수 초씩 흔들린다 → 컷 주변 오디오만 잘라서 받아쓴다
    # audio_src 는 목소리 트랙 (배경음악이 빠져서 시각이 정확하고 가짜 문장이 덜 나온다)
    windows = sorted([max(0.0, c["in"] - 2.0), c["out"] + 2.0] for c in cfg["cuts"])
    merged = [windows[0]]
    for a, b in windows[1:]:
        if a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    model = load_whisper()
    prompt = ", ".join(cfg.get("glossary", [])) or None
    words = []
    for a, b in merged:
        words += whisper_words(model, load_audio(audio_src, a, b), a, prompt)
    return sorted(words, key=lambda w: w["s"])


# ---------------------------------------------------------------- plan: 컷 다듬기

def phrases(words):
    """말 사이 간격과 문장부호로 단어를 구절로 묶는다: [(시작, 끝), ...]"""
    out = []
    for w in words:
        if out and w["s"] - out[-1][1] <= PHRASE_GAP and out[-1][2][-1] not in ".?!":
            out[-1][1], out[-1][2] = w["e"], w["w"]
        else:
            out.append([w["s"], w["e"], w["w"]])
    return [(s, e) for s, e, _ in out]


def snap(cut, phr, words):
    """컷 경계를 말 경계에 맞춘다.
    경계가 구절 머리 근처면 구절째 넣고, 꼬리 근처(다음 문장 첫마디 등)면 구절째 빼고, 가운데면 단어 경계에서 자른다."""
    a, b = cut["in"], cut["out"]
    start, end = a, b

    inside = [p for p in phr if p[0] < a < p[1]]
    if not inside:
        nxt = [p for p in phr if p[0] >= a]
        if nxt and nxt[0][0] - a < SNAP_LIMIT:
            start = nxt[0][0] - PAD_IN
    else:
        ps, pe = inside[0]
        nxt = [p for p in phr if p[0] >= pe]
        if a - ps <= 0.6:
            start = ps - PAD_IN
        elif pe - a <= min(1.0, (pe - ps) / 2) and nxt and nxt[0][0] - a < SNAP_LIMIT:
            start = nxt[0][0] - PAD_IN
        else:
            start = next(w["s"] for w in words if w["e"] > a) - PAD_IN

    inside = [p for p in phr if p[0] < b < p[1]]
    if not inside:
        prev = [p for p in phr if p[1] <= b]
        if prev and b - prev[-1][1] < SNAP_LIMIT:
            end = prev[-1][1] + PAD_OUT
    else:
        ps, pe = inside[0]
        prev = [p for p in phr if p[1] <= ps and p[1] > start]
        if pe - b <= 0.6:
            end = pe + PAD_OUT
        elif b - ps <= min(1.0, (pe - ps) / 2) and prev:
            end = prev[-1][1] + PAD_OUT
        else:
            end = [w["e"] for w in words if w["s"] < b][-1] + PAD_OUT
    return round(start, 3), round(end, 3)


def trim_gaps(src, start, end, words):
    """말 사이 1초 넘는 공백 중 조용한 것만 줄인다 (웃음·리액션처럼 소리가 있으면 둔다)."""
    import numpy as np
    x = load_audio(src, start, end)

    def db(a, b):
        seg = x[int((a - start) * SR):int((b - start) * SR)]
        return 20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-9) if seg.size else -120.0

    ref = db(start, end)
    inside = [w for w in words if w["s"] >= start - 0.05 and w["e"] <= end + 0.05]
    pieces, pos, removed = [], start, 0.0
    for w0, w1 in zip(inside, inside[1:]):
        g0, g1 = w0["e"], w1["s"]
        if g1 - g0 > GAP_MAX and db(g0 + 0.1, g1 - 0.1) < ref - GAP_QUIET_DB:
            pieces.append((round(pos, 3), round(g0 + GAP_KEEP / 2, 3)))
            pos = g1 - GAP_KEEP / 2
            removed += g1 - g0 - GAP_KEEP
    pieces.append((round(pos, 3), round(end, 3)))
    return pieces, removed


# ---------------------------------------------------------------- plan: 웃음 감지

def laugh_model():
    import torch
    from transformers import ASTFeatureExtractor, ASTForAudioClassification
    name, cache = "MIT/ast-finetuned-audioset-10-10-0.4593", str(ROOT / "_models" / "hf")
    fe = ASTFeatureExtractor.from_pretrained(name, cache_dir=cache)
    model = ASTForAudioClassification.from_pretrained(name, cache_dir=cache).to("cuda").eval()
    ids = [i for i, label in model.config.id2label.items()
           if re.search(r"laugh|giggle|snicker|chuckle", label, re.I)]
    return torch, fe, model, ids


def laugh_probs(x, lm):
    """16kHz 오디오 → LAUGH_HOP 간격마다 웃음 확률 (AudioSet 웃음 계열 클래스 중 최대)."""
    torch, fe, model, ids = lm
    win, hop = int(LAUGH_WIN * SR), int(LAUGH_HOP * SR)
    starts = list(range(0, max(len(x) - win, 0) + 1, hop)) or [0]
    probs = []
    for i in range(0, len(starts), 32):
        batch = [x[s:s + win] for s in starts[i:i + 32]]
        feats = fe(batch, sampling_rate=SR, return_tensors="pt").input_values.to("cuda")
        with torch.no_grad():
            probs += torch.sigmoid(model(feats).logits)[:, ids].max(dim=1).values.cpu().tolist()
    centers = [s / SR + LAUGH_WIN / 2 for s in starts]
    return centers, probs


def group_laughs(centers, probs, offset):
    events, cur = [], None
    for c, p in zip(centers, probs):
        t0, t1 = offset + c - LAUGH_HOP / 2, offset + c + LAUGH_HOP / 2
        if p < LAUGH_TH:
            cur = None
        elif cur and t0 <= cur["e"] + 0.05:
            cur["e"], cur["p"] = t1, max(cur["p"], p)
        else:
            cur = {"s": t0, "e": t1, "p": p}
            events.append(cur)
    return [{"s": round(e["s"], 2), "e": round(e["e"], 2), "p": round(e["p"], 2)}
            for e in events if e["e"] - e["s"] >= LAUGH_MIN]


def detect_laughs(src, pieces):
    lm = laugh_model()
    events = []
    for a, b in pieces:
        centers, probs = laugh_probs(load_audio(src, a, b), lm)
        events += group_laughs(centers, probs, a)
    return events


# ---------------------------------------------------------------- plan: 자막 초안

def clean_text(text, fix):
    for wrong, right in fix.items():
        text = text.replace(wrong, right)
    text = re.sub(r"\.{2,}|…", "", text)
    return re.sub(r"[.,]+$", "", text).strip()


def build_captions(words, pieces, fix):
    def kept(w):
        mid = (w["s"] + w["e"]) / 2
        return any(a - 0.05 <= mid <= b + 0.05 for a, b in pieces)

    groups, cur = [], []
    for w in filter(kept, words):
        if cur:
            length = sum(len(x["w"]) for x in cur) + len(w["w"])
            if (length > CAP_MAX_CHARS or w["s"] - cur[-1]["e"] > CAP_GAP
                    or cur[-1]["w"][-1] in ".?!"):
                groups.append(cur)
                cur = []
        cur.append(w)
    if cur:
        groups.append(cur)

    caps = []
    for i, g in enumerate(groups):
        nxt = groups[i + 1][0]["s"] if i + 1 < len(groups) else g[-1]["e"] + 0.2
        text = clean_text(" ".join(w["w"] for w in g), fix)
        if text:
            caps.append({"s": g[0]["s"], "e": round(min(g[-1]["e"] + 0.2, nxt), 3), "text": text,
                         "words": " ".join(f'{w["w"]}@{w["s"]:.2f}' for w in g)})
    return caps


def plan(cfg):
    vocals, _ = ensure_stems(cfg["_src"])
    words = transcribe(cfg, vocals)
    phr = phrases(words)
    segments, all_pieces, before = [], [], 0.0
    for i, cut in enumerate(cfg["cuts"], 1):
        before += cut["out"] - cut["in"]
        start, end = cut_at_quiet(vocals, *snap(cut, phr, words))
        pieces, removed = trim_gaps(cfg["_src"], start, end, words)
        print(f"컷{i} {cut['in']:.2f}-{cut['out']:.2f} → {start:.2f}-{end:.2f}, 공백 {removed:.1f}초 줄임")
        for a, b in pieces:
            segments.append({"cut": i, "memo": cut.get("memo", ""), "in": a, "out": b})
            all_pieces.append((a, b))
    caps = build_captions(words, all_pieces, cfg.get("fix", {}))
    laughs = detect_laughs(cfg["_src"], all_pieces)
    after = sum(s["out"] - s["in"] for s in segments)
    plan_path(cfg).write_text(json.dumps(
        {"source": str(cfg["_src"]), "segments": segments, "captions": caps,
         "laughs": laughs, "zooms": [], "sfx": [], "chat_pops": []},
        ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"plan: {plan_path(cfg)}")
    print(f"길이 {before:.1f}초 → {after:.1f}초 (컷 {len(cfg['cuts'])}개 → 조각 {len(segments)}개), "
          f"웃음 {len(laughs)}번")
    for c in caps:
        print(f"  {c['s']:7.2f}  {c['text']}")
    for l in laughs:
        print(f"  {l['s']:7.2f}  ㅋㅋ ({l['e'] - l['s']:.1f}초, 확률 {l['p']})")


# ---------------------------------------------------------------- render

def ass_time(t):
    cs = round(t * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02}:{cs // 100 % 60:02}.{cs % 100:02}"


def ass_escape(text):
    return text.replace("\\", "").replace("{", "(").replace("}", ")")


_EMPTY_GLYPHS = None


def _fill_missing_glyphs(text):
    """Cafe24 Ssurround 에 모양이 비어 있는 글자(예: '킼')만 Black Han Sans 로 그린다."""
    global _EMPTY_GLYPHS
    if _EMPTY_GLYPHS is None:
        _EMPTY_GLYPHS = set()
        try:
            from fontTools.ttLib import TTFont
            f = TTFont(str(FONT_DIR / "Cafe24Ssurround.ttf"))
            glyf = f["glyf"]
            for cp, name in f.getBestCmap().items():
                if 0xAC00 <= cp <= 0xD7A3 and glyf[name].numberOfContours == 0:
                    _EMPTY_GLYPHS.add(chr(cp))
        except Exception:
            pass
    return "".join(f"{{\\fnBlack Han Sans}}{ch}{{\\fn}}" if ch in _EMPTY_GLYPHS else ch for ch in text)


def styled(text):
    """*강조* → 노란색."""
    return re.sub(r"\*(.+?)\*", lambda m: f"{{\\c{YELLOW}}}{m.group(1)}{{\\c{WHITE}}}",
                  _fill_missing_glyphs(ass_escape(text)))


def to_output(segs, offsets, s, e):
    """원본 시각 [s, e] → 완성본 시각 구간들 (잘려나간 부분은 빠진다)."""
    out = []
    for (a, b), off in zip(segs, offsets):
        s2, e2 = max(s, a), min(e, b)
        if e2 - s2 > 0.1:
            out.append((off + s2 - a, off + e2 - a))
    return out


def to_output_point(segs, offsets, t):
    for (a, b), off in zip(segs, offsets):
        if a <= t <= b:
            return off + t - a
    return None


LAUGH_SPOTS = [(0.80, 0.22, -8), (0.20, 0.28, 7), (0.74, 0.66, 6), (0.24, 0.62, -6)]
CHAT_SPOTS = [(0.24, 0.20), (0.76, 0.30), (0.26, 0.42), (0.74, 0.52)]   # 채팅 말풍선 자리 (영상 안 비율)
CHAT_SHOW = 1.8                                                          # 말풍선 하나가 떠 있는 시간(초)


def build_ass(cfg, captions, laughs, chats, total, top, vh, title_y, caption_y):
    f = {**FONTS, **cfg.get("fonts", {})}
    head = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}",
        "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour,"
        " Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline,"
        " Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Title,{f['title']},104,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,"
        "0,0,0,0,100,100,0,0,1,8,0,2,40,40,0,1",
        f"Style: Caption,{f['caption']},84,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,"
        "0,0,0,0,100,100,0,0,1,7,3,8,40,40,0,1",
        f"Style: Laugh,{f['laugh']},120,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,"
        "0,0,0,0,100,100,0,0,1,7,0,5,0,0,0,1",
        f"Style: Chat,{f['chat']},50,&H00FFFFFF,&H000000FF,&H50000000,&H00000000,"
        "0,0,0,0,100,100,0,0,3,14,0,5,0,0,0,1",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    lines = []
    if cfg.get("headline"):
        parts = [ass_escape(h) for h in cfg["headline"]]
        if len(parts) > 1:
            parts[-1] = f"{{\\c{YELLOW}}}{parts[-1]}"
        lines.append(f"Dialogue: 0,{ass_time(0)},{ass_time(total)},Title,,0,0,0,,"
                     f"{{\\an2\\pos({W // 2},{title_y})}}" + "\\N".join(parts))
    pop_in = "\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)"
    for s, e, text in captions:
        lines.append(f"Dialogue: 1,{ass_time(s)},{ass_time(e)},Caption,,0,0,0,,"
                     f"{{\\an8\\pos({W // 2},{caption_y}){pop_in}}}{styled(text)}")
    for i, (s, text) in enumerate(chats):
        fx, fy = CHAT_SPOTS[i % len(CHAT_SPOTS)]
        y = round(top + vh * fy)
        # 왼쪽 자리는 왼쪽 끝에, 오른쪽 자리는 오른쪽 끝에 붙여서 긴 채팅도 화면 안에 들어오게 한다
        an, x, dx = (4, 40, -60) if fx < 0.5 else (6, W - 40, 60)
        tags = f"\\an{an}\\move({x + dx},{y},{x},{y},0,120)\\fad(80,200)"
        lines.append(f"Dialogue: 3,{ass_time(s)},{ass_time(min(s + CHAT_SHOW, total))},Chat,,0,0,0,,"
                     f"{{{tags}}}{ass_escape(text)}")
    for i, (s, e) in enumerate(laughs):
        fx, fy, rot = LAUGH_SPOTS[i % len(LAUGH_SPOTS)]
        n = min(8, max(3, round((e - s) * 4) + 2))
        color = (YELLOW, PINK)[i % 2]
        half = n * 110 / 2 + 30   # 글자가 화면 밖으로 나가지 않게
        x = round(min(max(W * fx, half), W - half))
        tags = (f"\\an5\\pos({x},{round(top + vh * fy)})\\frz{rot}\\c{color}"
                "\\fscx40\\fscy40\\t(0,120,\\fscx120\\fscy120)\\t(120,220,\\fscx100\\fscy100)")
        lines.append(f"Dialogue: 2,{ass_time(s)},{ass_time(max(e, s + 0.8))},Laugh,,0,0,0,,"
                     f"{{{tags}}}" + "ㅋ" * n)
    return "\n".join(head + lines) + "\n"


def punch_expr(windows):
    """확대 구간들 → zoompan 확대 배율 식 (0.12초 만에 당기고 0.18초 만에 풀린다)."""
    if not windows:
        return "1"
    expr = None
    for a, b in windows:
        term = f"max(0,min(min(1,(it-{a:.3f})/0.12),({b:.3f}-it)/0.18))"
        expr = term if expr is None else f"max({expr},{term})"
    return f"1+{PUNCH}*{expr}"


def merge(windows, gap=0.0):
    out = []
    for a, b in sorted(windows):
        if out and a <= out[-1][1] + gap:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def sfx_file(name):
    d = ROOT / "_sfx"
    d.mkdir(exist_ok=True)
    found = sorted(p for p in d.iterdir() if p.stem == name)
    if found:
        return found[0]
    if name not in SFX:
        raise SystemExit(f"효과음 '{name}' 이 _sfx 폴더에 없다")
    f = d / f"{name}.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", SFX[name],
                    "-ac", "2", "-ar", "48000", str(f)], check=True)
    return f


def norm(text):
    return re.sub(r"[^0-9A-Za-z가-힣ㄱ-ㅎ]", "", text)


def retime(captions, words):
    """교정한 자막 문장을 완성본 오디오의 단어 시각에 맞춘다. 못 찾은 자막은 원래 시각을 둔다.
    captions: [(s, e, text)] 완성본 시각. words: 완성본 오디오 받아쓰기."""
    chars, owner = "", []
    for i, w in enumerate(words):
        t = norm(w["w"])
        chars += t
        owner += [i] * len(t)
    out, pos = [], 0
    for s, e, text in captions:
        c = norm(text.replace("*", ""))
        # 원래 시각 ±3초 안의 단어들에서만 찾는다
        near = [k for k in range(pos, len(chars)) if s - 3 <= words[owner[k]]["s"] <= e + 3]
        found = None
        if c and near:
            lo, hi = near[0], near[-1] + 1
            blocks = [b for b in difflib.SequenceMatcher(None, c, chars[lo:hi], autojunk=False)
                      .get_matching_blocks() if b.size]
            if sum(b.size for b in blocks) >= max(2, 0.6 * len(c)):
                i0, i1 = lo + blocks[0].b, lo + blocks[-1].b + blocks[-1].size - 1
                found = (words[owner[i0]]["s"], words[owner[i1]]["e"])
                pos = i1 + 1
        out.append([*(found or (s, e)), text, found is not None])
    for k, cur in enumerate(out):   # 최소 0.7초는 보이게, 다음 자막과는 겹치지 않게
        nxt = out[k + 1][0] if k + 1 < len(out) else cur[1] + 1
        cur[1] = min(max(cur[1] + 0.2, cur[0] + 0.7), max(nxt, cur[0] + 0.3))
    return out


def clean_plate(src, a, b, rect, size, out, n=90, feather=48):
    """방송 오버레이(채팅창·후원 알림) 자리의 배경만 남긴 이미지.
    앞뒤 30초 프레임 중 그 영역에 글자가 가장 적은(윤곽선이 가장 적은) 25%의 픽셀별 중앙값 —
    한참 머무는 채팅 줄도 지워진다. 배경 밝기가 다른 프레임(다른 장면)은 빼고,
    화면 안쪽 경계는 알파를 서서히 줘서 이음새가 안 보이게 한다."""
    import numpy as np
    x0, y0, x1, y1 = rect
    w, h = x1 - x0, y1 - y0
    lo, hi = max(0.0, a - 30), b + 30
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{lo:.3f}", "-t", f"{hi - lo:.3f}", "-i", str(src),
         "-vf", f"fps={n / (hi - lo):.5f},crop={w}:{h}:{x0}:{y0}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)
    times = lo + (np.arange(len(frames)) + 0.5) * (hi - lo) / len(frames)
    lum = frames.reshape(len(frames), -1).mean(axis=1)
    inside = lum[(times >= a) & (times <= b)]
    ref = np.median(inside if len(inside) else lum)
    same = np.flatnonzero(np.abs(lum - ref) <= 0.12 * max(ref, 1.0))
    edges = np.array([np.abs(np.diff(frames[k].mean(axis=2), axis=1)).mean() for k in same])
    keep = frames[same[edges <= np.percentile(edges, 25)]]
    plate = np.empty((h, w, 3), np.uint8)
    for r in range(0, h, 90):   # 메모리 아끼려고 줄 묶음으로
        plate[r:r + 90] = np.median(keep[:, r:r + 90], axis=0)
    alpha = np.full((h, w), 255.0)
    f = max(int(feather), 1)
    ramp = np.linspace(0, 255, f)
    if x0 > 0:
        alpha[:, :f] = np.minimum(alpha[:, :f], ramp[None, :])
    if x1 < size[0]:
        alpha[:, -f:] = np.minimum(alpha[:, -f:], ramp[::-1][None, :])
    if y0 > 0:
        alpha[:f, :] = np.minimum(alpha[:f, :], ramp[:, None])
    if y1 < size[1]:
        alpha[-f:, :] = np.minimum(alpha[-f:, :], ramp[::-1][:, None])
    rgba = np.dstack([plate, alpha.astype(np.uint8)])
    out.parent.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}",
                    "-i", "-", str(out)], input=rgba.tobytes(), check=True)
    return out


def subject_x(src, a, b, track):
    """구간에서 움직임이 몰린 가로 위치(0~1) = 캐릭터 중심. 방송 채팅창·알림은 track 범위 밖으로 빼 둔다."""
    import numpy as np
    n = 16
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(src),
         "-vf", f"fps={n / (b - a):.4f},scale=192:108,format=gray", "-f", "rawvideo", "-"],
        capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, 108, 192).astype(np.float32)
    if len(frames) < 3:
        return None
    x0, x1 = int(track[0] * 192), int(track[1] * 192)
    col = frames.std(axis=0)[5:103, x0:x1].sum(axis=0)
    col = np.maximum(col - np.median(col), 0)
    if col.sum() < 1e-3:
        return None
    return float((np.arange(x0, x1) * col).sum() / col.sum() / 192)


def final_vocals(vocals, segs):
    """완성본과 같은 순서로 이어 붙인 목소리 (16kHz)."""
    import numpy as np
    return np.concatenate([load_audio(vocals, a, b) for a, b in segs])


def align_captions(captions, voice, tolerance=2.0):
    """교정한 자막 문장을 완성본 목소리에 강제 정렬한다 (torchaudio MMS_FA + uroman 로마자).
    Whisper 시각은 음악이 깔리면 수 초씩 틀린다 — 문장을 이미 알고 있으니 '이 문장들이 어디 있나'만 찾는다.
    전체 자막을 순서대로 한 번에 정렬해서 같은 말이 반복돼도 헷갈리지 않고,
    자막 사이사이에 * (아무 소리)를 둬서 자막에 없는 말·노래가 섞여도 된다.
    예상 시각에서 tolerance 초 넘게 벗어나면 정렬 실패로 보고 예상 시각을 쓴다.
    captions: [(s, e, text)] 완성본 시각 → [(s, e, text, 정렬됐는지)]"""
    import torch
    import torchaudio
    import uroman
    os.environ.setdefault("TORCH_HOME", str(ROOT / "_models" / "torch"))
    bundle = torchaudio.pipelines.MMS_FA
    model = bundle.get_model(with_star=True).to("cuda").eval()
    dictionary = bundle.get_dict(star="*")
    rom = uroman.Uroman()
    per_cap = []
    for _, _, text in captions:
        words = [re.sub(r"[^a-z']", "", w) for w in rom.romanize_string(text.replace("*", "")).lower().split()]
        per_cap.append([w for w in words if w and all(c in dictionary for c in w)])
    transcript = ["*"]
    for words in per_cap:
        transcript += words + ["*"]
    tokens = [dictionary[c] for w in transcript for c in w]
    wav = torch.from_numpy(voice.copy()).unsqueeze(0).to("cuda")
    with torch.inference_mode():
        emission, _ = model(wav)
        aligned, scores = torchaudio.functional.forced_align(
            emission, torch.tensor([tokens], dtype=torch.int32, device="cuda"), blank=0)
    spans = torchaudio.functional.merge_tokens(aligned[0], scores[0].exp())
    ratio = wav.size(1) / emission.size(1) / SR
    out, k = [], 1   # spans[0] = 맨 앞 *
    for (s, e, text), words in zip(captions, per_cap):
        n = sum(len(w) for w in words)
        body = spans[k:k + n]
        k += n + 1   # 자막 글자들 + 뒤따르는 *
        if not body:
            out.append((s, e, text, False))
            continue
        s2, e2 = body[0].start * ratio, body[-1].end * ratio
        ok = abs(s2 - s) <= tolerance and e2 > s2
        out.append((s2, e2, text, True) if ok else (s, e, text, False))
    for k in range(len(out)):   # 최소 0.7초는 보이게, 다음 자막과 겹치지 않게
        s, e, t, ok = out[k]
        nxt = out[k + 1][0] if k + 1 < len(out) else e + 1
        out[k] = (s, min(max(e + 0.15, s + 0.7), max(nxt, s + 0.3)), t, ok)
    return out


def join_check(voice, offsets):
    """컷 이음매 앞뒤 30ms 에 목소리가 나고 있으면 = 말이 잘렸을 가능성."""
    import numpy as np
    hop = SR // 100
    db = np.array([20 * np.log10(np.sqrt(np.mean(voice[i:i + hop] ** 2)) + 1e-9)
                   for i in range(0, len(voice) - hop, hop)])
    thr = max(np.percentile(db, 95) - 30, -50)
    bad = []
    for off in offsets[1:]:
        i = int(off * 100)
        if (db[max(i - 3, 0):i] >= thr).any() or (db[i:i + 3] >= thr).any():
            bad.append(off)
    return bad


def snap_onsets(captions, audio):
    """Whisper 는 단어 시작을 실제보다 일찍 잡는다 → 자막 시작을 목소리가 실제로 나기 시작하는 순간에 맞춘다."""
    import numpy as np
    hop = SR // 100
    db = np.array([20 * np.log10(np.sqrt(np.mean(audio[i:i + hop] ** 2)) + 1e-9)
                   for i in range(0, len(audio) - hop, hop)])
    voiced = db >= max(np.percentile(db, 95) - 30, -50)
    out, prev_end = [], 0.0
    for s, e, text in captions:
        i0, i1 = max(int((s - 0.15) * 100), 0), min(int((s + 1.2) * 100), len(voiced) - 5)
        onset = next((k for k in range(i0, i1) if voiced[k:k + 5].all()), None)
        s2 = max(onset / 100 - 0.05 if onset is not None else s, prev_end)
        e2 = max(e, s2 + 0.7)
        out.append((s2, e2, text))
        prev_end = s2 + 0.3
    for k in range(len(out) - 1):   # 다음 자막과 겹치지 않게
        s, e, t = out[k]
        out[k] = (s, min(e, out[k + 1][0]), t)
    return out


def render(cfg):
    p = json.loads(plan_path(cfg).read_text(encoding="utf-8"))
    src = Path(p["source"])
    sw, sh, fps = probe(src)
    vocals, _ = ensure_stems(src)
    segs = []
    for s in p["segments"]:   # 손으로 고친 경계도 말 한가운데면 조용한 지점으로 옮긴다
        a, b = cut_at_quiet(vocals, s["in"], s["out"])
        if (a, b) != (s["in"], s["out"]):
            print(f"  경계 보정 [{s.get('memo', '')}] {s['in']:.2f}-{s['out']:.2f} → {a:.2f}-{b:.2f}")
        segs.append((float(round(a * fps) / fps), float(round(b * fps) / fps)))
    segs = [(a, b) for a, b in segs if b > a]
    offsets, total = [], 0.0
    for a, b in segs:
        offsets.append(total)
        total += b - a

    captions = [(s, e, c["text"]) for c in p["captions"]
                for s, e in to_output(segs, offsets, c["s"], c["e"]) if e - s > 0.15]
    voice = final_vocals(vocals, segs)
    timed = align_captions(captions, voice)
    for (s0, _, t), (s1, _, _, ok) in zip(captions, timed):
        if not ok:
            print(f"  ⚠ 자막 정렬 실패 (원래 시각 사용): {t}")
        elif abs(s1 - s0) > 0.4:
            print(f"  자막 시각 보정 {s0:6.2f} → {s1:6.2f}  {t}")
    captions = [(s, e, t) for s, e, t, _ in timed]
    bad = join_check(voice, offsets)
    print("컷 이음매 확인: " + ("모두 조용함" if not bad else "⚠ 말소리가 걸친 이음매 " + ", ".join(f"{b:.2f}s" for b in bad)))
    laughs = [r for l in p.get("laughs", []) for r in to_output(segs, offsets, l["s"], l["e"])]
    zooms = [(s - 0.05, min(e + 0.25, s + 2.5)) for s, e in laughs]
    zooms += [r for z in p.get("zooms", []) for r in to_output(segs, offsets, z["s"], z["e"])]
    zooms = merge(zooms, gap=0.3)

    sfx = []   # (완성본 시각, 파일)
    last_pop = -9.0
    for s, _ in laughs:
        if s - last_pop >= 2.0:
            sfx.append((max(s - 0.05, 0), sfx_file("pop")))
            last_pop = s
    for x in p.get("sfx", []):
        t = to_output_point(segs, offsets, x["at"])
        if t is not None:
            sfx.append((t, sfx_file(x["name"])))

    chats = [(t, c["text"]) for c in p.get("chat_pops", [])
             if (t := to_output_point(segs, offsets, c["at"])) is not None]

    seg_place = [""] * len(segs)
    if cfg.get("layout") == "fill":
        # 세로 화면을 영상으로 채운다. 위쪽 title_band 만큼은 제목 띠로 비워 둔다.
        # 컷마다 캐릭터(움직임이 몰린 곳)를 찾아 가운데 오게 자른다
        band = cfg.get("title_band", 300)
        top, vh = band, H - band
        cw = min(sw, round(sh * W / vh / 2) * 2)
        track = cfg.get("track_x", [0.0, 1.0])
        centers = []
        for a, b in segs:
            c = subject_x(src, a, b, track)
            centers.append(c if c is not None else (centers[-1] if centers else cfg.get("focus_x", 0.5)))
        for i, c in enumerate(centers):
            cx = round(min(max(c * sw - cw / 2, 0), sw - cw))
            seg_place[i] = f",crop={cw}:{sh}:{cx}:0,scale={W}:{vh}"
        print("컷별 캐릭터 가로 위치:", " ".join(f"{c:.2f}" for c in centers))
        place = None
        title_y, caption_y = band - 30, cfg.get("caption_y", H - 560)
    else:
        # 영상을 가로 폭에 맞추고 위아래를 검게 둔다 (zoom 으로 양옆을 잘라 키울 수 있다)
        zoom = cfg.get("zoom", 1.0)
        vw = round(W * zoom / 2) * 2
        vh = round(W * zoom * sh / sw / 2) * 2
        top = (H - vh) // 2 // 2 * 2
        place = f"scale={vw}:{vh},crop={W}:{vh}:{round((vw - W) * cfg.get('focus_x', 0.5))}:0"
        title_y, caption_y = top - 40, top + vh + 50
    pfx, pfy = cfg.get("punch_focus", [0.5, 0.45])
    ass = cfg["_dir"] / f'{cfg["_stem"]}.ass'
    ass.write_text(build_ass(cfg, captions, laughs, chats, total, top, vh, title_y, caption_y),
                   encoding="utf-8")

    out = cfg["_dir"] / "render" / f'{cfg["_stem"]}.mp4'
    out.parent.mkdir(exist_ok=True)
    fonts = fonts_arg(cfg["_dir"])
    inputs, graph = [], []

    def add_input(*args):   # ffmpeg 입력을 붙이고 그 입력 번호를 돌려준다
        inputs.extend(args)
        return inputs.count("-i") - 1

    def to_px(rect):
        return [round(v * (sw if k % 2 == 0 else sh) / 2) * 2 for k, v in enumerate(rect)]

    # mask 항목: [x0,y0,x1,y1] (항상) 또는 {"rect": [...], "t": [시작, 끝], "feather": px} (원본 그 시간대에만)
    # 덮개끼리 맞닿는 곳은 서로 겹치게 잡을 것 (가장자리 반투명 부분으로 글자가 비친다)
    all_masks = [(to_px(m["rect"]), m.get("t"), m.get("feather", 48)) if isinstance(m, dict)
                 else (to_px(m), None, 48) for m in cfg.get("mask", [])]
    for i, (a, b) in enumerate(segs):
        d = b - a
        vi = add_input("-ss", f"{a:.4f}", "-t", f"{d:.4f}", "-i", str(src))
        chain = f"[{vi}:v]setpts=PTS-STARTPTS"
        masks = [(r, fe) for r, t, fe in all_masks if t is None or (t[0] < b and t[1] > a)]
        if masks:
            # 방송 오버레이(채팅창·후원 알림) 자리를 그 자리의 원래 배경(프레임 중앙값)으로 덮는다
            graph.append(f"{chain}[b{i}_0]")
            for k, (rect, fe) in enumerate(masks):
                png = clean_plate(src, a, b, rect, (sw, sh), cfg["_dir"] / "_plates" / f"{i}_{k}.png",
                                  feather=fe)
                pi = add_input("-loop", "1", "-framerate", str(fps), "-t", f"{d:.4f}", "-i", str(png))
                graph.append(f"[b{i}_{k}][{pi}:v]overlay={rect[0]}:{rect[1]}:shortest=1[b{i}_{k + 1}]")
            chain = f"[b{i}_{len(masks)}]null"
        graph.append(f"{chain}{seg_place[i]}[v{i}]")
        graph.append(f"[{vi}:a]asetpts=PTS-STARTPTS,aresample=48000,afade=t=in:d=0.03,"
                     f"afade=t=out:st={max(d - 0.03, 0):.4f}:d=0.03[a{i}]")
    n = len(segs)
    graph.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[vc][ac]")
    graph.append(
        f"[vc]fps={fps},{place + ',' if place else ''}"
        f"zoompan=z='{punch_expr(zooms)}':x='(iw-iw/zoom)*{pfx}':y='(ih-ih/zoom)*{pfy}'"
        f":d=1:s={W}x{vh}:fps={fps},"
        f"pad={W}:{H}:0:{top}:black,subtitles=filename={ass.name}:fontsdir={fonts}[vout]")
    mix = "[ac]"
    for j, (t, f) in enumerate(sfx):
        si = add_input("-i", str(f))
        ms = round(t * 1000)
        graph.append(f"[{si}:a]aresample=48000,aformat=channel_layouts=stereo,"
                     f"adelay=delays={ms}:all=1,volume=0.6[s{j}]")
        mix += f"[s{j}]"
    if sfx:
        graph.append(f"{mix}amix=inputs={len(sfx) + 1}:normalize=0:duration=first[am]")
        mix = "[am]"
    graph.append(f"{mix}loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]")
    # h264_nvenc 는 이 ffmpeg 빌드가 NVIDIA 드라이버 610 이상을 요구해서 CPU 인코딩을 쓴다.
    subprocess.run(["ffmpeg", "-hide_banner", "-y", "-loglevel", "warning", *inputs,
                    "-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "[aout]",
                    "-c:v", "libx264", *X264, "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)],
                   cwd=cfg["_dir"], check=True)
    print(f"완성본: {out}  ({total:.1f}초, 조각 {n}개, 자막 {len(captions)}줄, "
          f"ㅋㅋ {len(laughs)}번, 채팅 {len(chats)}개, 확대 {len(zooms)}번, 효과음 {len(sfx)}개)")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=["plan", "render"])
    ap.add_argument("cuts_json")
    args = ap.parse_args()
    cfg = load_cfg(args.cuts_json)
    plan(cfg) if args.step == "plan" else render(cfg)


if __name__ == "__main__":
    main()
