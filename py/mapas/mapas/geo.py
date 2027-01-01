"""Geometria na esfera, igual a packages/services/mapas/geo.ts."""
from __future__ import annotations

import math

RAIO_TERRA_M = 6371008.8
RAD = math.pi / 180


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distância em metros entre dois pares (lat, lon)."""
    dlat = (b[0] - a[0]) * RAD
    dlon = (b[1] - a[1]) * RAD
    x = math.sin(dlat / 2) ** 2 + math.cos(a[0] * RAD) * math.cos(b[0] * RAD) * math.sin(dlon / 2) ** 2
    return 2 * RAIO_TERRA_M * math.asin(min(1.0, math.sqrt(x)))


def rumo(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Rumo inicial de a para b, em graus de 0 a 360."""
    f1, f2, dl = a[0] * RAD, b[0] * RAD, (b[1] - a[1]) * RAD
    y = math.sin(dl) * math.cos(f2)
    x = math.cos(f1) * math.sin(f2) - math.sin(f1) * math.cos(f2) * math.cos(dl)
    return (math.atan2(y, x) / RAD + 360) % 360


def projectar(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> tuple[float, float]:
    """Distância (m) de p ao segmento ab e posição t de 0 a 1, no plano local equirectangular."""
    kx = math.cos(p[0] * RAD) * RAD * RAIO_TERRA_M
    ky = RAD * RAIO_TERRA_M
    ax, ay = (a[1] - p[1]) * kx, (a[0] - p[0]) * ky
    bx, by = (b[1] - p[1]) * kx, (b[0] - p[0]) * ky
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / l2))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(qx, qy), t


def descodificar_polilinha(s: str, precisao: int = 5) -> list[tuple[float, float]]:
    f = 10 ** precisao
    out, i, lat, lon = [], 0, 0, 0
    while i < len(s):
        vals = []
        for _ in range(2):
            shift = res = 0
            while True:
                b = ord(s[i]) - 63
                i += 1
                res |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            vals.append(~(res >> 1) if res & 1 else res >> 1)
        lat += vals[0]
        lon += vals[1]
        out.append((lat / f, lon / f))
    return out


def codificar_polilinha(pts: list[tuple[float, float]], precisao: int = 5) -> str:
    f = 10 ** precisao
    out, plat, plon = [], 0, 0

    def enc(v: int) -> str:
        x = ~(v << 1) if v < 0 else v << 1
        s = ''
        while x >= 0x20:
            s += chr((0x20 | (x & 0x1F)) + 63)
            x >>= 5
        return s + chr(x + 63)

    for la, lo in pts:
        a, b = round(la * f), round(lo * f)
        out.append(enc(a - plat) + enc(b - plon))
        plat, plon = a, b
    return ''.join(out)
