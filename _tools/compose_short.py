r"""여러 소스를 이어 붙여 세로 쇼츠(1080×1920) 또는 가로 롱폼(1920×1080)을 만든다.
(롱폼: "size": [1920, 1080], "title_band": 0, headline 없이, layout "full"/"fit"/"cover", caption_y·caption_size·caption_outline 조정)
auto_short.py 는 소스 하나를 구간으로 자르는 용도이고, 이건 소스가 여럿이고 짤(이미지) 오버레이·전환 영상 삽입·
컷 사이 효과·자막이 들어가는 편집용이다. 목소리 트랙 경계 확인·자막 강제 정렬은 auto_short 의 것을 그대로 쓴다.

사용법 (큰 파일 폴더의 _venv 파이썬으로 실행):
    _venv\Scripts\python.exe compose_short.py check  <이름>.compose.json   # 컷 경계만 점검
    _venv\Scripts\python.exe compose_short.py render <이름>.compose.json   # render/<이름>.mp4

compose.json (경로는 json 파일이 있는 폴더 기준):
    "headline": ["윗줄", "아랫줄"],  "title_band": 300,  "caption_y": 1360,  "fps": 60
    "title_size": 104   # (선택) 제목 글자 크기 (한 줄 제목이 길 때 줄여서 W−240px 안에 넣는다)
    "caption_bottom": 1465   # (선택) 말소리 자막을 이 y 에 아래 정렬 (영상 칸 안쪽 하단. 없으면 caption_y 에서 위 정렬)
    "fade_text_out": true   # (선택) 마지막 클립 fade_out 때 제목·자막도 같이 투명해진다
    "caption_fade_out": 0.5   # (선택) 말소리 자막이 사라질 때 서서히 투명해지는 시간 (바로 다음 자막으로 바뀌는 곳은 제외)
    (자막에 "align_text": "..." → 정렬에만 쓰는 문구. 화면 text 에 "ㅋㅋㅋ"·"ㅎ" 같은 소리 없는 글자를 넣을 때 그 글자를 뺀 문장을 적는다)
    (클립에 "blur_in": {"hold": 1.5, "ease": 0.7, "sigma": 22} → 시작 hold초 흐리게, ease초에 걸쳐 선명해짐. layout fill 만. "all": true → overlays(캐릭터 레이어 등)까지 같이 흐림, "bottom": true 를 더하면 아래 띠(채팅창)까지 흐림)
    "caption_until_voice_end": true   # (선택) 말소리 자막의 끝을 정렬이 준 마지막 글자 끝이 아니라 실제 말소리가 끝나는 시각으로 (사라지는 건 말이 다 끝난 뒤)
    (자막에 "follow": true → 바로 앞 자막이 끝나자마자 시작 / "until_next": true → 바로 다음 자막 직전까지 유지 — 정렬 안 되는 웃음 자막용)
    (흔들림 세기·속도: "shake_amp"(px, 소수 가능) = 크기 / "shake_step"(초, 기본 0.05) = 위치를 새로 뽑는 간격 → 천천히는 0.15~0.3)
    ("shake_smooth": true → 끊겨 튀지 않고 부드럽게 일렁인다. 이때 shake_step(기본 0.3)은 한 번 오가는 시간, shake_amp 는 최대 진폭)
    ("shake_letters": true → 자막 전체가 한 덩어리로 같이가 아니라 글자마다 따로 흔든다 (smooth 와 같이 쓰면 글자마다 위상이 달라 서로 다르게 일렁임))
    (자막 효과 이름: "꼬물꼬물": true = 0.2초마다 글자 위치가 1~2px 끊겨 바뀌는 지터 / "shake": true = 흔들림 / "wave": true = 웨이브)
    "caption_end_delay": 0   # (선택) 말소리 자막의 끝 지연을 따로 (기본은 caption_delay 와 같음). 시작만 앞당기고(-0.32) 끝은 말 끝 기준(0)
    "caption_delay": 0.5   # (선택) 말소리 자막 전체를 정렬 시각보다 0.5초 늦게 (시작·끝 같이 밀림, 효과 자막·말풍선은 그대로)
    "video_h": 1080   # (선택) 영상 높이. 없으면 title_band 아래 전부. 위·아래 검은 띠 쇼츠: "title_band": 420 + "video_h": 1080 → 위 420(제목)·가운데 정사각형·아래 420(빈 띠)
    "items": [  # 순서대로 이어 붙인다. 시각은 모두 그 소스 영상 기준 초
      {"kind": "clip", "src": "source/a.mp4", "in": 81, "out": 100,
       "layout": "fill",              # fill=캐릭터 중심으로 세로로 자름 / fit=가로 영상을 가운데 두고 뒤는 흐리게 / cover=화면 가득
       "track_x": [0.3, 0.52],        # fill: 캐릭터를 찾을 가로 범위 (방송 채팅창은 빼 둔다)
       "track": false, "focus_x": 0.5,  # fill: 움직임 추적 대신 가로 위치를 고정 (빔·불빛이 움직임을 끌어당길 때)
       "crop_y": [205, 925],          # fill: 원본에서 남길 세로 범위(px, 기본 전체). 위아래(천장·발)를 잘라 영상이 낮아지면 그만큼 확대돼 가로폭도 좁아진다
       "views": {"base": [960, 540, 700], "moves": [[90, 90.5, [600, 400, 500]]]},   # fill: 구도(확대 포함). [가운데 x, 가운데 y, 보이는 폭] 원본 px. moves = 그 소스 시각에 걸쳐 옮김 (시작=끝이면 바로 바뀜)
       "cam": {"crop": [1346, 454, 494, 626], "x": 596, "y": 966, "w": 484, "feather": 70},   # 장면 캡처: 같은 원본에서 crop(원본 px) 네모를 배경째 잘라 화면 x·y 에 폭 w 로 얹는다. feather = 위쪽 경계만 흐리는 폭(원본 px, 0 이면 또렷)
       "mask": [[0.615, 0, 1, 1],     # 방송 채팅창·알림 자리(0~1 비율)를 원래 배경으로 덮는다 (고정 카메라일 때만)
                {"rect": [0.52, 0.5, 0.73, 0.88], "t": [94.3, 98.4], "feather": 32}],  # 시간 한정: 그 소스 시각에만 (유난히 긴 채팅 줄)
       "crop": [x, y, w, h],          # fit: 먼저 잘라낼 원본 영역(px). 검은 띠·채팅창 제거용
       "snap": 0.4,                   # 목소리가 안 걸리게 컷 경계를 옮길 수 있는 최대 초 (없으면 그대로)
       "tail": 2.5,                   # 클립 끝(fade_out 뒤)에 검은 화면 2.5초를 더 붙임 (무음). 그 위 자막은 소스 시각 b 이후(b+0.3 등)로 줌. fade_text_out 은 클립 영상 끝 기준
       "lead": 0.4,                   # 클립 앞에 첫 화면을 0.4초 멈춰 두고 소리는 무음 (말이 늦게 시작. 자막·효과음은 소스 시각 a-lead 부터 둘 수 있다)
       "gap": 1.5,                    # 앞 클립과의 사이(첫 클립이면 맨 앞)를 1.5초 비워 둔다: 검은 화면 + 무음. xfade 가 있으면 무시
       "voice": true,                 # 경계는 그대로 두고, 이 클립의 목소리 트랙을 자막 강제 정렬에 쓴다
       "fade_in": 0.15, "fade_out": 0.15,      # 화면 전환용 어두워지기 (영상만, 길이는 안 늘어난다)
       "fade_out_color": "F5F0E4",             # (선택) 검정 말고 이 색(RRGGBB)으로 사라진다. fade_in_color 도 같음 — 다음 클립 배경색에 맞출 때
       "afade_out": 0.25, "gain_db": 0,        # 소리 페이드아웃 / 음량 보정 ("afade_in": 1.0 → 소리 페이드인, 기본 0.03)
       "overlays": [{"img": "사용소스/짤/a.png", "t": [85, 93], "fade": [3, 3], "opacity": 0.55,
                     "x": 140, "y": 580, "w": 800}]},          # 짤 (t 는 소스 시각, x·y·w 는 1080×1920 화면 px)
                     # 움직이는 대상(얼굴)을 따라가게: "track": [[소스 시각, x, y], ...] (x·y 는 짤 왼쪽 위, 점 사이는 직선으로 이음)
                     # 짤 대신 투명 영상: {"video": "source/캐릭터_투명.mov", "video_t0": 0, "t": [...], "fade": [0, 0], "x", "y", "w"}
                     # 클립 끝을 넘겨 다음 클립까지 이어 보이기: t 끝을 out 보다 크게 하고 "span": true (완성본에서 끊김 없이 이어진다. 영상이 짧으면 반복. 클립 사이 빈 곳에서는 안 보임)
                     # (자막도 "span": true 면 클립 끝을 넘겨 이어진다)
                     # 떠 있는 동안 뒤 화면(영상 칸)을 흐리고 어둡게: "back": {"sigma": 22, "dim": 0.45} (dim = 남길 밝기. 이 항목보다 앞에 적은 것까지 흐려진다)
                     #   (게임 화면 위에 방송 속 캐릭터만 얹을 때 — video_t0 = 그 영상 0초의 소스 시각)
      {"kind": "insert", "src": "사용소스/영상/전환.mp4", "in": 0, "out": 0.6, "gain_db": -5}   # 전환 영상 끼워넣기
    ]
    "captions": [{"item": 1, "s": 87.4, "e": 89.0, "text": "감사합니다 *강조할 말*", "align": true, "font": "Black Han Sans"},   # font: (선택) 이 자막만 다른 글꼴로
                 {"item": 1, "s": 93, "e": 100, "text": "첫 줄\\N둘째 줄", "pos": [220, 700], "size": 64,
                  "fade_out": 0.15},   # pos 자막: fade_out = 끝에서 서서히 사라지는 시간(초). 클립 끝 fade_out 과 같은 값이면 영상과 같이 사라진다
                 {"item": 5, "s": 220.5, "e": 221.7, "text": "흔들리는 말~", "shake": true}]   # shake=흔들리는 자막 (shake_amp=px)
    "comment_sfx": {"src": "사용소스/효과음/a.mp3", "gain_db": -6}   # 댓글 말풍선(comments)이 뜰 때마다 효과음 한 번
    "sfx": [{"src": "사용소스/효과음/클릭.mp3", "item": 0, "t": 43.8, "gain_db": -3}]   # 그 밖의 효과음: 소스 시각 t 에 한 번씩 (목소리 위에 겹쳐 섞기만 함)
        # pos 자막에 "pop": true → 등장 효과(60%→100% 로 톡 커짐)
        # 말소리 자막에 "jump": [{"ch": "몇" 또는 "표현이", "n": 1, "t": 완성본 시각}] → 그 글자·낱말(n 번째)만 t 에 위로 톡 튀었다 내려옴
        #   최상위 "jump_style": {"height": 0.3 (글자 크기 비율), "dur": 0.3 (초)}
    "comments": [{"item": 0, "s": 56.0, "e": 58.3, "text": "첫 줄\\N둘째 줄", "pos": [10, 440],
                  "width": 400, "size": 28}]   # 긴 댓글: 댓글마다 말풍선 폭(width)·글자 크기(size)를 따로 줄 수 있고 \\N 으로 줄바꿈
        # item=items 번호(0부터), s/e=그 소스 시각. align=true 면 완성본 목소리에 강제 정렬(말소리 자막),
        # 아니면 적은 시각 그대로 (효과 자막). pos 가 있으면 그 자리에, 없으면 아래쪽 자막 자리에.
"""
import argparse
import json
import math
import random
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_short as A   # noqa: E402

W, H = A.W, A.H


def quiet_runs(vocals, t, span=3.0, need=12):
    """t 근처에서 목소리 트랙이 need×10ms 이상 이어서 조용한 구간 [(시작, 끝)] — t 에 가까운 순."""
    a0 = max(0.0, t - span)
    x = A.load_audio(vocals, a0, t + span)
    hop = A.SR // 100
    db = np.array([20 * np.log10(np.sqrt(np.mean(x[i:i + hop] ** 2)) + 1e-9)
                   for i in range(0, len(x) - hop, hop)])
    if not len(db):
        return []
    quiet = db < max(np.percentile(db, 95) - 30, -50)
    runs, i = [], 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]:
                j += 1
            if j - i >= need:
                runs.append((round(a0 + i / 100, 2), round(a0 + j / 100, 2)))
            i = j
        else:
            i += 1
    return sorted(runs, key=lambda r: min(abs(r[0] - t), abs(r[1] - t), 0 if r[0] <= t <= r[1] else 9))[:3]


