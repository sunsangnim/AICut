"""도네카드: 짤 칸 아래 '닉네임 님이 🧀 1,000 후원!' 줄과 메시지 상자를 투명 PNG 한 장으로 그린다. 짤과 뒤 화면 흐림은 편집 파일의 overlays 가 맡는다."""
import hashlib
import json
from functools import lru_cache
from pathlib import Path

import auto_short as A
from PIL import Image, ImageDraw, ImageFont

VERSION = 1   # 그리는 모양을 바꾸면 올린다 (같은 내용은 같은 파일을 다시 쓴다)
GREEN, YELLOW, WHITE = (93, 224, 160), (255, 210, 74), (255, 255, 255)
WINDOWS = Path("C:/Windows/Fonts")


def places(size, band, vh):
    """(짤 칸, 후원 줄 가운데 y, 메시지 상자) — 화면 px. 1080×1920·1920×1080 기준 자리를 영상 칸 가운데에 맞춘다."""
    W, H = size
    if W > H:
        k, mid, slot, line, box = W / 1920, 540, (600, 50, 1320, 590), 640, (200, 695, 1720, 975)
    else:
        k, mid, slot, line, box = W / 1080, 960, (130, 470, 950, 1030), 1092, (110, 1150, 970, 1430)
    dy = band + vh / 2 - mid * k
    at = lambda r: [round(v * k + (dy if n % 2 else 0)) for n, v in enumerate(r)]
    return at(slot), round(line * k + dy), at(box), k


@lru_cache(64)
def font(name, size):
    for f in (A.FONT_DIR / name, WINDOWS / "malgunbd.ttf"):
        if f.exists():
            return ImageFont.truetype(str(f), size)
    return ImageFont.load_default(size)


@lru_cache(8)
def _has(path):
    from fontTools.ttLib import TTFont
    with TTFont(path, lazy=True) as t:
        return frozenset(t.getBestCmap())


def runs(text, f):
    """글꼴에 없는 글자(그림 글자 등)는 윈도우 글꼴로 나눠 그린다 → [(글, 글꼴, 색 그림인지)]"""
    if not isinstance(getattr(f, "path", None), str):
        return [(text, f, False)]
    out = []
    for ch in text:
        pick = (f, False)
        if ch in "\u200d\ufe0f" and out:
            pick = out[-1][1:]
        elif ord(ch) not in _has(f.path):
            for name, color in (("seguiemj.ttf", True), ("malgunbd.ttf", False), ("seguisym.ttf", False)):
                p = WINDOWS / name
                if p.exists() and ord(ch) in _has(str(p)):
                    pick = (font_at(str(p), round(f.size)), color)
                    break
        if out and out[-1][1:] == pick:
            out[-1] = (out[-1][0] + ch, *pick)
        else:
            out.append((ch, *pick))
    return out


@lru_cache(64)
def font_at(path, size):
    return ImageFont.truetype(path, size)


def width(d, text, f):
    return sum(d.textlength(t, font=g) for t, g, _ in runs(text, f))


def write(d, x, y, text, f, fill, stroke=0):
    for t, g, color in runs(text, f):
        d.text((x, y), t, font=g, fill=fill, anchor="lm", embedded_color=color, **({} if color else {"stroke_width": stroke, "stroke_fill": (0, 0, 0)}))
        x += d.textlength(t, font=g)


def wrap(d, text, f, limit):
    """limit 안에 들어가게 줄을 나눈다. 띄어쓴 곳에서 나누고, 한 낱말이 넘치면 글자에서 나눈다."""
    lines = []
    for row in text.split("\n"):
        cur = ""
        for word in row.split():
            if cur and width(d, f"{cur} {word}", f) <= limit:
                cur += " " + word
                continue
            if cur:
                lines.append(cur)
            cur = ""
            for ch in word:
                if cur and width(d, cur + ch, f) > limit:
                    lines.append(cur)
                    cur = ""
                cur += ch
        lines.append(cur)
    return lines


