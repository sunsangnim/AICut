"""조각난 MP4(방송 다시보기)를 처음부터 훑지 않고 다룬다.

30GB 파일에는 조각이 3만 개쯤 있고 전체 목록이 없다. ffmpeg·크로뮴은 열 때 조각을 전부 짚어 봐서 하드디스크에서 몇 분이 걸린다.
여기서는 파일 중간을 짚어 가까운 조각의 시각을 읽는 식으로(이진 탐색) 원하는 시각의 자리를 바로 찾는다.
시각은 모두 '파일 시작 = 0초' 기준 (ffmpeg 의 -ss 와 같다).
"""
import struct
from pathlib import Path

CHUNK = 1 << 20


def boxes(b, a=0, z=None):
    z = len(b) if z is None else z
    while a + 8 <= z:
        n, k = struct.unpack_from(">I4s", b, a)
        h = 8
        if n == 1:
            n, h = struct.unpack_from(">Q", b, a + 8)[0], 16
        if n < h:
            return
        yield k, a + h, min(a + n, z)
        a += n


def child(b, a, z, *path):
    for want in path:
        a, z = next(((x, y) for k, x, y in boxes(b, a, z) if k == want), (None, None))
        if a is None:
            return None
    return a, z


class Frag:
    def __init__(self, path):
        self.f, self.size = open(path, "rb"), Path(path).stat().st_size
        head, p = {}, 0
        while p < self.size and len(head) < 8:
            k, n = self.box(p)
            if k in (b"moof", b"mdat") or n < 8:
                break
            head[k] = (p, n)
            p += n
        self.ok = False
        if b"moov" not in head or head[b"moov"][1] > 1 << 24:
            return
        self.init = head[b"moov"][0] + head[b"moov"][1]
        m = self.read(*head[b"moov"])
        a, z = 8, len(m)
        if not child(m, a, z, b"mvex"):
            return
        self.tracks, codecs, self.w, self.h = {}, [], 0, 0
        for k, x, y in boxes(m, a, z):
            if k != b"trak":
                continue
            t0, _ = child(m, x, y, b"tkhd")
            tid = struct.unpack_from(">I", m, t0 + (20 if m[t0] else 12))[0]
            d0, _ = child(m, x, y, b"mdia", b"mdhd")
            scale = struct.unpack_from(">I", m, d0 + (20 if m[d0] else 12))[0]
            kind = m[child(m, x, y, b"mdia", b"hdlr")[0] + 8:][:4]
            s0, s1 = child(m, x, y, b"mdia", b"minf", b"stbl", b"stsd")
            self.tracks[tid] = (kind, scale)
            if kind == b"vide":
                self.video = tid
                i = m.find(b"avcC", s0, s1)
                if i < 0:
                    return   # H.264 가 아니면 예전 방식으로
                codecs.append("avc1." + m[i + 5:i + 8].hex())
                self.w, self.h = struct.unpack_from(">HH", m, s0 + 8 + 8 + 24)
            elif kind == b"soun":
                codecs.append("mp4a.40.2")
        self.mime = f'video/mp4; codecs="{", ".join(codecs)}"'
        first = self.next(self.init)
        self.zero = min(first["times"].values())
        self.first = first["off"]
        last, p = None, max(self.size - 64 * CHUNK, self.init)
        while (m := self.next(p)):
            last, p = m, m["end"]
        self.dur = max(last["ends"].values()) - self.zero
        self.ok = True

    def read(self, p, n):
        self.f.seek(p)
        return self.f.read(n)

    def box(self, p):
        b = self.read(p, 16)
        if len(b) < 8:
            return b"", 0
        n, k = struct.unpack_from(">I4s", b)
        return k, struct.unpack_from(">Q", b, 8)[0] if n == 1 else n

    def next(self, p):
        """p 이후 첫 조각(moof)."""
        while p < self.size:
            b = self.read(p, CHUNK + 16)
            i = b.find(b"moof")
            while i >= 4:
                n = struct.unpack_from(">I", b, i - 4)[0]
                if b[i + 8:i + 12] == b"mfhd" and n < 1 << 22:
                    at = p + i - 4
                    k, md = self.box(at + n)
                    if k == b"mdat":
                        return self.parse(at, n, at + n + md)
                i = b.find(b"moof", i + 4)
            p += CHUNK
        return None

    def parse(self, at, n, end):
        b, times, ends, key = self.read(at, n), {}, {}, False
        for k, x, y in boxes(b, 8):
            if k != b"traf":
                continue
            h, _ = child(b, x, y, b"tfhd")
            fl, tid = struct.unpack_from(">II", b, h)
            fl &= 0xFFFFFF
            q, dd, df = h + 8, 0, 0
            for bit, size in ((1, 8), (2, 4), (8, 4), (16, 4), (32, 4)):
                if fl & bit:
                    v = struct.unpack_from(">I", b, q)[0] if size == 4 else 0
                    dd, df = (v if bit == 8 else dd), (v if bit == 32 else df)
                    q += size
            t, _ = child(b, x, y, b"tfdt")
            start = struct.unpack_from(">Q" if b[t] else ">I", b, t + 4)[0]
            total, first = 0, None
            for k2, u, _ in boxes(b, x, y):
                if k2 != b"trun":
                    continue
                rf, cnt = struct.unpack_from(">II", b, u)
                rf &= 0xFFFFFF
                u += 8 + (4 if rf & 1 else 0)
                if rf & 4:
                    first = first if first is not None else struct.unpack_from(">I", b, u)[0]
                    u += 4
                step = sum(4 for bit in (0x100, 0x200, 0x400, 0x800) if rf & bit)
                if first is None:
                    first = struct.unpack_from(">I", b, u + (4 if rf & 0x100 else 0) + (4 if rf & 0x200 else 0))[0] if rf & 0x400 else df
                total += sum(struct.unpack_from(">I", b, u + i * step)[0] for i in range(cnt)) if rf & 0x100 else dd * cnt
            scale = self.tracks[tid][1]
            times[tid], ends[tid] = start / scale, (start + total) / scale
            if tid == self.video:
                key = not (first or 0) & 0x10000
        return {"off": at, "end": end, "times": times, "ends": ends, "key": key}

    def video_at(self, p):
        m = self.next(p)
        while m and self.video not in m["times"]:
            m = self.next(m["end"])
        return m

    def locate(self, t):
        """t 초를 틀려면 읽기 시작할 조각 (t 이전의 마지막 키프레임 조각)."""
        want = t + self.zero
        lo, hi = self.first, self.size
        while hi - lo > 8 * CHUNK:
            mid = (lo + hi) // 2
            m = self.video_at(mid)
            if m and m["off"] < hi and m["times"][self.video] <= want:
                lo = m["off"]
            else:
                hi = mid
        for back in (0, 16, 64, 256):   # 앞쪽에 키프레임이 없으면 더 앞에서부터 훑는다
            m, best = self.video_at(max(lo - back * CHUNK, self.first)), None
            while m and m["times"][self.video] <= want + 1e-6:
                best = m if m["key"] else best
                m = self.video_at(m["end"])
            if best:
                return best
        return self.video_at(self.first)

    def cut(self, a, b, out):
        """a~b 초를 덮는 조각만 이어 붙인 작은 파일. 돌려주는 값 = 그 파일에서 a 가 몇 초인지."""
        m = first = self.locate(max(a - 1, 0))
        with open(out, "wb") as o:
            o.write(self.read(0, self.init))
            while m and min(m["times"].values()) - self.zero <= b + 2:
                o.write(self.read(m["off"], m["end"] - m["off"]))
                m = self.next(m["end"])
        return a + self.zero - min(first["times"].values())