def resolve(cfg, base):
    """각 item 의 실제 경로·컷 경계·길이를 확정한다 (목소리가 걸리지 않게 경계 보정, 프레임 단위로 맞춤)."""
    fps = cfg.get("fps", 60)
    items, total = [], 0.0
    for n, it in enumerate(cfg["items"]):
        src = (base / it["src"]).resolve()
        sw, sh, sfps = A.probe(src)
        a, b = float(it["in"]), float(it["out"])
        vocals, note = None, ""
        if it.get("snap") or it.get("voice"):   # voice: 경계는 그대로 두고 자막 정렬에만 목소리 트랙을 쓴다
            vocals, _ = A.ensure_stems(src)
        if it.get("snap"):
            a2, b2 = A.cut_at_quiet(vocals, a, b, limit=it["snap"])
            if (a2, b2) != (a, b):
                note = f"경계 보정 {a:.2f}-{b:.2f} → {a2:.2f}-{b2:.2f}"
            a, b = a2, b2
        a, b = float(round(a * sfps) / sfps), float(round(b * sfps) / sfps)
        tail = float(it.get("tail", 0))   # 클립 끝(페이드아웃 뒤)에 검은 화면을 tail초 더 붙인다 — 소리는 무음, 그 위에 자막(소스 시각 b 이후)을 둘 수 있다
        lead = float(it.get("lead", 0))   # 클립 앞에 첫 화면을 lead초 멈춰 두고 소리는 무음 — 말이 그만큼 늦게 시작한다 (목소리는 안 자름)
        xf = float(it.get("xfade", 0)) if n else 0.0   # xfade: 앞 클립 끝과 이만큼(초) 겹쳐 서서히 바뀜(디졸브, 소리도 크로스페이드) — 전체 길이는 그만큼 줄어든다
        gap = 0.0 if xf else float(round(float(it.get("gap", 0)) * sfps) / sfps)   # gap: 이 클립 앞을 비워 둔다 (off 는 빈 곳이 끝나고 클립이 시작하는 시각)
        # 나눈 자리: 같은 소스가 그대로 이어지면 join. 반올림 때문에 한 프레임 어긋난 것도 이어 붙인다
        prev = items[-1] if items else None
        join = bool(prev and not xf and not gap and not lead and not prev["tail"] and prev["path"] == src
                    and abs(a - prev["b"]) < 1.01 / float(sfps) and prev["b"] < b)
        if join:
            a = prev["b"]
        d = b - a
        total += gap - xf
        items.append({**it, "n": n, "path": src, "sw": sw, "sh": sh, "a": a, "b": b, "d": d,
                      "lead": lead, "tail": tail, "gap": gap, "dd": d + lead + tail, "off": total, "join": join, "vocals": vocals, "note": note})
        total += d + lead + tail
    return items, total, fps


def check_items(items):
    ok = True
    for it in items:
        print(f"[{it['n']}] {it['kind']:6} {it['path'].name}  {it['a']:.2f}-{it['b']:.2f} ({it['d']:.2f}초)  "
              f"{it.get('memo', '')} {it['note']}")
        if it["vocals"] is not None and it.get("snap"):
            for label, t in (("시작", it["a"]), ("끝", it["b"])):
                # 자른 지점 앞뒤로 목소리가 안 나는지 (시작은 뒤 0.12초, 끝은 앞 0.12초가 조용해야 한다)
                lo, hi = (t, t + 0.12) if label == "시작" else (t - 0.12, t)
                x = A.load_audio(it["vocals"], max(lo, 0), hi + 0.001)
                db = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9) if x.size else -120
                ref = A.load_audio(it["vocals"], it["a"], it["b"])
                thr = max(np.percentile(20 * np.log10(np.abs(ref) + 1e-9), 95) - 30, -50) if ref.size else -50
                if db >= thr:
                    ok = False
                    runs = quiet_runs(it["vocals"], t)
                    print(f"    ⚠ {label} {t:.2f}: 목소리가 걸려 있음 ({db:.0f}dB) → 가까운 조용한 틈: "
                          + (", ".join(f"{s:.2f}~{e:.2f}" for s, e in runs) or "없음"))
    return ok


def out_time(items, n, t):
    it = items[n]
    # lead 구간(클립 시작 전 멈춘 화면)에도 자막·효과음을 둘 수 있다: 소스 시각 t 가 a-lead ~ a 이면 그 구간 안
    return it["off"] + it["lead"] + min(max(t, it["a"] - it["lead"]), it["b"] + it.get("tail", 0)) - it["a"]


def end_time(items, c):
    """자막이 사라지는 완성본 시각. "span": true 면 클립 끝에서 자르지 않고 다음 클립까지 이어진다."""
    it = items[c["item"]]
    return it["off"] + it["lead"] + c["e"] - it["a"] if c.get("span") else out_time(items, c["item"], c["e"])


def char_advances(text, font_family, size):
    """글자마다 가로 폭(px) — 웨이브 자막에서 글자를 하나씩 놓을 자리를 계산한다. 글꼴 파일을 못 읽으면 어림값."""
    try:
        from fontTools.ttLib import TTFont
        if set(font_family) & set('/\\:'):   # 글꼴 이름이 경로로 읽혀 다른 곳의 파일을 열지 않게
            raise FileNotFoundError(font_family)
        font = TTFont(str(A.FONT_DIR / (font_family.replace(" ", "") + ".ttf")))
        cmap, hmtx, em = font.getBestCmap(), font["hmtx"], font["head"].unitsPerEm
        return [size * 0.3 if ch.isspace() else hmtx[cmap[ord(ch)]][0] / em * size for ch in text]
    except Exception:
        return [size * (0.3 if ch.isspace() else 0.95) for ch in text]


def font_shape(name, text):
    """자막에 따로 고른 글꼴 → (글자마다 em 폭, 글자 높이(\\fs)와 em 의 비율). libass 는 OS/2 의 win 높이를 \\fs 에 맞춘다."""
    try:
        from fontTools.ttLib import TTFont
        font = TTFont(str(A.find_font(name)))
        cmap, hmtx, em, os2 = font.getBestCmap(), font["hmtx"], font["head"].unitsPerEm, font["OS/2"]
        adv = [hmtx[cmap[ord(ch)]][0] / em if ord(ch) in cmap else (0.3 if ch.isspace() else 0.95) for ch in text]
        return adv, (os2.usWinAscent + os2.usWinDescent) / em or 1.18
    except Exception:
        return char_advances(text, name, 1), 1.18


def make_bubble(path, text_w):
    """청자 댓글 말풍선 이미지(RGBA): 왼쪽에 직접 그린 고양이 얼굴, 오른쪽에 하얀 둥근 말풍선. 글자는 자막(ASS)으로 얹는다.
    반환: (너비, 높이, 글자 중심 x, 글자 중심 y) — 글자 중심은 이미지 안의 위치."""
    ss, h, x0 = 4, 100, 60
    w = x0 + int(max(text_w + 68, 96)) + 6
    yy, xx = np.mgrid[0:h * ss, 0:w * ss].astype(np.float32) / ss
    rgb = np.zeros((h * ss, w * ss, 3), np.float32)
    a = np.zeros((h * ss, w * ss), np.float32)
    ink, white = (0.1, 0.1, 0.1), (1.0, 1.0, 1.0)

    def paint(mask, color):
        rgb[mask] = color
        a[mask] = 1.0

    def ellipse(cx, cy, rx, ry):
        return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1

    def tri(p, q, r):
        def cr(u, v):
            return (v[0] - u[0]) * (yy - u[1]) - (v[1] - u[1]) * (xx - u[0])
        c1, c2, c3 = cr(p, q), cr(q, r), cr(r, p)
        return ((c1 >= 0) & (c2 >= 0) & (c3 >= 0)) | ((c1 <= 0) & (c2 <= 0) & (c3 <= 0))

    def grow(pts, k):
        cx, cy = sum(p[0] for p in pts) / 3, sum(p[1] for p in pts) / 3
        return [(cx + (p[0] - cx) * k, cy + (p[1] - cy) * k) for p in pts]

    def rrect(xa, ya, xb, yb, r):
        dx = np.maximum(np.abs(xx - (xa + xb) / 2) - ((xb - xa) / 2 - r), 0)
        dy = np.maximum(np.abs(yy - (ya + yb) / 2) - ((yb - ya) / 2 - r), 0)
        return dx ** 2 + dy ** 2 <= r ** 2

    xb = w - 4
    paint(rrect(x0, 14, xb, 90, 18), ink)             # 말풍선 테두리
    paint(rrect(x0 + 4, 18, xb - 4, 86, 14), white)   # 말풍선 안쪽
    ears = [[(10, 42), (16, 6), (42, 22)], [(82, 42), (76, 6), (50, 22)]]
    for e in ears:
        paint(tri(*grow(e, 1.15)), ink)
    for e in ears:
        paint(tri(*e), white)
    paint(ellipse(46, 56, 40, 33), ink)               # 얼굴
    paint(ellipse(46, 56, 36, 29), white)
    for ex in (31, 61):                                # 눈
        paint(ellipse(ex, 55, 4, 6.5), ink)
    for mx in (41.5, 50.5):                            # 입 (ω)
        d = np.sqrt((xx - mx) ** 2 + (yy - 66) ** 2)
        paint((d >= 2.6) & (d <= 5) & (yy >= 66), ink)
    a4 = a.reshape(h, ss, w, ss).mean(axis=(1, 3))
    c4 = (rgb * a[..., None]).reshape(h, ss, w, ss, 3).mean(axis=(1, 3))
    col = c4 / np.maximum(a4[..., None], 1e-3)
    rgba = (np.dstack([col, a4]) * 255).round().astype(np.uint8)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-i", "-",
                    str(path)], input=rgba.tobytes(), check=True)
    return w, h, (x0 + xb) / 2 + 4, 52


def video_len(src):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def has_audio(src):
    """소리가 들어 있는 파일인지. 확인할 수 없으면 있다고 본다"""
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(src)],
                         capture_output=True, text=True).stdout
    return "audio" in out or "video" not in out


