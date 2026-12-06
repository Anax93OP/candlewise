#!/usr/bin/env python3
"""Draw the original Candlewise icon. Not a copy of any chart vendor mark."""

import struct
import zlib
from pathlib import Path

BG = (18, 24, 32, 255)
GREEN = (47, 206, 138, 255)
RED = (255, 91, 110, 255)
WICK = (226, 179, 64, 255)


def write_png(path: Path, size: int, maskable: bool) -> None:
    pixels = bytearray()
    for y in range(size):
        pixels.append(0)
        for x in range(size):
            pixels.extend(paint(x, y, size, maskable))
    raw = zlib.compress(bytes(pixels), 9)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")
    path.write_bytes(png)


def paint(x: int, y: int, size: int, maskable: bool) -> tuple[int, int, int, int]:
    # Maskable icons keep the mark inside the center 80%.
    if maskable:
        inset = int(size * 0.12)
        if x < inset or y < inset or x >= size - inset or y >= size - inset:
            return BG
    unit = size / 32
    candles = (
        (6, 14, 4, 12, GREEN),
        (14, 7, 4, 16, RED),
        (22, 11, 4, 10, GREEN),
    )
    wicks = ((8, 8, 20), (16, 4, 22), (24, 6, 18))
    for cx, cy, cw, ch, color in candles:
        if cx * unit <= x < (cx + cw) * unit and cy * unit <= y < (cy + ch) * unit:
            return color
    for wx, top, height in wicks:
        if abs(x - (wx + 0.2) * unit) <= max(1, unit * 0.55) and top * unit <= y < (top + height) * unit:
            return WICK
    return BG


def main() -> None:
    out = Path(__file__).resolve().parents[1] / "public" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    write_png(out / "icon-192.png", 192, False)
    write_png(out / "icon-512.png", 512, False)
    write_png(out / "icon-maskable-512.png", 512, True)
    write_png(out / "apple-touch-icon.png", 180, True)


if __name__ == "__main__":
    main()
