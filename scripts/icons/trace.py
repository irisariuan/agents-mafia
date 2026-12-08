#!/usr/bin/env python3
# Traces one generated icon sheet (black glyphs on white, in a rows x cols grid) into one SVG per icon.
# Usage: trace.py sheet.jpg rows cols outdir name1,name2,...  ("-" skips a cell) -> outdir/<name>.svg
import sys, numpy as np, potrace
from PIL import Image
src, R, C, out, names = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4], sys.argv[5].split(",")
im = np.asarray(Image.open(src).convert("L"), dtype=np.float32) / 255
ink = im < 0.5
H, W = ink.shape
def bands(profile, n):
    # split into n bands at the emptiest gaps closest to the even split points
    cuts = [0]
    L = len(profile)
    for k in range(1, n):
        c = int(L * k / n); w = L // (n * 3)
        seg = profile[c - w:c + w]
        z = np.where(seg == seg.min())[0]
        cuts.append(c - w + int(z[len(z)//2]))
    cuts.append(L)
    return cuts
rc, cc = bands(ink.sum(1), R), bands(ink.sum(0), C)
import os; os.makedirs(out, exist_ok=True)
i = 0
for r in range(R):
    for c in range(C):
        if i >= len(names): break
        name = names[i]; i += 1
        if name == "-": continue
        cell = ink[rc[r]:rc[r+1], cc[c]:cc[c+1]]
        ys, xs = np.where(cell)
        y0, y1, x0, x1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
        g = cell[y0:y1, x0:x1]
        h, w = g.shape; s = max(h, w)
        pad = int(s * 0.04)
        S = s + 2*pad
        sq = np.zeros((S, S), bool)
        oy, ox = (S-h)//2, (S-w)//2
        sq[oy:oy+h, ox:ox+w] = g
        bm = potrace.Bitmap(~sq)
        path = bm.trace(turdsize=max(4, S*S//20000), alphamax=1.0, opticurve=True, opttolerance=0.4)
        k = 24 / S
        f = lambda p: f"{p.x*k:.2f} {p.y*k:.2f}"
        d = []
        for curve in path:
            d.append("M" + f(curve.start_point))
            for seg in curve:
                if seg.is_corner: d.append("L" + f(seg.c) + "L" + f(seg.end_point))
                else: d.append("C" + f(seg.c1) + " " + f(seg.c2) + " " + f(seg.end_point))
            d.append("Z")
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" d="{"".join(d)}"/></svg>'
        open(f"{out}/{name}.svg", "w").write(svg)
        print(name, len(svg), "bytes")