def frame_bubble(src, out_png, width):
    """사용자가 준 말풍선 틀(투명 PNG)을 내용 범위로 잘라 width px 로 줄이고, 말풍선 안쪽 빈 자리의 가운데를 찾는다.
    말풍선 세로 가운데 줄에서 가장 긴 흰색 구간이 안쪽 빈 자리다.
    반환: (너비, 높이, 글자 중심 x, 글자 중심 y) — 줄인 이미지 기준."""
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(src)],
                         capture_output=True, text=True, check=True).stdout.strip().split(",")
    w, h = int(out[0]), int(out[1])
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
                         capture_output=True, check=True).stdout
    img = np.frombuffer(raw, np.uint8).reshape(h, w, 4)
    ys, xs = np.where(img[..., 3] > 20)
    crop = img[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    ch, cw = crop.shape[:2]
    white = (crop[..., :3].min(axis=2) > 235) & (crop[..., 3] > 235)

    def longest_run(mask, start=0):
        best, cur, bs = (0, 0), 0, 0
        for i in range(start, len(mask)):
            if mask[i]:
                if cur == 0:
                    bs = i
                cur += 1
                if cur > best[1] - best[0]:
                    best = (bs, bs + cur)
            else:
                cur = 0
        return best

    rows = np.where((crop[:, int(cw * 0.55):, 3] > 20).any(axis=1))[0]
    ymid = (rows.min() + rows.max()) // 2
    xa, xb = longest_run(white[ymid], int(cw * 0.4))
    ya, yb = longest_run(white[:, (xa + xb) // 2])
    s = width / cw
    Path(out_png).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{cw}x{ch}", "-i", "-",
                    "-vf", f"scale={width}:-1:flags=lanczos", str(out_png)], input=crop.tobytes(), check=True)
    return width, round(ch * s), (xa + xb) / 2 * s, (ya + yb) / 2 * s


def build_ass(cfg, items, caps, total, bubbles=(), mode="all"):
    W, H = cfg.get("size", [A.W, A.H])
    f = {**A.FONTS, **cfg.get("fonts", {})}
    band = cfg.get("title_band", 300)
    caption_y = cfg.get("caption_y", H - 560)
    csize, cline = cfg.get("caption_size", 84), cfg.get("caption_outline", 7)
    caption_bottom = cfg.get("caption_bottom")   # 있으면 말소리 자막을 이 y(마지막 줄 아래 끝)에 아래 정렬로 둔다 — 영상 칸 안쪽 하단에 얹을 때
    # fade_text_out: 제목·자막을 마지막 클립의 fade_out 과 같이 사라지게 한다
    fade_d = items[-1].get("fade_out", 0) if cfg.get("fade_text_out") and items else 0
    fend = items[-1]["off"] + items[-1]["lead"] + items[-1]["d"] if items else total   # 마지막 클립 영상이 끝나는 시각 (tail 의 검은 화면은 제외)

    cap_fade = cfg.get("caption_fade_out", 0)   # 말소리 자막이 사라질 때 서서히 투명해지는 시간(초)
    def swapped(c):   # 같은 자리에서 0.1초 안에 다음 자막으로 바뀌면 사라지는 효과를 안 준다 (깜빡임 방지)
        return any(o is not c and not o.get("pos") and 0 <= o["s"] - c["e"] < 0.1 for o in caps)

    def text_fade(c_s):   # 끝 페이드 구간에 걸친 자막은 영상과 같은 속도로 투명해진다
        return f"\\t({max(fend - fade_d - c_s, 0) * 1000:.0f},{(fend - c_s) * 1000:.0f},\\alpha&HFF&)"
    head = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}",
        "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour,"
        " Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline,"
        " Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Title,{f['title']},{cfg.get('title_size', 104)},&H00FFFFFF,&H000000FF,&H00000000,&H00000000,"
        "0,0,0,0,100,100,0,0,1,8,0,2,40,40,0,1",
        f"Style: Caption,{f['caption']},{csize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,"
        f"0,0,0,0,100,100,0,0,1,{cline},3,8,40,40,0,1",
        f"Style: Bubble,{f['caption']},{cfg.get('bubble_size', 46)},&H00141414,&H000000FF,&H00FFFFFF,&H00000000,"
        "0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    lines = []
    for b in (bubbles if mode != "warp" else ()):   # 댓글 말풍선 글자 (말풍선 이미지는 ffmpeg 가 얹는다)
        fs = f"\\fs{b['size']}" if b.get("size") else ""
        body = A.ass_escape(b["text"].replace("\\N", "\n")).replace("\n", "\\N")   # \N = 말풍선 안 줄바꿈
        lines.append(f"Dialogue: 2,{A.ass_time(b['s'])},{A.ass_time(b['e'])},Bubble,,0,0,0,,"
                     f"{{\\an5\\pos({b['x']:.0f},{b['y']:.0f})\\fad(120,150){fs}}}{body}")
    if cfg.get("headline") and mode != "warp":
        star = any("*" in h for h in cfg["headline"])   # 제목에 *…* 가 있으면 그 부분만 노랑 (없으면 여러 줄일 때 마지막 줄 노랑)
        parts = [A.styled(h) if "*" in h else A.ass_escape(h) for h in cfg["headline"]]
        if len(parts) > 1 and not star:
            parts[-1] = f"{{\\c{A.YELLOW}}}{parts[-1]}"
        title_body = "\\N".join(parts)
        run = None   # 전환 영상(insert) 구간만 빼고 제목을 계속 보여준다
        spans = []
        for it in items:
            if it["kind"] == "insert":
                if run:
                    spans.append(run)
                run = None
                continue
            run = [run[0] if run else it["off"], it["off"] + it["lead"] + it["d"]]
        if run:
            spans.append(run)
        for s, e in spans:
            tfade = f"\\fad(0,{fade_d * 1000:.0f})" if fade_d and abs(e - fend) < 0.05 else ""
            tpos = f"\\an5\\pos({W // 2},{band // 2 + cfg.get('title_dy', 0)})" if cfg.get("title_center") else f"\\an2\\pos({W // 2},{band - 30})"   # title_center: 제목을 위 띠의 세로 가운데에 (기본은 띠 아래쪽에 붙임)
            lines.append(f"Dialogue: 0,{A.ass_time(s)},{A.ass_time(e)},Title,,0,0,0,,"
                         f"{{{tpos}{tfade}}}{title_body}")
    def fade_plan(c):
        """말소리 자막이 사라지는 방식 → (자막 끝 시각, 페이드 길이). 페이드 없으면 길이 0.
        페이드는 자막 끝(c["e"] = 말이 끝난 시각 + caption_end_delay) 뒤에서 시작한다. 다음 자막까지 자리가 모자라면
        그만큼만 페이드하고, 페이드 길이의 60%도 안 남으면 페이드 없이 다음 자막에서 바로 교체한다 (페이드가 말 끝보다 먼저 시작하지 않게)."""
        if c.get("pos") or not cap_fade or swapped(c):
            return c["e"], 0.0
        nxt = min((o["s"] for o in caps if o is not c and not o.get("pos") and o["s"] >= c["e"]), default=total)
        fl = min(cap_fade, max(nxt - 0.02 - c["e"], 0.0))
        if fl >= cap_fade * 0.6:
            return c["e"] + fl, fl
        return max(c["e"], nxt - 0.02), 0.0

    fit = cfg.get("caption_fit")   # {"width": 950, "height": 236, "max": 200}: 자막마다 이 칸에 가장 크게 들어가는 글자 크기·줄바꿈을 정한다

    def measure(c):   # 폭을 잴 글꼴: 자막마다 고른 것 → 작업 전체에 고른 것 → 기본(없음)
        return c.get("font") or (f["caption"] if f["caption"] != A.FONTS["caption"] else None)

    def fit_caption(c):
        """한 줄 / 가운데에서 둘로 나눈 두 줄 중 더 크게 들어가는 쪽을 골라 (글자 크기, 줄바꿈한 text) 를 돌려준다.
        \\N 으로 직접 나눈 자막은 그대로 두고 크기만 정한다. 두 줄은 한 줄보다 15% 이상 클 때만 고른다."""
        raw = c["text"]
        plain = raw.replace("*", "")
        em = lambda line: (sum(char_advances(line, f["caption"], 1000)) / 1000 if not measure(c)   # 글자 폭 (em 단위)
                           else (lambda adv, k: sum(adv) * 1.18 / k)(*font_shape(measure(c), line)))
        # \fs 는 글자 높이(1.18em)라 실제 글자 폭 = em폭 × fs/1.18, 줄 높이 = fs  (fit 의 width·height 는 실제 화면 px)
        size_of = lambda rows: min(fit["width"] * 1.18 / max(em(r) for r in rows),
                                   fit["height"] / len(rows), fit.get("max", 200))
        base = plain.split("\\N")
        one = size_of(base)
        if "\\N" not in raw and "*" not in raw and " " in raw:
            words = raw.split(" ")
            best = min(((max(em(" ".join(words[:i])), em(" ".join(words[i:]))), i) for i in range(1, len(words))))
            two_rows = [" ".join(words[:best[1]]), " ".join(words[best[1]:])]
            if size_of(two_rows) >= one * 1.15:
                return int(size_of(two_rows)), "\\N".join(two_rows)
        return int(one), raw

    def glyph_layout(c):
        """자막을 글자 하나하나의 자리로 펼친다 (글자별 효과 wave·boil 용). 여러 줄(\\N)·하단 정렬 지원.
        반환: (글자 목록 [(줄 번호, 글자, 가운데 x, 글자 순서)], 첫 줄 위 y, 줄 높이)"""
        size_px = c.get("size", csize)
        rows = c["text"].split("\\N")
        # ASS 의 \fs 는 글자 '높이'(ascent+descent = hhea 줄 높이 1.18em)라서 실제 em 은 fs/1.18, 줄 간격은 fs 그대로다
        em_px = size_px / 1.18
        lh = size_px
        if c.get("pos"):
            cx, top = c["pos"]
        elif caption_bottom:
            cx, top = W // 2, caption_bottom - lh * len(rows)
        else:
            cx, top = W // 2, caption_y
        glyphs, k = [], 0
        for r, row in enumerate(rows):
            if measure(c):
                adv, k_em = font_shape(measure(c), row)
                adv = [a * size_px / k_em for a in adv]
            else:
                adv = char_advances(row, f["caption"], em_px)
            x = cx - sum(adv) / 2
            for i, ch in enumerate(row):
                mid, x = x + adv[i] / 2, x + adv[i]
                if not ch.isspace():
                    glyphs.append((r, ch, mid, k))
                k += 1
        return glyphs, top, lh

    def alpha_ramp(t, e, e_end, fl):
        """[t, e] 조각이 사라지는 구간(e_end-fl ~ e_end)에 걸치면 그 안에서 투명도를 선형으로 올리는 태그"""
        if not fl or e <= e_end - fl:
            return ""
        a0 = min(max((t - (e_end - fl)) / fl, 0), 1)
        a1 = min(max((e - (e_end - fl)) / fl, 0), 1)
        return f"\\alpha&H{round(a0 * 255):02X}&\\t(\\alpha&H{round(a1 * 255):02X}&)"

    pop_in = "\\fscx70\\fscy70\\t(0,90,\\fscx100\\fscy100)"

    def ring_styles(c):
        """ring 자막(글자색 + 흰 테두리 + 얇은 바깥 테두리, 참고 이미지 "맛있는거에요.." 느낌)의 두 겹 [(레이어, 태그)].
        아래 겹은 바깥 테두리색 굵은 테두리, 위 겹은 글자색 + 흰 테두리. 기본 파랑 3B6EA9 / 흰 / 남색 193A5F."""
        rg = c["ring"] if isinstance(c["ring"], dict) else {}
        bgr = lambda h: h[4:6] + h[2:4] + h[0:2]
        fill, white, outer = (rg.get(k, d) for k, d in (("fill", "3B6EA9"), ("ring", "FFFFFF"), ("outer", "193A5F")))
        px = c.get("size", csize)
        w_in, w_out = rg.get("white", 0.07) * px, rg.get("outer", 0.03) * px
        return [(1, f"\\c&H{bgr(fill)}&\\3c&H{bgr(outer)}&\\bord{w_in + w_out:.1f}"),
                (2, f"\\c&H{bgr(fill)}&\\3c&H{bgr(white)}&\\bord{w_in:.1f}\\shad0")]

    starts = []   # 자막마다 만든 줄이 시작하는 자리 (글꼴을 따로 고른 자막은 아래에서 스타일만 바꾼다)
    for c in caps:
        starts.append(len(lines))
        if (mode == "main" and c.get("warp")) or (mode == "warp" and not c.get("warp")):
            continue
        if c.get("jump") and min(j["t"] for j in c["jump"]) - 0.1 < c["s"]:   # 점프가 자막보다 먼저면 자막을 점프 0.1초 전에 띄운다
            print(f"  점프 자막 시작 당김 {c['s']:.2f} → {min(j['t'] for j in c['jump']) - 0.1:.2f}  {c['text']}")
            c["s"] = min(j["t"] for j in c["jump"]) - 0.1
        if fit and not c.get("pos") and not c.get("size"):
            c["size"], c["text"] = fit_caption(c)
        body = A.styled(c["text"].replace("\\N", "\n")).replace("\n", "\\N")
        if c.get("wave"):   # 웨이브(꼬물꼬물) 자막: 글자마다 출렁이고 위상이 한 글자씩 밀린다. 여러 줄(\N)·하단 정렬·사라지는 페이드·크기 지원
            glyphs, top, lh = glyph_layout(c)
            amp, period, step = c.get("wave_amp", 16), c.get("wave_period", 0.5), c.get("wave_phase", 0.8)
            rot, dxa = c.get("wave_rot", 0), c.get("wave_dx", 0)   # 글자 기울기(도)·좌우 출렁임(px)
            # settle: 글자가 하나씩 자리잡는 효과.
            # 계속 출렁이지 않는다 — ① 글자가 한 글자씩(0.045초 간격) 아래에서 올라와 0.35초에 자리잡으며 같이 페이드인하고,
            # ② 자리잡은 뒤엔 글자마다 높이·기울기가 조금씩 다른 채로 가만히 있다(손글씨 느낌, 위아래 ±5%·기울기 ±2.5°). 사라질 땐 페이드 없이 바로 바뀜.
            settle = c.get("settle")
            if settle:
                sz = c.get("size", csize)
                st = settle if isinstance(settle, dict) else {}
                s_rise, s_rise_t, s_fade_t, s_stag = st.get("rise", 0.28) * sz, st.get("rise_t", 0.35), st.get("fade_t", 0.35), st.get("stagger", 0.045)
                s_amp, s_tilt = st.get("amp", 0.055) * sz, st.get("tilt", 2.5)
                jit = random.Random(round(c["s"] * 100))
                pat_y, pat_r = [-0.9, 0.9, 0.5, -0.9, -0.5, 0.9], [-1.0, 0.8, 0.4, -0.8, -0.4, 1.0]
                static_dy = [s_amp * (pat_y[k % 6] + jit.uniform(-0.2, 0.2)) for k in range(max(g[3] for g in glyphs) + 1)]
                static_rz = [s_tilt * (pat_r[k % 6] + jit.uniform(-0.2, 0.2)) for k in range(max(g[3] for g in glyphs) + 1)]
            fs = f"\\fs{c['size']}\\bord{cline * c['size'] / csize:.1f}" if c.get("size") else ""
            e_end, fl = fade_plan(c)
            t = c["s"]
            while t < e_end - 1e-6:
                e = min(t + 1 / 30, e_end)
                alpha = (f"\\alpha&H{round(min(max((t - (e_end - fl)) / fl, 0), 1) * 255):02X}&"
                         if fl and e > e_end - fl else "")
                if not alpha and fade_d and not c.get("no_text_fade"):   # 영상 끝 페이드아웃과 같이 투명해진다
                    alpha = alpha_ramp(t, e, fend, fade_d)
                for r, ch, mid, k in glyphs:
                    al = alpha
                    if settle:   # 한 글자씩 올라와 자리잡기 (ease-out) + 같이 페이드인, 그 뒤엔 글자마다 다른 높이·기울기로 가만히
                        te = t - c["s"] - k * s_stag
                        ea = 1 - (1 - min(max(te / s_rise_t, 0), 1)) ** 3
                        dy, dx, rz = static_dy[k] + (1 - ea) * s_rise, 0, static_rz[k]
                        if not alpha and te < s_fade_t:
                            al = f"\\alpha&H{round((1 - min(max(te / s_fade_t, 0), 1)) * 255):02X}&"
                    else:
                        ph = 2 * math.pi * (t - c["s"]) / period - k * step
                        dy, dx, rz = amp * math.sin(ph), dxa * math.cos(ph * 1.3), rot * math.sin(ph * 1.7 + 1.0)
                    tags = f"\\an8\\pos({mid + dx:.1f},{top + r * lh + dy:.1f})\\frz{rz:.1f}{fs}{al}"
                    for lay, extra in (ring_styles(c) if c.get("ring") else [(1, "")]):   # ring: 글자마다 두 겹(바깥 테두리 + 글자색·흰 테두리)
                        lines.append(f"Dialogue: {lay},{A.ass_time(t)},{A.ass_time(e)},Caption,,0,0,0,,"
                                     f"{{{tags}{extra}}}{A.ass_escape(ch)}")
                t = e
            continue
        if c.get("꼬물꼬물") or c.get("boil"):   # 꼬물꼬물 자막(= boil): 일정 간격(기본 0.2초 = 5fps)마다 글자 하나하나의 자리·기울기를 아주 조금씩 다시 흔든다
            # 30fps 기준 6프레임마다 한 번씩 글자 위치가 1~2px(글자 크기의 약 2%)
            # 끊겨 바뀌고, 글자 덩이별로 따로 움직이되 전체가 같이 움직이는 몫도 섞여 있다. 부드러운 사인파가 아니라 끊기는 지터.
            glyphs, top, lh = glyph_layout(c)
            size_px = c.get("size", csize)
            hold = c.get("boil_hold", 0.2)
            amp, blk = c.get("boil_amp", 0.02) * size_px, c.get("boil_block", 0.01) * size_px   # 글자별·전체 몫 (글자 크기 비율)
            rot = c.get("boil_rot", 1.0)   # 글자 기울기 ±도
            fs = f"\\fs{c['size']}\\bord{cline * c['size'] / csize:.1f}" if c.get("size") else ""
            rng = random.Random(round(c["s"] * 100))
            e_end, fl = fade_plan(c)
            t, first = c["s"], True
            while t < e_end - 1e-6:
                e = min(t + hold, e_end)
                bx, by = rng.uniform(-blk, blk), rng.uniform(-blk, blk)
                ramp = alpha_ramp(t, e, e_end, fl)
                for r, ch, mid, k in glyphs:
                    dx, dy = bx + rng.uniform(-amp, amp), by + rng.uniform(-amp, amp)
                    tags = (f"\\an8\\pos({mid + dx:.1f},{top + r * lh + dy:.1f})\\frz{rng.uniform(-rot, rot):.1f}"
                            f"{fs}{pop_in if first else ''}{ramp}")
                    lines.append(f"Dialogue: 1,{A.ass_time(t)},{A.ass_time(e)},Caption,,0,0,0,,"
                                 f"{{{tags}}}{A.ass_escape(ch)}")
                t, first = e, False
            continue
        if c.get("shake"):   # 흔들리는 자막: 0.05초마다 위치·기울기를 조금씩 바꾼 같은 자막을 이어 붙인다
            rng = random.Random(round(c["s"] * 100))
            amp = c.get("shake_amp", 8)   # 위치 흔들림(px, 소수 가능)
            rotmax = c.get("shake_rot", min(2.5, amp * 0.3125))   # 기울기 ±도: 흔들림 8 이상은 2.5°, 그보다 약하면 같이 줄어든다
            step = c.get("shake_step", 0.05)   # 흔들림 속도: 이 간격(초)마다 위치를 새로 뽑는다. 작을수록 빠르게, 클수록(0.15~0.3) 천천히 끊겨 흔들린다
            if c.get("pos"):
                an, (x, y) = (4 if c.get("left", cfg.get("pos_left")) else 5), c["pos"]   # left: pos 의 x 가 글자 왼쪽 끝 (왼쪽 정렬)
            elif caption_bottom:   # 영상 칸 안쪽 하단 (말소리 자막과 같은 자리, 아래 정렬)
                an, x, y = 2, W // 2, caption_bottom
            else:
                an, x, y = 8, W // 2, caption_y
            # 글자 크기를 따로 주면 외곽선도 같은 비율로 굵게 (큰 글자에 가는 테두리가 붙으면 얇아 보인다)
            size = f"\\fs{c['size']}\\bord{cline * c['size'] / csize:.1f}" if c.get("size") else ""
            e_end, fl = fade_plan(c)   # 사라질 땐 조각마다 투명도를 올려 서서히 사라지게 한다
            # shake_smooth: 랜덤으로 끊겨 튀는 대신 부드럽게 일렁인다 — 위치·기울기가 서로 다른 느린 사인파 두 개를 섞은 값(1/30초마다 갱신).
            # shake_step 이 한 번 오가는 시간(기본 0.3초)이라 클수록 더 천천히 일렁인다. 세기(amp·rot)는 그대로 최대 진폭.
            smooth = c.get("shake_smooth")
            letters = c.get("shake_letters")   # 글자마다 따로 흔든다 (기본은 자막 전체가 한 덩어리로 같이)
            if smooth:
                step = 1 / 30
                fb = 1 / (2 * c.get("shake_step", 0.3))

            def new_phases():
                return [rng.uniform(0, 2 * math.pi) for _ in range(6)]

            def sway(phs, i, f, tt):
                return 0.6 * math.sin(2 * math.pi * f * tt + phs[i]) + 0.4 * math.sin(2 * math.pi * 1.61 * f * tt + phs[i + 1])

            def motion(phs, tt):   # (가로, 세로, 기울기) 변화
                if smooth:
                    return amp * sway(phs, 0, fb, tt), amp * sway(phs, 2, fb * 1.13, tt), rotmax * sway(phs, 4, fb * 0.87, tt)
                return rng.uniform(-amp, amp), rng.uniform(-amp, amp), rng.uniform(-rotmax, rotmax)

            if letters:
                glyphs, gtop, glh = glyph_layout(c)
                gph = [new_phases() for _ in glyphs]   # 글자마다 위상이 달라 서로 다르게 일렁인다
            else:
                lump_ph = new_phases() if smooth else None
            t = c["s"]
            while t < e_end - 1e-6:
                e = min(t + step, e_end)
                # 자막 자체의 사라짐 → 없으면 영상 끝 페이드아웃(fade_text_out)과 같은 속도로 투명해진다
                alpha = alpha_ramp(t, e, e_end, fl) or (alpha_ramp(t, e, fend, fade_d) if fade_d else "")
                tt = t - c["s"]
                if letters:
                    for (r, ch, mid, k), phs in zip(glyphs, gph):
                        dx, dy, rz = motion(phs, tt)
                        tags = f"\\an8\\pos({mid + dx:.1f},{gtop + r * glh + dy:.1f})\\frz{rz:.2f}{size}{alpha}"
                        lines.append(f"Dialogue: 1,{A.ass_time(t)},{A.ass_time(e)},Caption,,0,0,0,,"
                                     f"{{{tags}}}{A.ass_escape(ch)}")
                else:
                    dx, dy, rz = motion(lump_ph, tt)
                    tags = f"\\an{an}\\pos({x + dx:.1f},{y + dy:.1f})\\frz{rz:.2f}{size}{alpha}"
                    lines.append(f"Dialogue: 1,{A.ass_time(t)},{A.ass_time(e)},Caption,,0,0,0,,{{{tags}}}{body}")
                t = e
            continue
        if c.get("pos"):
            x, y = c["pos"]
            size = f"\\fs{c['size']}" if c.get("size") else ""
            fo = round(c.get("fade_out", 0) * 1000)   # 영상 끝 페이드아웃과 같이 사라지게 (영상 fade_out 값과 맞춘다)
            pop = "\\fscx60\\fscy60\\t(0,150,\\fscx100\\fscy100)" if c.get("pop") else ""   # 등장 효과: 60% → 100% 로 톡 커진다
            fi = round(c.get("fade_in", 0.12) * 1000)   # 등장 페이드 길이(초). 시작 문구처럼 천천히 뜨게 할 때 늘린다
            an = 4 if c.get("left", cfg.get("pos_left")) else 5   # pos_left: pos 자막을 전부 왼쪽 정렬(x = 글자 왼쪽 끝). 자막마다 "left": false 로 가운데 정렬로 되돌린다
            ul = "\\u1" if c.get("underline") else ""   # underline: true → 그 자막 전체에 밑줄
            place = f"\\pos({x},{y})"
            mv = c.get("move")   # 밀리기: {"from": [x, y], "t": [시작, 끝]} — 자막 시작 기준 초, from 자리에서 시작해 그 구간 동안 pos 자리로 미끄러진다
            if mv:
                place = f"\\move({mv['from'][0]},{mv['from'][1]},{x},{y},{round(mv['t'][0] * 1000)},{round(mv['t'][1] * 1000)})"
            lc = c.get("launch")   # 발사: {"from": [입 x, y], "dur": 0.3, "scale": 0.15} — 그 자리에서 작게 튀어나와 커지면서 pos 자리로 날아가 박힌다
            if lc:                  # "to": [x, y] 를 주면 pos 대신 그 자리(화면 밖도 됨)로 날아간다, "grow": 커지는 시간(초, 기본 dur), "scale_to": 다 커졌을 때 배율
                ld = round(lc.get("dur", 0.3) * 1000)
                gd = round(lc.get("grow", lc.get("dur", 0.3)) * 1000)
                s0, s1 = round(lc.get("scale", 0.15) * 100), round(lc.get("scale_to", 1.0) * 100)
                tx, ty = lc.get("to", [x, y])
                place = f"\\move({lc['from'][0]},{lc['from'][1]},{tx},{ty},0,{ld})"
                pop = f"\\fscx{s0}\\fscy{s0}\\t(0,{gd},{lc.get('ease', 0.6)},\\fscx{s1}\\fscy{s1})"   # ease < 1: 처음에 빠르게 커지고 끝에서 느려진다
                fi = min(fi, 40)
            rot = f"\\frz{c['rot']}" if c.get("rot") is not None else ""   # rot: 글자 기울기(도, 반시계 +). launch 로 대각선으로 날릴 때 진행 방향에 맞춘다
            nowrap = "\\q2" if c.get("nowrap") else ""   # nowrap: 화면보다 긴 한 줄을 자동으로 접지 않는다 (화면을 가로질러 지나가는 자막용)
            tags = f"\\an{an}{place}{rot}{size}{pop}{ul}{nowrap}\\fad({fi},{fo})"
        else:
            fs = f"\\fs{c['size']}\\bord{cline * c['size'] / csize:.1f}" if c.get("size") else ""
            tags = (f"\\an2\\pos({W // 2},{caption_bottom}){fs}{pop_in}" if caption_bottom
                    else f"\\an8\\pos({W // 2},{caption_y}){fs}{pop_in}")
        e_end, fl = fade_plan(c)
        if fl:
            tags += f"\\fad(0,{round(fl * 1000)})"
        if fade_d and e_end > fend - fade_d and not c.get("no_text_fade"):   # no_text_fade: 끝 페이드아웃 중에 떠야 하는 문구는 영상과 같이 투명해지지 않는다
            tags += text_fade(c["s"])
        if c.get("jump") and not c.get("pos"):   # 글자 점프: [{"ch": "몇", "n": 1, "t": 완성본 시각}] — 그 글자만 위로 톡 튀었다가 제자리로
            jp = cfg.get("jump_style", {})
            jh, jd = jp.get("height", 0.3) * c.get("size", csize), jp.get("dur", 0.3)
            glyphs, gtop, glh = glyph_layout(c)
            fs = f"\\fs{c['size']}\\bord{cline * c['size'] / csize:.1f}" if c.get("size") else ""
            flat = "".join(c["text"].split("\\N"))   # glyph_layout 의 글자 순서 k 와 같은 줄 (줄바꿈 뺀 글)
            for j in c["jump"]:
                word, nth = j["ch"], j.get("n", 1)   # ch 는 한 글자 또는 낱말 — 낱말이면 그 글자들이 한 덩어리로 같이 뛴다
                starts = [i for i in range(len(flat)) if flat.startswith(word, i)]
                k0 = starts[nth - 1]
                gs = [x for x in glyphs if k0 <= x[3] < k0 + len(word)]
                # ASS 시각은 1/100초로 반올림되므로 모든 경계를 반올림한 값으로 맞춘다 — 안 맞추면 원래 글자가 숨는 순간과
                # 점프 글자가 뜨는 순간이 몇 ms 어긋나 한 프레임 동안 글자가 사라진다
                t0, t1 = round(j["t"], 2), round(min(j["t"] + jd, e_end), 2)
                # 원래 줄에서 그 글자(낱말)만 점프하는 동안 투명하게 (n 번째, 태그 {} 밖에서 센다)
                cnt, depth = 0, 0
                for pos, chr_ in enumerate(body):
                    depth += chr_ == "{"
                    depth -= chr_ == "}"
                    if not depth and body.startswith(word, pos):
                        cnt += 1
                        if cnt == nth:
                            # 원래 글자는 점프 글자가 뜬 뒤 20ms 에 숨고, 점프가 끝나기 20ms 전에 다시 보인다 (그 사이엔 같은 자리에 겹쳐 티가 안 난다)
                            a0, a1 = round((t0 - round(c["s"], 2)) * 1000) + 20, round((t1 - round(c["s"], 2)) * 1000) - 20
                            body = (body[:pos] + f"{{\\alpha&H00&\\t({a0},{a0 + 1},\\alpha&HFF&)\\t({a1},{a1 + 1},\\alpha&H00&)}}"
                                    + word + "{\\alpha&H00&}" + body[pos + len(word):])
                            break
                t = t0
                while t < t1 - 1e-6:
                    e = min(t + 1 / 60, t1)
                    u = (t + e) / 2 - t0
                    dy = -jh * math.sin(math.pi * min(u / jd, 1))   # 반원 궤적: 빠르게 올라갔다 내려옴
                    for g in gs:
                        lines.append(f"Dialogue: 2,{A.ass_time(t)},{A.ass_time(e)},Caption,,0,0,0,,"
                                     f"{{\\an8\\pos({g[2]:.1f},{gtop + g[0] * glh + dy:.1f}){fs}}}{A.ass_escape(g[1])}")
                    t = e
        if c.get("ring"):
            for lay, extra in ring_styles(c):
                lines.append(f"Dialogue: {lay},{A.ass_time(c['s'])},{A.ass_time(e_end)},Caption,,0,0,0,,{{{tags}{extra}}}{body}")
            continue
        lines.append(f"Dialogue: 1,{A.ass_time(c['s'])},{A.ass_time(e_end)},Caption,,0,0,0,,{{{tags}}}{body}")
    own = {}
    for c, a, b in zip(caps, starts, starts[1:] + [len(lines)]):
        if not c.get("font") or a == b:
            continue
        name = str(c["font"]).replace(",", " ").replace("\n", " ")
        style = own.setdefault(name, f"Caption{len(own) + 1}")
        for i in range(a, b):   # 빈 글자 채우기(Black Han Sans)는 기본 글꼴에만 필요하다
            lines[i] = lines[i].replace(",Caption,", f",{style},", 1).replace("{\\fnBlack Han Sans}", "").replace("{\\fn}", "")
    base_style = next(h for h in head if h.startswith("Style: Caption,"))
    at = head.index(base_style) + 1
    head[at:at] = [base_style.replace(f"Style: Caption,{f['caption']},", f"Style: {style},{name},", 1) for name, style in own.items()]
    # 길이 0 (시작 = 끝) 인 줄은 버린다 — 흔들림 조각 끝에서 생기는데, 이게 하나라도 있으면 libass(ffmpeg subtitles)가
    # 영상 맨 앞(0초) 자막을 통째로 안 그린다
    lines = [l for l in lines if not (l.startswith("Dialogue:") and l.split(",")[1] == l.split(",")[2])]
    return "\n".join(head + lines) + "\n"


