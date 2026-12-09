# /// script
# dependencies = ["fonttools", "brotli", "shapely", "Hershey-Fonts"]
# ///
"""
Builds the CRT font. Run it with: uv run scripts/beam-font.py

Letters and numbers are drawn on a small grid with straight lines and cut
corners, like the character generators in old consoles. Symbols come from Hershey
Simplex, which Dr. A. V. Hershey drew at the U.S. Naval Weapons Laboratory in 1967
for plotting on cathode ray tubes.
"""

import cmath
import math

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from HersheyFonts import HersheyFonts
from shapely import LineString, Point, unary_union
from shapely.geometry.polygon import orient

BASELINE = 9  # in Hershey's units, with y going down
SCALE_Y = 29
SCALE_X = 27.5

# The CRT shows big pixels with no smoothing, so everything is measured in those, at
# 16px text. There are 1.5 to a CSS pixel. Lines are two wide, and start a hair past
# the edge of one so they never get rounded up to three.
PX = 1000 / 24
EDGE = 1.05 * PX
STEP_X = 2.25 * PX
STEP_X_MONO = 2 * PX
STEP_Y = 2.5 * PX
MONO = 12 * PX
ANGULAR = 1  # how much to straighten Hershey's curves

hershey = HersheyFonts()
hershey.load_default_font("rowmans")


def source(ch):
    """Strokes with y going up from the baseline, and the width."""
    g = hershey.all_glyphs[ch]
    w = g.char_width
    return [[(x + w / 2, BASELINE - y) for x, y in s] for s in g.strokes], w


# Each pair is an x and a y, and a space lifts the pen. Capitals are 6 tall and
# small letters are 4. For tails, a is 1 below the line and b is 2 below.
GRID = {
    "A": "0004264440 0242", "B": "000636454433 0333 3342413000", "C": "4536160501103041",
    "D": "00063645413000", "E": "46060040 0333", "F": "460600 0333", "G": "45361605011030414323",
    "H": "0006 4046 0343", "I": "0020 0626 1016", "J": "0110304146", "K": "0006 460340",
    "L": "060040", "M": "0006234640", "N": "00064046", "O": "100105163645413010",
    "P": "00063645443303", "Q": "100105163645413010 2240", "R": "00063645443303 2340",
    "S": "453616050413334241301001", "T": "0646 2026", "U": "060110304146", "V": "062046",
    "W": "0620344066", "X": "0046 0640", "Y": "062346 2320", "Z": "06460040",
    "a": "4334140301103041 4440", "b": "0600 0314344341301001", "c": "4334140301103041",
    "d": "4640 4334140301103041", "e": "02424334140301103041", "f": "36261510 0434",
    "g": "4334140301103041 444a3b1b0a", "h": "0600 0314344340", "i": "0004 0606",
    "j": "141a0b 1616", "k": "0600 340230", "l": "0600", "m": "0400 0314243330 3344546360",
    "n": "0400 0314344340", "o": "100103143443413010", "p": "040b 0314344341301001",
    "q": "444b 4334140301103041", "r": "0400 031424", "s": "43341403123241301001",
    "t": "16112030 0434", "u": "0401103041 4440", "v": "042044", "w": "0420344064",
    "x": "0044 0440", "y": "0420 441b", "z": "04440040",
    "0": "100105163645413010 1135", "1": "051610 0020", "2": "05163645440040",
    "3": "0516364544334241301001 1333", "4": "30360242", "5": "460603334241301001",
    "6": "4536160501103041423303", "7": "064610", "8": "130405163645443313 1302011030414233",
    "9": "0110304145361605041343",
}

# In code every letter is equally wide, so thin ones get feet to fill the space, and
# wide ones get squeezed.
MONO_GRID = {
    "f": "46362520 0444", "i": "142420 0040 2626", "j": "14343a2b1b0a 3636", "l": "162620 0040",
    "r": "0400 03143443", "t": "16112040 0444", "m": "0400 03142320 23344340", "w": "0410233044",
    "I": "0646 0040 2620", "W": "0610243046", "1": "052620 0040",
}