def layout(d, text, w, h, k):
    """상자에 들어가는 가장 큰 글씨. 줄 수는 그대로 두고 줄 길이를 고르게 맞춘다."""
    for size in range(round(96 * k), round(20 * k), -2):
        f = font("Pretendard-Bold.otf", size)
        lines = wrap(d, text, f, w)
        if len(lines) * size * 1.23 <= h:
            break
    lo, hi = w * 0.3, w
    while hi - lo > 4:
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if len(wrap(d, text, f, mid)) <= len(lines) else (mid, hi)
    even = wrap(d, text, f, hi)
    words = set(text.split())
    if all(p in words for l in even for p in l.split()):   # 고르게 하려다 낱말이 쪼개지면 그대로 둔다
        lines = even
    return lines, f, size


def cheese(d, x, y, s):
    d.polygon([(x, y + s * 0.85), (x + s, y + s * 0.85), (x + s, y + s * 0.3), (x + s * 0.15, y + s * 0.55)], fill=(255, 200, 40))
    d.polygon([(x + s * 0.15, y + s * 0.55), (x + s, y + s * 0.3), (x + s * 0.75, y + s * 0.15)], fill=(255, 228, 120))
    for cx, cy, r in ((0.45, 0.68, 0.07), (0.75, 0.55, 0.06), (0.8, 0.75, 0.05)):
        d.ellipse([x + s * (cx - r), y + s * (cy - r), x + s * (cx + r), y + s * (cy + r)], fill=(225, 160, 20))


def draw(card, line, box, k):
    """카드 그림. 왼쪽은 상자의 왼쪽 끝, 위는 후원 줄 바로 위에서 시작한다 → (그림, 화면에서의 위 y)"""
    name, amount, text = (str(card.get(n) or "").strip() for n in ("name", "amount", "text"))
    name = name or "익명의 후원자"
    top, w = line - round(48 * k), box[2] - box[0]
    im = Image.new("RGBA", (w, (box[3] if text else line + round(48 * k)) - top), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    parts = [(name, GREEN), (" 님이 ", WHITE), (None, None), (f" {amount}" if amount else "", YELLOW), (" 후원!", WHITE)]
    for size in range(round(58 * k), 11, -1):
        f, icon = font("Pretendard-ExtraBold.otf", size), size * 0.9
        widths = [icon if t is None else width(d, t, f) for t, _ in parts]
        if sum(widths) <= w - 12:
            break
    x, y = (w - sum(widths)) / 2, line - top
    for n, ((t, c), tw) in enumerate(zip(parts, widths)):
        if t is None:
            cheese(d, x, y - icon * 0.55, icon)
        else:
            write(d, x, y, t, f, c, max(round(3 * k), 1))
        if n == 0 and card.get("mosaic"):
            r = (max(round(x) - 5, 0), round(y - size * 0.62), min(round(x + tw) + 5, w), round(y + size * 0.62))
            part, cell = im.crop(r), max(round(16 * k), 2)
            im.paste(part.resize((max(1, part.width // cell), max(1, part.height // cell)), Image.BILINEAR).resize(part.size, Image.NEAREST), r[:2])
        x += tw
    if text:
        r = (0, box[1] - top, w - 1, box[3] - top - 1)
        d.rounded_rectangle(r, radius=round(28 * k), fill=(20, 20, 20, 235))
        lines, f, size = layout(d, text, w - round(70 * k), box[3] - box[1] - round(24 * k), k)
        cy = (r[1] + r[3]) / 2
        for n, l in enumerate(lines):
            write(d, (w - width(d, l, f)) / 2, cy + (n - (len(lines) - 1) / 2) * size * 1.23, l, f, WHITE)
    return im, top


def make(q):
    """{card, size, band, vh, dir} → {img, x, y, w, h, slot}. dir 안에 저장하고, 같은 카드는 있던 파일을 쓴다."""
    slot, line, box, k = places(q["size"], q["band"], q["vh"])
    card = {n: q["card"].get(n) for n in ("name", "amount", "text", "mosaic")}
    key = hashlib.sha1(json.dumps([VERSION, card, line, box], ensure_ascii=False).encode()).hexdigest()[:10]
    out = Path(q["dir"]) / f"도네카드_{key}.png"
    im, top = draw(card, line, box, k)
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        im.save(out)
    return {"img": str(out), "x": box[0], "y": top, "w": im.width, "h": im.height, "slot": slot}