def voice_run_end(voice, t, min_gap=0.12):
    """완성본 목소리(16kHz)에서 t 이후 말소리가 이어지는 끝 시각 — min_gap 이상 조용해지면 끝난 것으로 본다."""
    hop = A.SR // 100
    n = len(voice) // hop
    db = np.array([20 * np.log10(np.sqrt(np.mean(voice[i * hop:(i + 1) * hop] ** 2)) + 1e-9) for i in range(n)])
    quiet = db < max(np.percentile(db, 95) - 30, -50)
    i = min(int(round(t * 100)), n - 1)
    last, run = i, 0
    for j in range(i, n):
        if quiet[j]:
            run += 1
            if run >= int(min_gap * 100):
                break
        else:
            last, run = j, 0
    return (last + 1) / 100


def timed_captions(cfg, items, total):
    """captions → 완성본 시각. align=true 인 말소리 자막은 완성본 목소리에 강제 정렬한다."""
    caps = []
    for c in cfg.get("captions", []):
        s, e = out_time(items, c["item"], c["s"]), end_time(items, c)
        caps.append({**c, "s": s, "e": e})
    speech = sorted((c for c in caps if c.get("align")), key=lambda c: c["s"])
    delay = cfg.get("caption_delay", 0.0)   # 말소리 자막(align)을 정렬된 시각보다 이만큼(초) 늦게 띄운다 (효과 자막은 그대로)
    if speech:
        voice = np.concatenate([np.concatenate([np.zeros(int(round((it["gap"] + it["lead"]) * A.SR)), np.float32),
                                                A.load_audio(it["vocals"], it["a"], it["b"]),
                                                np.zeros(int(round(it["tail"] * A.SR)), np.float32)])
                                if it["vocals"] is not None
                                else np.zeros(int(round((it["gap"] + it["dd"]) * A.SR)), np.float32) for it in items])
        # align_text: 정렬에만 쓰는 문구 — 화면에 보일 "ㅋㅋㅋ"·"ㅎ" 같은 소리 없는 글자는 정렬을 흐트러뜨리니 빼고 적는다
        timed = A.align_captions([(c["s"], c["e"], c.get("align_text", c["text"])) for c in speech], voice)
        # 끝 지연: 기본은 시작과 같은 caption_delay. caption_end_delay 를 따로 주면 끝만 그만큼 민다
        # (예: 시작은 -0.32 로 말보다 먼저 띄우되 끝은 0 → 말이 다 끝난 뒤에 사라지기 시작한다).
        # 바로 다음 말소리 자막과는 겹치지 않게 다음 자막 시작에서 끊는다.
        end_delay = cfg.get("caption_end_delay", delay)
        for k, (c, (s, e, _, ok)) in enumerate(zip(speech, timed)):
            if not ok:
                print(f"  ⚠ 자막 정렬 실패 (적은 시각 사용): {c['text']}")
            elif abs(s - c["s"]) > 0.4:
                print(f"  자막 시각 보정 {c['s']:6.2f} → {s:6.2f}  {c['text']}")
            if ok and cfg.get("caption_until_voice_end"):
                # 정렬이 알려 주는 끝은 마지막 글자의 끝이라 실제 말 끝(여운)보다 이르다 → 그 뒤로 말소리가 이어지는 끝까지 늘린다
                e = max(e, voice_run_end(voice, max(s, e - 0.2)))
            c["s"] = s + delay
            c["e"] = e + end_delay
            if k + 1 < len(timed):
                c["e"] = min(c["e"], timed[k + 1][0] + delay)
    # group: 같은 group 값의 자막(단어 단위로 하나씩 뜨는 키네틱 자막)은 문장이 끝날 때 함께 사라진다.
    # 끝 = 그 묶음의 마지막 단어가 끝난 시각 + group_hold, 다음 묶음이 시작하면 그 직전에 끊는다.
    groups = {}
    for c in caps:
        if c.get("group") is not None:
            groups.setdefault(c["group"], []).append(c)
    ordered = sorted(groups.values(), key=lambda g: min(c["s"] for c in g))
    for k, g in enumerate(ordered):
        end = max(c["e"] for c in g) + cfg.get("group_hold", 0.0)
        if any(c.get("hold_to_end") for c in g):   # hold_to_end: 영상 끝까지 유지 (끝 페이드아웃 때 영상·제목과 같이 흐려지게)
            end = total
        if k + 1 < len(ordered):
            end = min(end, min(c["s"] for c in ordered[k + 1]) - 0.02)
        for c in g:
            c["e"] = max(end, c["s"] + 0.1)
    for k, c in enumerate(caps):   # 정렬 못 하는 자막(ㅋㅋ 등)을 앞뒤 자막에 이어 붙인다 (앞 자막 끝이 바뀌어도 따라가게)
        if c.get("follow") and k > 0:
            c["s"] = caps[k - 1]["e"] + 0.02   # 바로 앞 자막(목록 순서)이 끝나자마자 시작
        if c.get("until_next") and k + 1 < len(caps):
            c["e"] = caps[k + 1]["s"] - 0.01   # 바로 다음 자막(목록 순서) 직전까지 유지
    for c in caps:
        c["s"], c["e"] = max(c["s"], 0.0), min(c["e"], total)
    # 아래 말소리 자막(pos 없음)끼리는 겹치지 않게: 앞 자막은 다음 자막이 뜨는 순간 끝난다 (시각을 고정한 자막 앞의
    # 정렬 자막이 말소리 끝까지 늘어나 두 줄이 겹쳐 보였다)
    bottom = sorted([c for c in caps if not c.get("pos")], key=lambda c: c["s"])
    for a, b in zip(bottom, bottom[1:]):
        if a["e"] > b["s"] > a["s"]:
            a["e"] = b["s"]
    return sorted(caps, key=lambda c: c["s"])


