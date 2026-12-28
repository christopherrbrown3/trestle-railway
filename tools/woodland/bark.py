"""Bark, modelled as relief and photographed.

Each species gets a square of bark 2.5 m across, which is once round a grown trunk, and it meets
itself on all four sides. The plates of a trunk are what its growing girth tears apart, so they
are laid out as cells stretched up the trunk, with furrows where two cells meet.
"""

from dataclasses import dataclass

import numpy as np

SPAN = 2.5
"""Metres of trunk in one photograph, round it and up it."""


@dataclass
class Skin:
    across: int
    """Plates round the trunk."""
    up: int
    """Plates up the photograph."""
    furrow: float
    """Width of a furrow as a share of a plate."""
    deep: float
    """Depth of the furrows in metres."""
    crown: float
    """How round a plate is, 0 for a flat top."""
    wander: float
    """How far the furrows stray sideways, in plates."""
    crack: float
    """Cross checks in the plates."""
    scale: float
    """Thin scales lying on the plates."""
    plate: tuple
    """Colour of the plates, linear."""
    ditch: tuple
    """Colour at the bottom of the furrows."""
    seed: int = 1


SKINS = {
    # Long flat ridges like ski tracks, with rusty furrows.
    "oak": Skin(24, 5, 0.34, 0.024, 0.2, 0.55, 0.7, 0.35, (0.205, 0.185, 0.158), (0.085, 0.062, 0.046), 11),
    # Grey, with long plates that lift at their edges.
    "maple": Skin(15, 4, 0.2, 0.014, 0.12, 0.5, 0.5, 1.0, (0.23, 0.214, 0.189), (0.1, 0.083, 0.066), 23),
    # Even, interlacing ridges with pale furrows.
    "poplar": Skin(30, 7, 0.42, 0.017, 0.6, 0.75, 0.3, 0.2, (0.268, 0.252, 0.223), (0.145, 0.13, 0.11), 37),
    # Small rough scales, cinnamon where they have fallen.
    "hemlock": Skin(22, 11, 0.3, 0.02, 0.25, 0.55, 0.8, 1.0, (0.15, 0.121, 0.098), (0.078, 0.047, 0.031), 41),
}
ORDER = list(SKINS)
WEAR = {"laurel": "maple", "rhododendron": "maple"}
"""Shrubs have the bark of another, at their own scale."""
LIGHT = {"oak": 0.7, "maple": 0.8, "poplar": 0.98, "hemlock": 0.52}
"""How light each bark is from afar, where it has no photograph of its own."""


def fold(x, y, waves, rng):
    """Smooth noise that repeats every unit, from a few random waves."""
    out = np.zeros_like(x)
    for fx, fy, gain in waves:
        for _ in range(4):
            a, b = int(round(fx * rng.uniform(0.5, 1.2))), int(round(fy * rng.uniform(0.5, 1.2)))
            a *= rng.choice([-1, 1])
            out += gain * 0.5 * np.sin(2 * np.pi * (a * x + b * y) + rng.uniform(0, 2 * np.pi))
    return out