SOFTEN = 0.3  # how much of each side to shave off a gentle corner, up to 0.5


def soften(line):
    """Eases the cut corners, and leaves the sharp ones sharp."""
    pts = [complex(*p) for p in line]
    closed = len(pts) > 2 and pts[0] == pts[-1]
    out = [] if closed else [pts[0]]
    for i in range(0 if closed else 1, len(pts) - 1):
        a = pts[i] - pts[i - 1 if i else -2]
        b = pts[i + 1] - pts[i]
        if abs(cmath.phase(b / a)) < math.radians(60):
            out += [pts[i] - a * SOFTEN, pts[i] + b * SOFTEN]
        else:
            out.append(pts[i])
    out.append(out[0] if closed else pts[-1])
    return [(p.real, p.imag) for p in out]


def grid(spec):
    down = {"a": -1, "b": -2}
    lines = [[(int(p[i]), down.get(p[i + 1]) or int(p[i + 1])) for i in range(0, len(p), 2)] for p in spec.split()]
    widest = max(x for l in lines for x, _ in l)
    return [l[:1] if len(set(l)) == 1 else soften(l) for l in lines], widest


# Dots are drawn by hand: at text sizes Hershey's tiny diamonds turn to mush
DOT = lambda x, y: [(x, y)]
EXTRA = {
    ".": ([DOT(4.5, 0.6)], 9), ":": ([DOT(4.5, 0.6), DOT(4.5, 11)], 9),
    ",": ([[(5, 0.6), (3.2, -3.6)]], 9), ";": ([DOT(5, 11), [(5, 0.6), (3.2, -3.6)]], 9),
    "!": ([[(4.5, 21), (4.5, 6)], DOT(4.5, 0.6)], 9),
    "?": ([[(2, 17), (3, 19.5), (6, 21), (10, 21), (13, 19.5), (14, 17), (13.5, 14.5), (8, 10), (8, 6)], DOT(8, 0.6)], 16),
    "'": ([[(4, 21), (4, 14.5)]], 8), '"': ([[(4, 21), (4, 14.5)], [(9, 21), (9, 14.5)]], 13),
    "{": ([[(14, 23), (10, 23), (8, 21), (8, 12), (2, 9), (8, 6), (8, -3), (10, -5), (14, -5)]], 16),
    "}": ([[(2, 23), (6, 23), (8, 21), (8, 12), (14, 9), (8, 6), (8, -3), (6, -5), (2, -5)]], 16),
    "`": ([[(3, 21), (6.5, 16.5)]], 10),
    "‘": ([[(5.2, 21), (3.4, 15)]], 8), "’": ([[(5, 21), (3.2, 15)]], 8),
    "“": ([[(5.4, 21), (3.4, 15)], [(10.4, 21), (8.4, 15)]], 14),
    "”": ([[(5.4, 21), (3.4, 15)], [(10.4, 21), (8.4, 15)]], 14),
    "…": ([DOT(4, 0.6), DOT(12, 0.6), DOT(20, 0.6)], 24),
    "·": ([DOT(4.5, 8)], 9), "•": ([DOT(6, 8)], 12),
    "-": ([[(3, 8), (13, 8)]], 16), "–": ([[(2, 8), (18, 8)]], 20), "—": ([[(1, 8), (27, 8)]], 28),
    "←": ([[(2, 8), (20, 8)], [(8, 14), (2, 8), (8, 2)]], 22),
    "→": ([[(2, 8), (20, 8)], [(14, 14), (20, 8), (14, 2)]], 22),
    "×": ([[(3, 2.5), (14, 13.5)], [(3, 13.5), (14, 2.5)]], 17),
    "©": (
        [[(12, 0), (6, 2), (2, 6), (2, 14), (6, 19), (12, 21), (18, 19), (22, 14), (22, 6), (18, 2), (12, 0)],
         [(16, 14), (13, 15.5), (10, 14.5), (8.5, 12), (8.5, 9), (10, 6.5), (13, 5.5), (16, 7)]], 24),
    "«": ([[(9, 14), (3, 8), (9, 2)], [(16, 14), (10, 8), (16, 2)]], 19),
    "»": ([[(3, 14), (9, 8), (3, 2)], [(10, 14), (16, 8), (10, 2)]], 19),
    "ƒ": ([[(14, 20), (12, 21), (10, 20), (9, 17), (6, -3), (4.5, -6), (2, -6)], [(4, 11), (13, 11)]], 16),
}