def make_warp_layer(cfg, items, caps, total, bubbles, base, stem, fps, size):
    """뒤틀기(꿈틀거리는 자막): 자막 `"warp": true` 를 따로 그린 투명 레이어에 노이즈 변위(Premiere '뒤틀기 범위'/Turbulent Displace 의 뒤틀기)를 건다.
    양 20·크기 20 + 시간 포스터화 5fps → 노이즈가 0.2초마다 바뀌어 글자 윤곽이 꿈틀거린다.
    cfg["warp"] = {"amount": 3.5, "size": 36, "fps": 5} — amount = 변위 px(±), size = 노이즈 덩어리 px. 높이 약 160px 글자에서 잰 실제 흔들림은 ±5px·덩어리 약 60px 정도(Premiere 양20·크기20 은 이보다 약하게 나옴)라 글자 높이에 비례해 줄여 쓴다. 색 레이어와 알파(흰 실루엣) 레이어를 같은 변위로 휘게 한 뒤 합쳐 .mov(argb) 로 낸다."""
    import re
    W, H = size
    wp = cfg.get("warp") if isinstance(cfg.get("warp"), dict) else {}
    amount, nsize, nfps = wp.get("amount", 20), wp.get("size", 20), wp.get("fps", 5)
    txt = build_ass(cfg, items, caps, total, bubbles, mode="warp")
    (base / f"{stem}.warp.ass").write_text(txt, encoding="utf-8")
    m = re.sub(r"\\c&H[0-9A-Fa-f]{6}&", lambda _: "\\c&HFFFFFF&", txt)
    m = re.sub(r"\\3c&H[0-9A-Fa-f]{6}&", lambda _: "\\3c&HFFFFFF&", m)
    out_lines = []
    for ln in m.split("\n"):   # 알파 레이어: 글자·테두리·그림자 전부 흰색 (그림자는 반투명)
        if ln.startswith("Style: Caption"):
            f = ln.split(",")
            f[5], f[6] = "&H00FFFFFF", "&H80FFFFFF"
            ln = ",".join(f)
        out_lines.append(ln)
    (base / f"{stem}.warpm.ass").write_text("\n".join(out_lines), encoding="utf-8")
    fonts = A.fonts_arg(base)
    nx, ny = max(2, round(W / nsize)), max(2, round(H / nsize))

    def noise(w, h):   # 작은 랜덤 격자를 부드럽게 키운 노이즈 = 크기 nsize px 의 덩어리, 128 = 변위 없음, ±amount px
        return (f"nullsrc=s={w}x{h}:r={nfps}:d={total:.3f},format=gray,geq=lum='128+{amount}*2*(random(1)-0.5)',"
                f"scale={W}:{H}:flags=bicubic,fps={fps},format=gray")
    sub = lambda f: f"color=c=black:s={W}x{H}:r={fps}:d={total:.3f},format=rgb24,subtitles=filename={A.filter_arg(f)}:fontsdir={fonts}"
    graph = ";".join([
        f"{sub(stem + '.warp.ass')},format=gbrp[c0]",
        f"{sub(stem + '.warpm.ass')},format=gray[m0]",
        f"{noise(nx, ny)}[xn]", f"{noise(nx + 1, ny + 1)}[yn]",   # x·y 노이즈가 같아지지 않게 격자 크기를 한 칸 다르게
        "[xn]split=2[xa][xb]", "[yn]split=2[ya][yb]",
        "[xa]format=gbrp[xc]", "[ya]format=gbrp[yc]",
        "[c0][xc][yc]displace=edge=blank[c1]",
        "[m0][xb][yb]displace=edge=blank[m1]",
        "[c1][m1]alphamerge[out]"])
    out = base / f"{stem}.warp.mov"
    subprocess.run(["ffmpeg", "-hide_banner", "-y", "-loglevel", "warning", "-filter_complex", graph, "-map", "[out]",
                    "-c:v", "qtrle", "-pix_fmt", "argb", "-r", str(fps), str(out)], cwd=base, check=True)
    return out