def plates(x, y, across, up, rng):
    """Distance from the nearest border of a grid of jittered cells that repeats, and the cell."""
    px = rng.uniform(0.12, 0.88, (up, across))
    py = rng.uniform(0.1, 0.9, (up, across))
    u, v = (x % 1) * across, (y % 1) * up
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    first = np.full(x.shape, 9.0)
    second = np.full(x.shape, 9.0)
    owner = np.zeros(x.shape, dtype=int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            a, b = (i + di) % across, (j + dj) % up
            # Every other row stands half a plate aside, as courses do.
            d = np.hypot(i + di + px[b, a] - u, (j + dj + py[b, a] - v) * 0.8)
            near = d < first
            second = np.where(near, first, np.minimum(second, d))
            owner = np.where(near, b * across + a, owner)
            first = np.where(near, d, first)
    return second - first, owner


def relief(name, n):
    """Height in metres and colour over an (n, n) grid, row 0 at the bottom."""
    skin = SKINS[name]
    rng = np.random.default_rng(skin.seed)
    y, x = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n, indexing="ij")
    stray = fold(x, y, [(2, 2, 0.8), (5, 7, 0.45), (13, 17, 0.3), (34, 40, 0.16)], rng)
    lift = fold(x, y, [(4, 2, 0.6), (9, 5, 0.4)], rng)
    border, owner = plates(x + stray * skin.wander / skin.across * 0.5, y + lift * 0.35 / skin.up, skin.across, skin.up, rng)
    k = np.clip(border / skin.furrow, 0, 1)
    top = k * k * (3 - 2 * k)
    dome = 1 - (1 - np.clip(border / 0.9, 0, 1)) ** 2
    count = skin.across * skin.up
    own = rng.uniform(0, 1, count)[owner]
    fine = fold(x, y, [(60, 26, 0.5), (110, 48, 0.4), (170, 90, 0.3)], rng)
    grain = fold(x, y, [(90, 7, 0.6), (190, 16, 0.5)], rng)
    checks, _ = plates(x + 0.004 * stray, y + 0.01 * fine, skin.across, skin.up * 7, rng)
    check = 1 - np.clip(checks / 0.16, 0, 1)
    flakes, flake = plates(x + 0.006 * fine, y + 0.004 * grain, int(skin.across * 1.6), skin.up * 5, rng)
    curl = np.clip(flakes / 0.5, 0, 1) * rng.uniform(0.2, 1, int(skin.across * 1.6) * skin.up * 5)[flake]
    # Between the great furrows each ridge splits again into narrow, ragged strips.
    strips, strip = plates(x + 0.012 * stray + 0.0035 * fine, y + 0.05 * lift, int(skin.across * 2.6), skin.up * 3, rng)
    split = np.clip(strips / 0.22, 0, 1)
    ragged = rng.uniform(0, 1, int(skin.across * 2.6) * skin.up * 3)[strip]
    height = skin.deep * (
        top * (0.56 + 0.44 * mixed(1, dome, skin.crown)) * (0.7 + 0.45 * own)
        + top * (0.3 * split * (0.4 + 0.9 * ragged) - 0.3)
        - 0.3 * skin.crack * check * top
        + 0.26 * skin.scale * curl * top
        + 0.075 * fine
        + 0.07 * grain * (0.4 + 0.6 * top)
    )
    plate, ditch = np.array(skin.plate), np.array(skin.ditch)
    face = top * (0.72 + 0.28 * split) * (1 - 0.25 * skin.crack * check)
    colour = ditch + (plate - ditch) * face[..., None]
    colour = colour * (0.8 + 0.2 * own[..., None] + 0.16 * ragged[..., None]) * (1 + 0.09 * fine[..., None] + 0.09 * grain[..., None])
    # Grey lichen in patches on the plates.
    patch = np.clip(fold(x, y, [(2, 2, 0.7), (6, 5, 0.6), (15, 13, 0.45)], rng) - 0.42, 0, 1)
    lichen = np.array([0.25, 0.262, 0.215])
    colour = colour + (lichen - colour) * (0.55 * np.clip(patch * 1.7, 0, 1) * top)[..., None]
    return height, np.clip(colour, 0.012, 0.6)


def mixed(a, b, t):
    return a + (b - a) * t


def panel(name, n=900):
    """The bark as a mesh one unit wide around the origin, its edges carried on past the picture
    so that the shading there is that of a trunk that goes on."""
    import bpy

    height, colour = relief(name, n)
    rim = n // 16
    index = np.arange(-rim, n + rim + 1)
    height = height[np.ix_(index % n, index % n)] / SPAN
    colour = colour[np.ix_(index % n, index % n)]
    m = len(index)
    at = (index + 0.5) / n - 0.5
    x, y = np.meshgrid(at, at)
    xyz = np.stack([x, y, height], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(m - 1), np.arange(m - 1), indexing="ij")
    a = (i * m + j).ravel()
    quads = np.stack([a, a + 1, a + m + 1, a + m], 1)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(xyz))
    mesh.vertices.foreach_set("co", xyz.astype(np.float32).ravel())
    mesh.loops.add(quads.size)
    mesh.loops.foreach_set("vertex_index", quads.astype(np.int32).ravel())
    mesh.polygons.add(len(quads))
    mesh.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    tone = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    rgba = np.concatenate([colour.reshape(-1, 3), np.ones((m * m, 1))], 1)
    tone.data.foreach_set("color", rgba.astype(np.float32).ravel())
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(quads), dtype=bool))
    return mesh