def build(family, weight, style, width, mono, path):
    glyphs, metrics, cmap = {}, {}, {}

    def add(name, strokes, w, code=None):
        on_grid = code is not None and chr(code) in GRID
        if on_grid:
            sx, sy, lift = STEP_X_MONO if mono else STEP_X, STEP_Y, EDGE
            advance = MONO if mono else math.ceil((w + 2) * sx / PX) * PX
            shift = PX + EDGE + (max(4 - w, 0) / 2 * sx if mono else 0)
        else:
            sx, sy, lift = min(SCALE_X, MONO / max(w, 1) * 0.98) if mono else SCALE_X, SCALE_Y, EDGE
            advance = MONO if mono else round(w * sx / PX) * PX
            shift = (advance - w * sx) / 2
        advance = round(advance)
        shapes = []
        for s in strokes:
            if len(s) > 2 and not on_grid:
                s = LineString(s).simplify(ANGULAR).coords
            pts = [(x * sx + shift, y * sy + lift) for x, y in s]
            if len(pts) == 1:
                shapes.append(Point(pts[0]).buffer(width * 0.75, cap_style="square"))
            else:
                shapes.append(LineString(pts).buffer(width / 2, quad_segs=3, cap_style="square", join_style="round"))
        pen = TTGlyphPen(None)
        if shapes:
            merged = unary_union(shapes).simplify(1.5)
            for poly in getattr(merged, "geoms", [merged]):
                poly = orient(poly, -1)
                for ring in [poly.exterior, *poly.interiors]:
                    pts = [(round(x), round(y)) for x, y in ring.coords[:-1]]
                    pen.moveTo(pts[0])
                    for p in pts[1:]:
                        pen.lineTo(p)
                    pen.closePath()
        glyphs[name] = pen.glyph()
        metrics[name] = advance
        if code is not None:
            cmap[code] = name

    add(".notdef", [[(2, 0), (2, 21), (14, 21), (14, 0), (2, 0)]], 16)
    add("space", [], 11, 0x20)
    cmap[0xA0] = "space"
    for code in range(0x21, 0x7F):
        ch = chr(code)
        strokes, w = grid(MONO_GRID[ch]) if mono and ch in MONO_GRID else EXTRA[ch] if ch in EXTRA else grid(GRID[ch]) if ch in GRID else source(ch)
        add(f"u{code:04X}", strokes, w, code)
    for ch, (strokes, w) in EXTRA.items():
        if ord(ch) > 0x7E:
            add(f"u{ord(ch):04X}", strokes, w, ord(ch))

    order = list(glyphs)
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    table = fb.font["glyf"]
    fb.setupHorizontalMetrics({n: (metrics[n], getattr(table[n], "xMin", 0)) for n in order})
    fb.setupHorizontalHeader(ascent=920, descent=-260)
    fb.setupNameTable({"familyName": family, "styleName": style})
    fb.setupOS2(sTypoAscender=920, sTypoDescender=-260, usWinAscent=920, usWinDescent=260, usWeightClass=weight, sxHeight=500, sCapHeight=708)
    fb.setupPost(keepGlyphNames=False, isFixedPitch=int(mono))
    fb.font.flavor = "woff2"
    fb.save(path)


# Strokes are a whole number of pixels too, or they'd come out uneven
build("Beam", 400, "Regular", 2 * PX, False, "public/fonts/beam-400.woff2")
build("Beam", 700, "Bold", 3 * PX, False, "public/fonts/beam-700.woff2")
build("Beam Mono", 400, "Regular", 2 * PX, True, "public/fonts/beam-mono.woff2")