def bubble_layout(cfg, base, items):
    """comments → 말풍선 이미지를 그 클립 overlays 에 넣고, 글자 자리 목록을 돌려준다. (AICut 미리보기도 같이 쓴다)"""
    bubbles = []   # 청자 댓글 말풍선: 이미지는 그 클립의 overlays 로, 글자는 ASS 로
    frames = {}   # bubble_image: 사용자가 준 말풍선 틀을 쓰면 글자만 그 안쪽 가운데에 얹는다 (없으면 직접 그린 말풍선)

    def bubble_frame(width):   # 폭별로 한 번씩만 만든다 — 긴 댓글은 댓글에 "width" 를 줘서 말풍선을 키운다
        if width not in frames:
            png = base / "_bubbles" / f"frame_{width}.png"
            frames[width] = (png, *frame_bubble(base / cfg["bubble_image"], png, width))
        return frames[width]

    for k, cm in enumerate(cfg.get("comments", [])):
        if cfg.get("bubble_image"):
            png, bw, bh, tx, ty = bubble_frame(cm.get("width", cfg.get("bubble_width", 400)))
        else:
            text_w = sum(char_advances(cm["text"], {**A.FONTS, **cfg.get("fonts", {})}["caption"], cfg.get("bubble_size", 46)))
            png = base / "_bubbles" / f"{k}.png"
            bw, bh, tx, ty = make_bubble(png, text_w)
        x, y = cm["pos"]   # 말풍선 이미지의 왼쪽 위 (화면 px)
        items[cm["item"]].setdefault("overlays", []).append(
            {"img": str(png), "t": [cm["s"], cm["e"]], "fade": [0.12, 0.15], "x": x, "y": y, "w": bw})
        bubbles.append({"s": out_time(items, cm["item"], cm["s"]), "e": out_time(items, cm["item"], cm["e"]),
                        "text": cm["text"], "x": x + tx, "y": y + ty, "size": cm.get("size")})
    return bubbles


def top_fade(w, h, soft, path):
    """위쪽 soft px 만 부드럽게(smoothstep) 비치고 나머지는 불투명한 흑백 마스크"""
    from PIL import Image
    p = np.clip((np.arange(h) + 0.5) / soft, 0, 1)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.repeat((255 * p * p * (3 - 2 * p)).round().astype(np.uint8)[:, None], w, axis=1)).save(path)
    return path


def spill_overlays(items):
    """span 짤을 뒤 클립에도 이어서 얹는다 (그 클립의 소스 시각으로 바꾼 사본). AICut 의 overlaysOn 과 같은 계산."""
    zero = [it["off"] + it["lead"] - it["a"] for it in items]   # 완성본 시각 = 소스 시각 + zero
    out = []
    for m, it in enumerate(items):
        more = []
        for n in range(m):
            for ov in items[n].get("overlays", []):
                by = zero[n] - zero[m]
                t0, t1 = ov["t"][0] + by, ov["t"][1] + by
                if not ov.get("span") or t0 >= it["b"] or t1 <= it["a"]:
                    continue
                fi, fo = ov.get("fade", [0.15, 0])
                c = {**ov, "t": [t0, t1], "fade": [0 if t0 < it["a"] else fi, min(fo, t1 - it["a"])]}
                if ov.get("video"):
                    c["video_t0"] = ov.get("video_t0", 0) + by
                for key in ("track", "w_track"):
                    if ov.get(key):
                        c[key] = [[p[0] + by, *p[1:]] for p in ov[key]]
                more.append(c)
        own = []
        for ov in it.get("overlays", []):   # 클립의 처음(끝)에 딱 맞춘 짤이 프레임 반올림 때문에 한 프레임 비지 않게 한다
            t0, t1 = ov["t"]
            t0 = min(t0, it["a"]) if t0 <= float(it["in"]) + 1e-3 else t0
            t1 = max(t1, it["b"]) if t1 >= float(it["out"]) - 1e-3 else t1
            own.append({**ov, "t": [t0, t1]})
        out.append(more + own)
    for it, l in zip(items, out):
        it["overlays"] = l


def until(items, fps, end):
    """완성본 시각 end 까지만 필요한 클립. 뒤 클립은 빼고 걸친 클립은 거기서 끝낸다.
    구간 렌더에서 뒤쪽 입력을 남긴 채 출력만 끊으면 ffmpeg 가 끝내지 못하고 멈출 때가 많다."""
    keep = [dict(it) for it in items if it["off"] - it["gap"] < end - 1e-6] or [dict(items[0])]
    it = keep[-1]
    need = max(np.ceil((end - it["off"] - it["lead"]) * float(fps) - 1e-6), 2) / float(fps)
    need = max(need, float(it.get("xfade", 0)) + 2 / float(fps))   # 앞 클립과 겹치는 동안은 있어야 한다
    if need < it["d"] - 1e-6:
        it.update(whole=it["d"], d=need, b=it["a"] + need, tail=0.0, dd=need + it["lead"])
        it["overlays"] = [ov for ov in it.get("overlays", []) if ov["t"][0] < it["b"]]
    return keep


def render(cfg, base, stem, part=None, progress=None):
    """part = {"range": [시작, 끝], "height": 960, "out": 경로} → 그 구간만 낮은 화질로 (AICut의 구간 렌더). 없으면 완성본.
    progress(초) = 완성본 기준으로 몇 초까지 만들었는지 알려 준다."""
    W, H = cfg.get("size", [A.W, A.H])   # 세로 쇼츠 1080×1920 (기본) / 롱폼은 [1920, 1080] + title_band 0
    items, total, fps = resolve(cfg, base)
    ok = check_items(items)
    band = cfg.get("title_band", 300)
    vh = cfg.get("video_h", H - band)   # 영상 높이. 기본은 띠 아래 전부, 줄이면 아래도 검은 띠가 남는다 (위·아래 띠 쇼츠)
    pad = f",pad={W}:{H}:0:{band}:black" if band else ""
    caps = timed_captions(cfg, items, total)
    bubbles = bubble_layout(cfg, base, items)
    spill_overlays(items)
    ass = base / f"{stem}.ass"
    warp_caps = [c for c in caps if c.get("warp")]
    ass.write_text(build_ass(cfg, items, caps, total, bubbles, mode="main" if warp_caps else "all"), encoding="utf-8")
    warp_layer = make_warp_layer(cfg, items, caps, total, bubbles, base, stem, fps, (W, H)) if warp_caps else None

    every, stop = items, []   # 구간 렌더: 겹쳐 얹는 층도 구간 끝까지만 읽는다
    if part:
        p1 = min(max(part["range"][1], 3.5), total)   # 음량 맞추기(loudnorm)는 3초가 넘어야 완성본과 같은 크기로 나온다
        items, stop = until(items, fps, p1), ["-t", f"{p1:.3f}"]
    inputs, graph = [], []

    def add_input(*args):
        inputs.extend(args)
        return inputs.count("-i") - 1

    for it in items:
        i, a, d = it["n"], it["a"], it["d"]
        vi = add_input("-ss", f"{a:.4f}", "-t", f"{d:.4f}", "-i", str(it["path"]))
        chain = f"[{vi}:v]setpts=PTS-STARTPTS,fps={fps}"
        layout = it.get("layout", "fill" if it["kind"] == "clip" else "cover")
        # mask 항목: [x0,y0,x1,y1] (클립 내내) 또는 {"rect": [...], "t": [시작, 끝], "feather": px} (그 소스 시각에만)
        masks = [(m["rect"], m.get("t"), m.get("feather", 48)) if isinstance(m, dict) else (m, None, 48)
                 for m in it.get("mask", [])]
        masks = [mk for mk in masks if mk[1] is None or (mk[1][0] < a + d and mk[1][1] > a)]
        if masks:
            # 방송 오버레이(채팅창·후원 알림) 자리를 그 자리의 원래 배경(프레임 중앙값)으로 덮는다 — 카메라가 고정일 때만
            graph.append(f"{chain}[m{i}_0]")
            for k, (m, tt, fe) in enumerate(masks):
                rect = [round(v * (it["sw"] if j % 2 == 0 else it["sh"]) / 2) * 2 for j, v in enumerate(m)]
                png = A.clean_plate(it["path"], a, a + it.get("whole", d), rect, (it["sw"], it["sh"]), base / "_plates" / f"{i}_{k}.png",
                                    feather=fe)
                pi = add_input("-loop", "1", "-framerate", str(fps), "-t", f"{d:.4f}", "-i", str(png))
                en = f":enable='between(t,{max(tt[0] - a, 0):.3f},{tt[1] - a:.3f})'" if tt else ""
                graph.append(f"[m{i}_{k}][{pi}:v]overlay={rect[0]}:{rect[1]}:shortest=1{en}[m{i}_{k + 1}]")
            chain = f"[m{i}_{len(masks)}]null"
        cam = it.get("cam")   # 장면 캡처: 원본의 다른 네모를 하나 더 잘라 위에 얹는다 (아래 overlays 보다 먼저)
        if cam:
            graph.append(f"{chain},split[cv{i}][cs{i}]")
            chain = f"[cv{i}]null"
        if layout == "fill":
            cy0, cy1 = it.get("crop_y", [0, it["sh"]])   # 위아래를 잘라 낼 때 남길 세로 범위(px) — 자른 높이에 맞춰 가로폭도 정해진다
            ch = round((cy1 - cy0) / 2) * 2
            cw = min(it["sw"], round(ch * W / vh / 2) * 2)
            track = it.get("track_x", [0.0, 1.0])
            c = A.subject_x(it["path"], a, a + it.get("whole", d), track) if it.get("track", True) else None
            c = c if c is not None else it.get("focus_x", 0.5)
            cx = round(min(max(c * it["sw"] - cw / 2, 0), it["sw"] - cw))
            print(f"[{i}] 캐릭터 가로 위치 {c:.2f} → 자르기 x={cx} y={cy0} ({cw}×{ch})")
            moves = it.get("focus_moves")   # [[소스 시각 시작, 끝, 가로 위치(0~1)], ...]: 그 시간에 걸쳐 부드럽게(smoothstep) 초점을 옮긴다
            if moves:
                cx_expr, prev = f"{cx}", cx
                for m0, m1, mc in moves:
                    nx = round(min(max(mc * it["sw"] - cw / 2, 0), it["sw"] - cw))
                    p = f"clip((t-{m0 - a:.3f})/{m1 - m0:.3f},0,1)"
                    cx_expr += f"+({nx - prev})*({p})*({p})*(3-2*({p}))"
                    prev = nx
                cx = f"'{cx_expr}'"   # 프레임마다 계산 (t 는 클립 시작부터의 초)
                print(f"[{i}] 초점 이동 {len(moves)}회")
            crop_chain = f"crop={cw}:{ch}:{cx}:{cy0},scale={W}:{vh}"
            views = it.get("views")   # {"base": [중심x, 중심y, 한 변], "moves": [[소스 시각 시작, 끝, [중심x, 중심y, 한 변]], ...]} (소스 px) — 확대(줌)까지 부드럽게 옮기는 카메라 이동
            if views:
                base_v, mv = views["base"], views.get("moves", [])

                def view_expr(k):
                    e, prev = f"{base_v[k]}", base_v[k]
                    for m0, m1, tgt in mv:
                        if m1 <= m0:   # 구간 길이 0 = 컷 편집처럼 그 시각에 바로 점프
                            e += f"+({tgt[k] - prev})*gte(t,{m0 - a:.3f})"
                        else:
                            p = f"clip((t-{m0 - a:.3f})/{m1 - m0:.3f},0,1)"
                            e += f"+({tgt[k] - prev})*({p})*({p})*(3-2*({p}))"
                        prev = tgt[k]
                    return e
                cxe, cye, se = view_expr(0), view_expr(1), view_expr(2)
                kz = f"({W}/({se}))"   # 한 변 se(px)가 화면 폭 W 가 되도록 확대하는 배율
                crop_chain = (f"scale=w='max(trunc(iw*{kz}/2)*2,{W})':h='max(trunc(ih*{kz}/2)*2,{vh})':eval=frame:flags=lanczos,"
                              f"crop={W}:{vh}:x='({cxe})*{kz}-{W}/2':y='({cye})*{kz}-{vh}/2'")
                print(f"[{i}] 카메라 이동(줌) {len(mv)}회")
            blur = it.get("blur_in")   # 시작에 영상 칸만 흐리게 했다가 서서히 선명해진다 (제목 띠는 그대로, 가장자리는 또렷)
            if blur and not blur.get("all"):   # "all": true 면 아래에서 overlays(캐릭터 레이어·짤)까지 얹은 뒤 영상 칸 전체를 흐린다
                hold, ease = blur.get("hold", 1.5), blur.get("ease", 0.7)
                graph.append(f"{chain},{crop_chain},split[bs{i}][bb{i}]")
                graph.append(f"[bb{i}]trim=duration={hold + ease + 0.1:.3f},setpts=PTS-STARTPTS,"
                             f"gblur=sigma={blur.get('sigma', 22)},format=yuva420p,"
                             f"fade=t=out:st={hold}:d={ease}:alpha=1[bl{i}]")
                graph.append(f"[bs{i}][bl{i}]overlay=eof_action=pass{pad}[p{i}]")
            else:
                graph.append(f"{chain},{crop_chain}{pad}[p{i}]")
        elif layout == "full":   # 영상 전체를 화면에 맞춘다 (롱폼에서 16:9 원본 그대로)
            graph.append(f"{chain},scale={W}:{vh}:force_original_aspect_ratio=increase,crop={W}:{vh}{pad}[p{i}]")
        elif layout == "fit":
            cx0, cy0, cw0, ch0 = it.get("crop", [0, 0, it["sw"], it["sh"]])
            graph.append(f"{chain},crop={cw0}:{ch0}:{cx0}:{cy0},split[fa{i}][fb{i}]")
            graph.append(f"[fa{i}]scale={W}:{vh}:force_original_aspect_ratio=increase,crop={W}:{vh},"
                         f"boxblur=40:3,eq=brightness=-0.12[bg{i}]")
            graph.append(f"[fb{i}]scale={W}:{vh}:force_original_aspect_ratio=decrease[fg{i}]")
            graph.append(f"[bg{i}][fg{i}]overlay=(W-w)/2:(H-h)/2{pad}[p{i}]")
        else:   # cover: 화면 가득 (제목 띠도 덮는다)
            graph.append(f"{chain},scale=-2:{H}:force_original_aspect_ratio=increase,crop={W}:{H}[p{i}]")
        cur = f"p{i}"
        if cam:
            kw, kh = (min(max(round(v / 2) * 2, 2), m // 2 * 2) for v, m in zip(cam["crop"][2:], (it["sw"], it["sh"])))
            kx, ky = (min(max(round(v / 2) * 2, 0), m // 2 * 2 - n) for v, m, n in zip(cam["crop"], (it["sw"], it["sh"]), (kw, kh)))
            ow = round(cam["w"] / 2) * 2
            oh = round(ow * kh / kw / 2) * 2
            graph.append(f"[cs{i}]crop={kw}:{kh}:{kx}:{ky},scale={ow}:{oh}:flags=lanczos,setsar=1,format=yuv420p[ck{i}]")
            soft, top = min(round(cam.get("feather", 0) * ow / kw), oh), f"ck{i}"
            if soft > 0:
                mi = add_input("-loop", "1", "-framerate", str(fps), "-t", f"{d:.4f}", "-i",
                               str(top_fade(ow, oh, soft, base / "_plates" / f"cam_{ow}x{oh}_{soft}.png")))
                graph.append(f"[{mi}:v]format=gray[cm{i}]")
                graph.append(f"[ck{i}][cm{i}]alphamerge[ct{i}]")
                top = f"ct{i}"
            graph.append(f"[{cur}][{top}]overlay={round(cam['x'])}:{round(cam['y'])}[pc{i}]")
            cur = f"pc{i}"
        for k, ov in enumerate(it.get("overlays", [])):
            bk = ov.get("back")
            if bk:
                en, dim = f"enable='between(t,{ov['t'][0] - a:.3f},{ov['t'][1] - a:.3f})'", f"{min(1, max(0, float(bk.get('dim', 0.45)))):.4f}"
                graph.append(f"[{cur}]split[ga{i}_{k}][gb{i}_{k}]")
                graph.append(f"[gb{i}_{k}]crop={W}:{vh}:0:{band},gblur=sigma={min(200, max(0, float(bk.get('sigma', 22)))):.3f}:{en},"
                             f"lutyuv=y='16+(val-16)*{dim}':u='128+(val-128)*{dim}':v='128+(val-128)*{dim}':{en}[gc{i}_{k}]")
                graph.append(f"[ga{i}_{k}][gc{i}_{k}]overlay=0:{band}:{en}[gd{i}_{k}]")
                cur = f"gd{i}_{k}"
            if ov.get("video"):   # 투명 영상(.mov) 오버레이 — "video_t0" = 그 영상 0초에 해당하는 소스 시각 (같은 방송에서 키잉한 캐릭터 레이어 등)
                ss, loop = max(a - ov.get("video_t0", 0), 0), []
                if ov.get("span"):   # 다음 클립까지 이어지는 영상은 길이가 모자라면 처음부터 반복한다
                    ss, loop = ss % video_len(base / ov["video"]), ["-stream_loop", "-1"]
                late = max(ov.get("video_t0", 0) - a, 0)   # 클립 중간에 시작하는 영상(움짤 등)은 그 시각까지 밀어 둔다
                oi = add_input(*loop, "-ss", f"{ss:.4f}", "-t", f"{max(d - late, 1 / fps):.4f}",   # 밀어 둔 만큼 짧게: 클립보다 길면 overlay 가 클립을 늘린다
                               "-i", str((base / ov["video"]).resolve()))
                vsrc = f"[{oi}:v]setpts=PTS-STARTPTS+{late:.4f}/TB,fps={fps},"
            else:
                oi = add_input("-loop", "1", "-framerate", str(fps), "-t", f"{d:.4f}", "-i", str((base / ov["img"]).resolve()))
                vsrc = f"[{oi}:v]"
            t0, t1 = ov["t"][0] - a, ov["t"][1] - a
            fi, fo = ov.get("fade", [0.15, 0])
            if ov.get("w_track"):   # w_track: [[소스 시각, 폭], ...] — 폭이 점 사이를 직선으로 변한다 (점점 커지기 등). 높이는 비율대로
                wp = [(p[0] - a, p[1]) for p in ov["w_track"]]
                we = f"{wp[-1][1]:.1f}"
                for (ta, va), (tb, vb) in reversed(list(zip(wp, wp[1:]))):
                    we = f"if(lt(t,{tb:.3f}),{va:.1f}+({vb - va:.1f})*(t-{ta:.3f})/{tb - ta:.3f},{we})"
                we = f"if(lt(t,{wp[0][0]:.3f}),{wp[0][1]:.1f},{we})"
                fx = [f"{vsrc}format=rgba,scale=w='trunc(({we})/2)*2':h=-2:eval=frame"]
            else:
                fx = [f"{vsrc}format=rgba,scale={ov['w']}:-1"]
            if ov.get("opacity", 1) < 1:
                fx.append(f"colorchannelmixer=aa={ov['opacity']}")
            if fi:
                fx.append(f"fade=t=in:st={t0:.3f}:d={fi}:alpha=1")
            if fo:
                fx.append(f"fade=t=out:st={t1 - fo:.3f}:d={fo}:alpha=1")
            graph.append(",".join(fx) + f"[o{i}_{k}]")
            if ov.get("track"):   # track: [[소스 시각, x, y], ...] — 점들 사이를 직선으로 이어 짤이 움직이는 대상(얼굴)을 따라간다
                def lerp_expr(axis):
                    pts = [(p[0] - a, p[axis]) for p in ov["track"]]
                    e = f"{pts[-1][1]:.1f}"
                    for (ta, va), (tb, vb) in reversed(list(zip(pts, pts[1:]))):
                        e = f"if(lt(t,{tb:.3f}),{va:.1f}+({vb - va:.1f})*(t-{ta:.3f})/{tb - ta:.3f},{e})"
                    return f"'if(lt(t,{pts[0][0]:.3f}),{pts[0][1]:.1f},{e})'"
                ox, oy = lerp_expr(1), lerp_expr(2)
            elif ov.get("anchor_br"):   # anchor_br: [오른쪽 x, 아래 y] — 크기가 변해도 오른쪽 아래 모서리를 그 자리에 붙여 둔다
                ox, oy = f"'{ov['anchor_br'][0]}-w'", f"'{ov['anchor_br'][1]}-h'"
            else:
                ox, oy = ov["x"], ov["y"]
            graph.append(f"[{cur}][o{i}_{k}]overlay={ox}:{oy}:enable='between(t,{t0:.3f},{t1:.3f})'[q{i}_{k}]")
            cur = f"q{i}_{k}"
        blur = it.get("blur_in")
        if layout == "fill" and blur and blur.get("all"):   # 얹은 것까지 포함해 영상 칸(제목 띠 제외)만 흐렸다가 선명하게
            hold, ease = blur.get("hold", 1.5), blur.get("ease", 0.7)
            graph.append(f"[{cur}]split[ba{i}][bc{i}]")
            bh = H - band if blur.get("bottom") else vh   # "bottom": true → 아래 띠(채팅창 등)까지 같이 흐림
            graph.append(f"[bc{i}]trim=duration={hold + ease + 0.1:.3f},setpts=PTS-STARTPTS,crop={W}:{bh}:0:{band},"
                         f"gblur=sigma={blur.get('sigma', 22)},format=yuva420p,fade=t=out:st={hold}:d={ease}:alpha=1[bl{i}]")
            graph.append(f"[ba{i}][bl{i}]overlay=0:{band}:eof_action=pass[bz{i}]")
            cur = f"bz{i}"
        bo = it.get("blur_out")   # {"t": 소스 시각, "ease": 0.7, "sigma": 22, "bottom": true} — 그 시각부터 ease초에 걸쳐 흐려져 끝까지 흐림 (얹은 것 포함)
        if layout == "fill" and bo:
            bh = H - band if bo.get("bottom") else vh
            graph.append(f"[{cur}]split[ya{i}][yc{i}]")
            graph.append(f"[yc{i}]crop={W}:{bh}:0:{band},gblur=sigma={bo.get('sigma', 22)},format=yuva420p,"
                         f"fade=t=in:st={bo['t'] - a:.3f}:d={bo.get('ease', 0.7)}:alpha=1[yl{i}]")
            graph.append(f"[ya{i}][yl{i}]overlay=0:{band}[yz{i}]")
            cur = f"yz{i}"
        vf = [f"trim=end_frame={round(d * fps)}"]   # 입력 길이(-t)는 반올림이라 한 프레임 더 들어올 수 있다. 그러면 그 뒤가 전부 밀린다
        if it.get("fade_in"):
            vf.append(f"fade=t=in:st=0:d={it['fade_in']}:color=0x{it.get('fade_in_color', '000000')}")
        if it.get("fade_out"):
            vf.append(f"fade=t=out:st={it.get('whole', d) - it['fade_out']:.3f}:d={it['fade_out']}:color=0x{it.get('fade_out_color', '000000')}")
        vf.append("setsar=1")   # 소스마다 SAR 이 달라서 concat 이 실패하는 걸 막는다
        lead = it["lead"]
        if it["tail"]:   # tail: 페이드아웃 뒤에 검은 화면을 더 붙인다 (소리는 아래 apad 로 무음)
            vf.append(f"tpad=stop_duration={it['tail']:.3f}:stop_mode=add:color=black")
        if lead:   # 클립 시작 전에 첫 화면을 lead초 붙잡아 둔다 (흐림·페이드·짤 시각은 클립 기준 그대로 lead만큼 뒤로 밀린다)
            vf.append(f"tpad=start_duration={lead:.3f}:start_mode=clone")
        if it["gap"]:
            vf.append(f"tpad=start_duration={it['gap']:.4f}:start_mode=add:color=black")
        graph.append(f"[{cur}]{','.join(vf)}[v{i}]")
        # 끊김 없이 이어지는 자리는 소리를 줄였다 키우지 않는다. (afade 는 d=0 이면 기본 길이로 걸리므로 아예 뺀다)
        fi_a = it.get("afade_in", 0 if it["join"] else 0.03)
        fo_a = it.get("afade_out", 0 if "whole" in it or i + 1 < len(items) and items[i + 1]["join"] else 0.03)
        fades = (f",afade=t=in:d={fi_a}" if fi_a else "") + (f",afade=t=out:st={max(it.get('whole', d) - fo_a, 0):.4f}:d={fo_a}" if fo_a else "")
        lead_ms = round((it["gap"] + lead) * 1000)
        if has_audio(it["path"]):   # 소리는 조금 앞에서부터 풀어서 자른다. 딱 그 자리부터 풀면 AAC 첫 10ms 가 작아져 나눈 자리가 끊겨 들린다
            pre = min(a, 0.2)
            si = add_input("-vn", "-ss", f"{a - pre:.6f}", "-t", f"{d + pre + 0.05:.6f}", "-i", str(it["path"]))
            sound = f"[{si}:a]atrim=start={pre:.6f},"
        else:
            sound = "anullsrc=r=48000:cl=stereo,"   # 소리 없는 영상은 무음으로 채운다
        graph.append(f"{sound}asetpts=PTS-STARTPTS,atrim=duration={d:.6f},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                     f"volume={it.get('gain_db', 0)}dB{fades}"
                     + (f",adelay={lead_ms}|{lead_ms}" if lead_ms else "") + (f",apad=pad_dur={it['tail']:.3f}" if it["tail"] else "") + f"[a{i}]")
    n = len(items)
    fonts = A.fonts_arg(base)
    if any(it.get("xfade") for it in items[1:]):   # 겹침 전환이 있으면 하나씩 이어 붙인다 (xfade 는 디졸브, 나머지는 concat)
        cv, ca, acc = "v0", "a0", items[0]["gap"] + items[0]["dd"]
        for i in range(1, n):
            xf = float(items[i].get("xfade", 0))
            nv, na = ("vc", "ac") if i == n - 1 else (f"vj{i}", f"aj{i}")
            if xf:
                if i > 1 and not items[i - 1].get("xfade"):   # concat 을 지난 영상은 시간 단위가 달라져 xfade 가 거부한다
                    graph.append(f"[{cv}]settb=1/({fps})[{cv}t]")
                    cv += "t"
                graph.append(f"[{cv}][v{i}]xfade=transition=fade:duration={xf:.3f}:offset={acc - xf:.3f}[{nv}]")
                graph.append(f"[{ca}][a{i}]acrossfade=d={xf:.3f}[{na}]")
            else:
                graph.append(f"[{cv}][{ca}][v{i}][a{i}]concat=n=2:v=1:a=1[{nv}][{na}]")
            cv, ca, acc = nv, na, acc + items[i]["gap"] + items[i]["dd"] - xf
    else:
        graph.append("".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[vc][ac]")
    vfx_list = [fx for fx in cfg.get("vfx", []) if not part or fx["at"] < p1]   # 투명 배경 효과 영상(.mov, key_effect.py 로 만든 것)을 자막까지 다 얹은 화면 위에 얹는다 (소리도 같이 섞임)
    vtag = "vbase" if vfx_list else "vout"
    if warp_layer:   # 뒤틀기 자막 레이어를 일반 자막 위에 얹는다
        wi = add_input(*stop, "-i", str(warp_layer))
        graph.append(f"[vc]subtitles=filename={A.filter_arg(ass.name)}:fontsdir={fonts}[vsub]")
        graph.append(f"[vsub][{wi}:v]overlay=0:0:format=auto,format=yuv420p[{vtag}]")
    else:
        graph.append(f"[vc]subtitles=filename={A.filter_arg(ass.name)}:fontsdir={fonts}[{vtag}]")
    cur_v = "vbase"
    for k, fx in enumerate(vfx_list):   # {"src": "사용소스/영상/x.mov", "at": 완성본 시각, "gain_db": -3} — 영상 칸(video_h)에 가득(높이 맞춰 확대 후 가운데 W 만큼 자름)
        xi = add_input("-i", str((base / fx["src"]).resolve()))
        sp = fx.get("speed", 1)   # speed: 효과를 이 배속으로 감는다 (7.4초짜리를 2초 안에 욱여넣을 때 3.7배 이상). 소리도 같이 빨라진다
        if fx.get("fit"):   # fit: 효과 화면 전체가 다 보이게 가로 W 에 맞춰 영상 칸 가운데에 둔다 (옆이 잘리지 않는 대신 작아진다)
            fit_chain, oy = f"scale={W}:-2:flags=lanczos", f"{band}+({vh}-h)/2"
        else:
            fit_chain, oy = f"scale=-2:{vh}:flags=lanczos,crop={W}:{vh}", f"{band}"
        graph.append(f"[{xi}:v]format=rgba,{fit_chain},setpts=(PTS-STARTPTS)/{sp}+{fx['at']}/TB[fx{k}]")
        nxt = "vout" if k == len(vfx_list) - 1 else f"vfx{k}"
        graph.append(f"[{cur_v}][fx{k}]overlay=0:{oy}:format=auto:eof_action=pass,format=yuv420p[{nxt}]")
        cur_v = nxt
    last_a = "[ac]"
    sfx = cfg.get("comment_sfx")   # 댓글 말풍선이 뜰 때마다 효과음 한 번 (소리를 맨 끝에 겹쳐 얹는다 — 목소리는 그대로)
    shots = []   # (효과음 파일, 완성본 시각 ms, gain_db)
    if sfx and bubbles:
        shots += [(sfx["src"], max(round((b["s"] + sfx.get("offset", 0)) * 1000), 0), sfx.get("gain_db", 0), 0, 0) for b in bubbles]   # offset: 효과음 파일 앞쪽에 무음이 길어 소리가 늦게 터질 때 이만큼(초, 음수=앞당김) 옮긴다
    for sx in cfg.get("sfx", []):   # 그 밖의 효과음: 소스 시각 t 에 한 번씩 (또는 완성본 시각 "at"), "from" = 효과음 파일 안에서 시작할 위치(초) — BGM 을 곡의 한 지점부터 얹을 때
        t_out = sx["at"] if "at" in sx else out_time(every, sx.get("item", 0), sx["t"])
        shots.append((sx["src"], round(t_out * 1000), sx.get("gain_db", 0), sx.get("from", 0), sx.get("dur", 0)))   # dur: 이만큼(초)만 재생하고 0.05초 페이드로 멈춤 (BGM 을 중간에 끊을 때)
    shots = [(*s, 1) for s in shots] + [(fx["src"], round(fx["at"] * 1000), fx.get("gain_db", 0), 0, 0, fx.get("speed", 1)) for fx in vfx_list if fx.get("audio", True)]   # "audio": false → 소리 없는 효과 영상(소리 스트림이 없으면 섞기에서 뺀다)   # vfx 영상 안의 소리도 그 시각에 섞는다 (마지막 값 = 배속)
    shots = [s for s in shots if has_audio(base / s[0]) and (not part or s[1] < p1 * 1000)]
    if shots:
        labels = []
        for k, (src, ms, gain, frm, dur, tempo) in enumerate(shots):
            si = add_input(*(["-ss", f"{frm:.3f}"] if frm else []), "-i", str((base / src).resolve()))
            cut = (f"atrim=duration={dur:.3f},asetpts=PTS-STARTPTS,afade=t=out:st={max(dur - 0.05, 0):.3f}:d=0.05,"
                   if dur else "")
            while tempo > 1.0001:   # atempo 는 한 번에 2배까지라 나눠서 건다 (음높이는 그대로)
                step = min(tempo, 2.0)
                cut += f"atempo={step:.4f},"
                tempo /= step
            graph.append(f"[{si}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,{cut}"
                         f"volume={gain}dB,adelay={ms}|{ms}[sx{k}]")
            labels.append(f"[sx{k}]")
        graph.append(f"[ac]{''.join(labels)}amix=inputs={len(labels) + 1}:normalize=0:duration=first:dropout_transition=0[am]")
        last_a = "[am]"
    afo = cfg.get("audio_fade_out")   # 영상 끝 페이드아웃에 맞춰 최종 소리(목소리+BGM+효과음 전부)를 이 길이(초)만큼 줄인다
    if afo:
        graph.append(f"{last_a}afade=t=out:st={total - afo:.3f}:d={afo}[afo]")
        last_a = "[afo]"
    if cfg.get("audio_gain_db") is not None:
        # 고정 음량: loudnorm 단일 패스는 동적이라 영상 첫 몇 초를 2~3dB 더 키운다.
        # "audio_gain_db": 값 → 전체에 같은 dB 만 곱한다. 값은 0 으로 한 번 렌더해 통합 음량을 재고 −14 LUFS 에 맞춰 정한다.
        graph.append(f"{last_a}volume={cfg['audio_gain_db']}dB,aresample=48000[aout]")
    else:
        ch = "if(isnan(val({0}))+isinf(val({0}))\\,0\\,val({0}))"   # 소리가 전혀 없는 3초 미만 영상은 loudnorm 이 NaN 을 내보내 aac 인코딩이 실패한다 → 무음으로
        safe = f"aeval={ch.format(0)}|{ch.format(1)}:c=same," if (p1 if part else total) < 3.2 else ""
        graph.append(f"{last_a}loudnorm=I=-14:TP=-1.5:LRA=11,{safe}aresample=48000[aout]")
    out = Path(part["out"]) if part else base / "render" / f"{stem}.mp4"
    out.parent.mkdir(exist_ok=True)
    encode, span = ["-c:v", "libx264", *A.X264], ["-t", f"{total:.3f}"]
    if part:
        p0, pe = part["range"]   # 입력은 끝까지 다 읽고 구간만 골라 남긴다 (중간에 끊으면 멈출 수 있다)
        pick = f"between(t\\,{p0 - 0.0005:.4f}\\,{pe - 0.0005:.4f})"
        graph.append(f"[vout]select={pick},setpts=PTS-STARTPTS,scale=-2:{part.get('height', 960)}[vpart]")
        # loudnorm 이 붙인 시각은 중간에 0.1초 어긋날 때가 있어 소리 길이대로 다시 매긴다
        graph.append(f"[aout]asetpts=N/SR/TB,asetnsamples=n=240:p=0,aselect={pick},asetpts=N/SR/TB[apart]")
        encode = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "23"]
        span = []
    cmd = ["ffmpeg", "-hide_banner", "-y", "-loglevel", "warning", *(["-progress", "pipe:1", "-nostats"] if progress else []), *inputs,
           "-filter_complex", ";".join(graph), "-map", "[vpart]" if part else "[vout]", "-map", "[apart]" if part else "[aout]",
           *encode, "-pix_fmt", "yuv420p", "-r", str(fps),
           "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", *span, str(out)]
    if progress:
        proc = subprocess.Popen(cmd, cwd=base, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        for line in proc.stdout:
            if line.startswith("out_time_us=") and line.split("=")[1].strip().isdigit():
                progress(int(line.split("=")[1]) / 1e6)
        if proc.wait():
            raise subprocess.CalledProcessError(proc.returncode, "ffmpeg")
    else:
        subprocess.run(cmd, cwd=base, check=True)
    print(f"완성본: {out}  ({total:.1f}초, 조각 {n}개, 자막 {len(caps)}줄)" + ("" if ok else "  ⚠ 컷 경계에 목소리가 걸린 곳 있음"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=["check", "render"])
    ap.add_argument("spec")
    args = ap.parse_args()
    spec = Path(args.spec).resolve()
    cfg = json.loads(spec.read_text(encoding="utf-8"))
    base = spec.parent
    stem = spec.name.replace(".compose.json", "")
    if args.step == "check":
        items, total, _ = resolve(cfg, base)
        ok = check_items(items)
        print(f"총 {total:.1f}초, 컷 경계 " + ("모두 조용함" if ok else "⚠ 목소리가 걸린 곳 있음"))
    else:
        render(cfg, base, stem)


if __name__ == "__main__":
    main()
