"""Sandstone ledges and a heap of coal, sculpted in high detail and baked onto light meshes.

A ledge is carved as a distance field: beds of hard sandstone, split by joints into blocks that
have shifted, lost their corners or gone, over seams of softer shale that weather back beneath.
Half its height lies below the ground it stands on, so it can be set into the steepest bank.
The sculpture has about a million triangles. The game draws a few hundred to two thousand, and
reads the rest from the baked sheet: colour, the sky each point sees, and the lie of the stone.
"""

from dataclasses import dataclass

import bpy
import numpy as np

from shell import unit

CELL = 512
"""Each of the four stones gets a square of the sheet, two by two."""
STONES = ("outcrop1", "outcrop2", "outcrop3", "coalpile1")
LEVELS = {"outcrop": (1700, 280), "coalpile": (900, 220)}
"""Triangles of the near and the far mesh."""
LOOSE = (58, 10)
"""Loose pieces at each distance, eight triangles apiece."""
BURIED = -2.45
"""Nothing below this can come out of the steepest bank."""


def smoothed(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


class Noise:
    """Gradient-free value noise in three dimensions, from one table of random numbers."""

    def __init__(self, seed):
        self.table = np.random.default_rng(seed).uniform(-1, 1, (64, 64, 64)).astype(np.float32)

    def __call__(self, x, y, z):
        out = np.float32(0)
        i, j, k = (np.floor(a).astype(np.int32) for a in (x, y, z))
        u, v, w = (a - b for a, b in zip((x, y, z), (i, j, k)))
        u, v, w = (t * t * (3 - 2 * t) for t in (u, v, w))
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    out = out + (
                        self.table[(i + a) & 63, (j + b) & 63, (k + c) & 63]
                        * (u if a else 1 - u)
                        * (v if b else 1 - v)
                        * (w if c else 1 - w)
                    )
        return out

    def many(self, x, y, z, size, octaves=4, fall=0.5):
        out, gain, total = 0, 1.0, 0
        for o in range(octaves):
            f = 2.03**o / size
            out = out + gain * self(x * f + 7.3 * o, y * f - 3.1 * o, z * f + 1.7 * o)
            total += gain
            gain *= fall
        return out / total


@dataclass
class Bed:
    low: float
    high: float
    front: float
    """How far its face stands out of the bank at the nose, towards the viewer at -Y."""
    wide: float
    """Half its length. At both ends the face turns back into the bank."""
    middle: float = 0.0
    """Where along the ledge its nose is."""
    hard: bool = True


def shale(low, high, front, wide, middle=0.0):
    return Bed(low, high, front, wide, middle, False)


# Every bed has its own length and its own middle, so a ledge steps in and out as it climbs and
# has no straight side. Hard beds overhang the shale under them.
LEDGES = {
    # A long shelf with a broken upper storey to one side.
    "outcrop1": dict(
        seed=3,
        dip=0.05,
        beds=[
            Bed(-3.6, -1.5, 1.5, 2.3), shale(-1.55, -1.36, 1.2, 2.2), Bed(-1.4, -0.52, 1.52, 2.1, 0.3),
            shale(-0.58, -0.42, 1.14, 2.0, 0.2), Bed(-0.46, 0.5, 1.4, 2.3, -0.1), shale(0.44, 0.62, 0.96, 2.0),
            Bed(0.58, 1.5, 1.24, 1.75, -0.55), shale(1.44, 1.56, 0.74, 1.5, -0.6), Bed(1.52, 2.24, 0.8, 1.35, -0.95),
        ],
    ),
    # Thick rock that hangs out over its foot.
    "outcrop2": dict(
        seed=8,
        dip=-0.035,
        beds=[
            Bed(-3.6, -1.9, 1.46, 2.2, -0.1), Bed(-1.94, -1.16, 1.34, 2.3), shale(-1.22, -0.98, 1.0, 2.1, 0.2),
            Bed(-1.02, 0.02, 1.4, 2.0, 0.35), shale(-0.04, 0.16, 0.96, 2.0, 0.2), Bed(0.12, 1.32, 1.5, 2.3),
            shale(1.26, 1.38, 0.88, 1.6, 0.4), Bed(1.34, 1.94, 1.02, 1.5, 0.75), Bed(1.9, 2.26, 0.52, 0.95, 1.1),
        ],
    ),
    # Steps of thin beds, the way a stream or a road cut leaves them.
    "outcrop3": dict(
        seed=15,
        dip=0.028,
        beds=[
            Bed(-3.6, -1.7, 1.52, 2.3), Bed(-1.74, -1.1, 1.4, 2.1, -0.3), shale(-1.16, -0.96, 1.08, 2.1, -0.2),
            Bed(-1.0, -0.3, 1.5, 2.2, 0.2), Bed(-0.34, 0.2, 1.26, 2.3), shale(0.14, 0.3, 0.86, 2.0, 0.1),
            Bed(0.26, 0.86, 1.3, 1.9, 0.45), Bed(0.82, 1.24, 0.96, 2.05, -0.15), shale(1.18, 1.32, 0.56, 1.6, -0.3),
            Bed(1.28, 1.86, 0.86, 1.5, -0.65), Bed(1.82, 2.28, 0.44, 1.0, -0.3),
        ],
    ),
}
ENDS = 1.8
"""How far behind the middle the ends of a bed lie. That is behind its back, so there it ends."""
LINE = np.linspace(-3, 3, 3001)


def outline(bed, rng, noise):
    """How far a bed stands out along its length, and the joints that cut it. It is widest at its
    nose and turns back into the bank at both ends. Blocks have moved, and a few are gone."""
    t = np.clip(np.abs(LINE - bed.middle) / bed.wide, 0, 1)
    face = -ENDS + (bed.front + ENDS) * (1 - t**5) ** (1 / 5)
    flat = np.zeros_like(LINE, dtype=np.float32)
    seat = np.float32(bed.low * 3.1)
    face = face + (0.2 if bed.hard else 0.12) * noise.many(LINE.astype(np.float32), flat + seat, flat, 0.85, 3)
    joints = []
    if bed.hard:
        thick = bed.high - bed.low
        at = -bed.wide + rng.uniform(0.2, 0.9)
        steps = [rng.uniform(-0.1, 0.06)]
        while at < bed.wide - 0.2:
            joints.append(at)
            # Thick beds break into long blocks, and now and then one has slid away.
            at += rng.uniform(0.55, 1.15) * (0.7 + 0.7 * min(thick, 1.2))
            steps.append(-rng.uniform(0.32, 0.6) if rng.uniform() < 0.2 else rng.uniform(-0.17, 0.08))
        moved = np.full_like(LINE, steps[0])
        for x, before, after in zip(joints, steps, steps[1:]):
            moved += (after - before) * smoothed(x - 0.035, x + 0.035, LINE)
        face = face + moved
    slope = np.clip(np.gradient(face, LINE), -2.5, 2.5)
    return face, 1 / np.sqrt(1 + slope**2), joints


def bend(noise, x, y, z):
    """Everything bends a little together, so that no face is a plane and no joint a line."""
    wx = 0.1 * noise.many(x, y, z, 1.3, 2) + 0.035 * noise.many(x, y, z, 0.31, 2)
    wy = 0.13 * noise.many(x + 9, y, z, 0.9, 3)
    wz = 0.07 * noise.many(x, y + 9, z * 0.4, 1.5, 2)
    return wx, wy, wz


def ledge_field(spec, step):
    """The distance field of a ledge, over a grid of `step` metres. Z is up, the face looks to -Y."""
    rng = np.random.default_rng(spec["seed"])
    noise = Noise(spec["seed"] + 100)
    low, high = np.array([-2.75, -2.05, -3.0]), np.array([2.75, 1.85, 2.6])
    axes = [np.arange(a, b, step, dtype=np.float32) for a, b in zip(low, high)]
    x, y, z = np.meshgrid(*axes, indexing="ij")
    wx, wy, wz = bend(noise, x, y, z)
    px, py, pz = x + wx, y + wy, z + wz - spec["dip"] * x
    del wx, wy, wz
    field = np.full(x.shape, 9.0, dtype=np.float32)
    for bed in spec["beds"]:
        face, lean, joints = outline(bed, rng, noise)
        out = np.interp(px, LINE, face).astype(np.float32)
        plan = np.maximum(-(py + out) * np.interp(px, LINE, lean).astype(np.float32), py - 1.62)
        center, half = (bed.low + bed.high) / 2, (bed.high - bed.low) / 2
        corner = min(half * 0.62, rng.uniform(0.09, 0.19)) if bed.hard else 0.03
        # The upper edge weathers rounder than the lower one.
        up = np.abs(pz - center) - half + 0.06 * smoothed(0.35, -0.1, py + out) * (pz > center)
        a, b = plan + corner, up + corner
        slab = np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0) - corner
        for at in joints:
            # Joints stand open at the face and close further in.
            wide = rng.uniform(0.012, 0.05)
            leaning = rng.normal(0, 0.09)
            slit = wide * np.clip(1 - (py + out) / 0.75, 0, 1) - np.abs(px - at - leaning * (pz - center))
            slab = np.maximum(slab, slit)
        field = np.minimum(field, slab)
    # Weather: bedding laminae, pits, spalled corners and joints that opened along the beds.
    lamina = pz + 0.05 * noise.many(x, y, z, 0.7, 2)
    bands = noise(lamina * 11, x * 0.35, y * 0.35) * 0.6 + noise(lamina * 27, x * 0.8 + 5, y * 0.8) * 0.4
    rough = noise.many(x, y, z, 0.55, 5, 0.55)
    pits = np.maximum(0, noise.many(x + 3, y, z * 1.6, 0.13, 3) - 0.2)
    field = field - 0.034 * bands - 0.085 * rough + 0.08 * pits
    return field, axes, noise


def filled(field, span):
    """The field with every gap narrower than `span` cells closed: grown by half of it, then
    shrunk again. Joints cut a ledge into dozens of blocks that touch in places. No light mesh
    can follow that, so its shape comes from here and the joints from the baked relief."""
    for better in (np.minimum, np.maximum):
        for axis in range(3):
            lines = np.moveaxis(field, axis, 0)
            best = lines.copy()
            for k in range(1, span // 2 + 1):
                best[k:] = better(best[k:], lines[:-k])
                best[:-k] = better(best[:-k], lines[k:])
            field = np.moveaxis(best, 0, axis)
    return field


def carve(field, axes):
    """The surface of a distance field as points and quads or triangles."""
    import openvdb

    grid = openvdb.FloatGrid(9.0)
    # OpenVDB takes the numbers as they lie in memory, whatever their strides.
    grid.copyFromArray(np.ascontiguousarray(field, dtype=np.float32))
    points, triangles, quads = grid.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    step = axes[0][1] - axes[0][0]
    points = np.asarray(points, dtype=np.float64) * step + [a[0] for a in axes]
    return solid(points, np.asarray(quads, dtype=np.int64))


def solid(points, quads):
    """Leave out crumbs, and the hollows between blocks that no one can look into: a closed
    surface that faces inwards has less than no volume."""
    label = np.arange(len(points))
    a, b = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]]]).T
    while True:
        low = np.minimum(label[a], label[b])
        joined = label.copy()
        np.minimum.at(joined, label[a], low)
        np.minimum.at(joined, label[b], low)
        while not np.array_equal(joined, joined[joined]):
            joined = joined[joined]
        if np.array_equal(joined, label):
            break
        label = joined
    p, q, r, s = (points[quads[:, k]] for k in range(4))
    six = np.einsum("ij,ij->i", p, np.cross(q, r)) + np.einsum("ij,ij->i", p, np.cross(r, s))
    volume = np.bincount(label[quads[:, 0]], six / 6, len(points))
    keep = quads[volume[label[quads[:, 0]]] > 0.004]
    used = np.unique(keep)
    at = np.zeros(len(points), dtype=np.int64)
    at[used] = np.arange(len(used))
    return points[used], at[keep]


SAND = np.array([[0.52, 0.415, 0.27], [0.4, 0.305, 0.195], [0.46, 0.375, 0.255]])
GREY = np.array([0.39, 0.365, 0.31])
IRON = np.array([0.27, 0.145, 0.07])
SHALE = np.array([0.135, 0.118, 0.1])
LICHEN = np.array([0.36, 0.37, 0.3])
MOSS = np.array([0.075, 0.094, 0.03])
LITTER = np.array([0.165, 0.083, 0.038])


def stain(points, normals, spec, noise):
    """The colour of each point of a ledge: its bed, the grey of old faces, rust along the
    bedding, seeps below the shale, lichen where it is dry, and moss and dead leaves wherever
    they can lie. The finest grain is left to the shader, which has it from the board's own rock."""
    x, y, z = points.T.astype(np.float32)
    level = z + bend(noise, x, y, z)[2] - spec["dip"] * x
    bed = np.zeros(len(points), dtype=int)
    soft = np.zeros(len(points))
    drip = np.zeros(len(points))
    for k, b in enumerate(spec["beds"]):
        inside = (level > b.low) & (level <= b.high)
        bed[inside] = k
        if not b.hard:
            soft = np.maximum(soft, smoothed(b.low - 0.02, b.low + 0.03, level) * smoothed(b.high + 0.02, b.high - 0.03, level))
            drip = np.maximum(drip, smoothed(b.low - 0.8, b.low, level) * (level < b.low))
    base = SAND[(bed * 7 + spec["seed"]) % 3]
    broad = noise.many(x, y, z, 1.1, 3)
    lamina = z + 0.05 * noise.many(x, y, z, 0.7, 2)
    bands = noise(lamina * 11, x * 0.4, y * 0.4)
    colour = base * (1 + 0.2 * broad + 0.12 * bands)[:, None]
    up = normals[:, 2]

    def lay(over, amount):
        nonlocal colour
        colour = colour + (over - colour) * np.clip(amount, 0, 1)[:, None]

    # Old faces have gone grey. Where a block broke off lately the stone is still buff.
    lay(GREY * (1 + 0.2 * bands)[:, None], 0.72 * smoothed(-0.3, 0.25, noise.many(x - 5, y, z, 0.75, 3)))
    lay(IRON, 0.5 * smoothed(0.3, 0.8, bands + 0.5 * noise.many(x, y, z, 0.6, 2)))
    lay(SHALE, soft * 0.92)
    streak = noise.many(x, y, z * 0.09, 0.2, 2)
    lay(SHALE * 0.55, 0.7 * drip * smoothed(-0.05, 0.4, streak) * (1 - np.clip(up * 2, 0, 1)))
    lay(LICHEN, 0.65 * smoothed(0.08, 0.3, noise.many(x + 4, y, z, 0.42, 3)) * (up > -0.2) * (1 - soft))
    cling = noise.many(x, y, z + 6, 0.4, 3)
    lay(MOSS, 0.92 * smoothed(0.34, 0.74, up + 0.45 * cling))
    lay(LITTER * (1 + 0.3 * cling)[:, None], 0.9 * smoothed(0.66, 0.95, up + 0.32 * noise.many(x + 2, y, z, 0.3, 2)))
    # Damp earth creeps up from below.
    lay(np.array([0.06, 0.046, 0.03]), 0.4 * smoothed(0.2, -0.6, z + 0.3 * broad))
    return np.clip(colour, 0.015, 0.8)


def mesh_of(name, points, polygons, colour=None):
    mesh = bpy.data.meshes.new(name)
    sides = polygons.shape[1]
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.astype(np.float32).ravel())
    mesh.loops.add(polygons.size)
    mesh.loops.foreach_set("vertex_index", polygons.astype(np.int32).ravel())
    mesh.polygons.add(len(polygons))
    mesh.polygons.foreach_set("loop_start", np.arange(0, polygons.size, sides, dtype=np.int32))
    if colour is not None:
        layer = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.concatenate([colour, np.ones((len(colour), 1))], 1).astype(np.float32).ravel())
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(polygons), dtype=bool))
    return mesh


def normals_of(mesh):
    out = np.zeros(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("normal", out)
    return out.reshape(-1, 3)


def ledge(name, step=0.028):
    """The sculpture, and the plain body its light meshes are cut from."""
    spec = LEDGES[name]
    field, axes, noise = ledge_field(spec, step)
    points, quads = carve(field, axes)
    mesh = mesh_of(name, points, quads)
    colour = stain(points, normals_of(mesh), spec, noise)
    layer = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.concatenate([colour, np.full((len(colour), 1), 0.93)], 1).astype(np.float32).ravel())
    skip = 3
    body = carve(filled(field, 7)[::skip, ::skip, ::skip], [a[::skip] for a in axes])
    return mesh, mesh_of(f"{name}_body", *body)


def lump(rng):
    """A broken lump of coal: a few flat faces with sharp edges."""
    cuts = unit(rng.normal(size=(9, 3)))
    reach = rng.uniform(0.62, 1.0, 9)
    d = unit(rng.normal(size=(40, 3)))
    r = np.min(np.where(d @ cuts.T > 0.05, reach / np.maximum(d @ cuts.T, 0.05), 9), axis=1)
    return d * np.minimum(r, 1.25)[:, None]


def heap_height(x, y):
    """Two overlapping tips at the slope loose coal lies at. A scoop has bitten into the front."""
    a = np.hypot(x + 0.4, (y - 0.1) * 1.12)
    b = np.hypot(x - 0.86, (y + 0.24) * 1.15)
    ridge = np.maximum(1.62 - 0.84 * np.sqrt(a*a + 0.12), 1.19 - 0.82 * np.sqrt(b*b + 0.1))
    bite = np.exp(-((x + 0.3)**2 / 0.3 + (y + 1.05)**2 / 0.26))
    spill = np.exp(-((x - 1.4)**2 / 0.34 + (y - 0.6)**2 / 0.21))
    # Small slides leave shallow runnels. The roughness is that of coal, not of rock.
    furrows = 0.035 * np.sin(7 * np.arctan2(y - 0.1, x + 0.4)) * smoothed(0.1, 0.65, a)
    uneven = 0.15 * Noise(5).many(x, y, np.zeros_like(x), 0.42, 3)
    height = ridge - 0.24 * bite + 0.26 * spill + furrows + uneven
    return np.minimum(height, 1.94 * (1 - np.hypot(x / 2.21, y / 1.73)) + 0.4 * uneven)


def heap_uv(x, y):
    # The entire surface faces up. One continuous projection keeps the baked lumps intact,
    # with space at the edge for the loose pieces that share this sheet.
    return 0.75 + x / 9.9, 0.75 + y / 7.92


def spill_coal(body, count):
    """Big, angular lumps stand out of the slope and have rolled to the foot, so that the outline
    is one of coal. The first of them are the largest and lie on the heap at every distance."""
    import bmesh

    rng = np.random.default_rng(106)
    bm = bmesh.new()
    bm.from_mesh(body)
    layer = bm.loops.layers.uv.active
    for i in range(LOOSE[0]):
        a = rng.uniform(0, 2 * np.pi)
        foot = i % 5 < 2
        radius = rng.uniform(0.92, 1.03) if foot else 0.88 * rng.uniform(0.02, 1) ** 0.6
        x, y = 2.19 * radius * np.cos(a), 1.71 * radius * np.sin(a)
        size = rng.uniform(0.13, 0.18) if i < LOOSE[1] else rng.uniform(0.07, 0.15)
        # Loose lumps do not balance on a crest.
        for tip in ((-0.4, 0.1), (0.86, -0.24)):
            off = np.hypot(x - tip[0], y - tip[1])
            if off < 0.42:
                x, y = tip[0] + (x - tip[0]) * 0.42 / off, tip[1] + (y - tip[1]) * 0.42 / off
        turn = rng.uniform(0, 2 * np.pi)
        z = 0 if foot else float(heap_height(np.array([x]), np.array([y]))[0])
        around = [(turn + k * np.pi / 2 + rng.uniform(-0.3, 0.3), size * rng.uniform(0.7, 1.15),
                   size * rng.uniform(-0.2, 0.4)) for k in range(4)]
        lean = rng.uniform(-0.4, 0.4, 2) * size
        tall = size * rng.uniform(0.6, 0.95)
        if i >= count:
            continue
        ring = [bm.verts.new((x + r * np.cos(t), y + r * np.sin(t), z + h)) for t, r, h in around]
        peak = bm.verts.new((x + lean[0], y + lean[1], z + tall))
        base = bm.verts.new((x, y, z - 0.21))
        for left, right in zip(ring, ring[1:] + ring[:1]):
            for face in (bm.faces.new((left, right, peak)), bm.faces.new((right, left, base))):
                for loop in face.loops:
                    loop[layer].uv = heap_uv(*loop.vert.co.xy)
    bm.to_mesh(body)
    bm.free()


def coal():
    """The heap with every lump on it."""
    import bmesh

    rng = np.random.default_rng(77)
    bm = bmesh.new()
    count = 2100
    k = np.arange(count) + 0.5
    r = np.sqrt(k / count) * 1.06
    a = np.pi * (1 + 5**0.5) * k + rng.normal(0, 0.2, count)
    x, y = 2.21 * r * np.cos(a), 1.73 * r * np.sin(a)
    x, y = x + rng.normal(0, 0.03, count), y + rng.normal(0, 0.03, count)
    z = heap_height(x, y)
    # Big lumps roll to the foot of a heap; the crest is mostly small.
    size = 0.046 + 0.085 * rng.uniform(size=count) ** 2 * (0.45 + 0.7 * r)
    points, faces, colours, n = [], [], [], 0
    forms = []
    for _ in range(24):
        bm.clear()
        for p in lump(rng):
            bm.verts.new(p)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.verts.index_update()
        used = sorted({v.index for f in bm.faces for v in f.verts})
        at = {v: i for i, v in enumerate(used)}
        bm.verts.ensure_lookup_table()
        forms.append((np.array([bm.verts[v].co[:] for v in used]), np.array([[at[v.index] for v in f.verts] for f in bm.faces])))
    bm.free()
    for i in range(count):
        p, f = forms[rng.integers(24)]
        turn = np.linalg.qr(rng.normal(size=(3, 3)))[0]
        if np.linalg.det(turn) < 0:
            turn[:, 0] *= -1
        # Flat faces need their own corners.
        q = (p @ turn.T * size[i] * [1, 1, 0.85] + [x[i], y[i], max(z[i], -0.02) + size[i] * 0.25])[f].reshape(-1, 3)
        points.append(q)
        faces.append(np.arange(len(q)).reshape(-1, 3) + n)
        dust = 0.5 * rng.uniform() ** 2 + 0.45 * smoothed(0.75, 1.05, r[i])
        tone = np.array([0.021, 0.022, 0.024]) * rng.uniform(0.6, 1.5) * (1 - dust) + np.array([0.012, 0.012, 0.014]) * dust
        colours.append(np.concatenate([np.broadcast_to(tone, (len(q), 3)), np.full((len(q), 1), 0.3 + 0.55 * dust)], 1))
        n += len(q)
    points, faces, colours = map(np.concatenate, (points, faces, colours))
    lumps = mesh_of("coalpile1", points, faces)
    lumps.polygons.foreach_set("use_smooth", np.zeros(len(faces), dtype=bool))
    layer = lumps.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", colours.astype(np.float32).ravel())
    # The slack between the lumps.
    grid = np.linspace(-1, 1, 180)
    gx, gy = np.meshgrid(grid * 2.39, grid * 1.91, indexing="ij")
    gz = np.maximum(heap_height(gx, gy), -0.32)
    m = len(grid)
    i, j = np.meshgrid(np.arange(m - 1), np.arange(m - 1), indexing="ij")
    a = (i * m + j).ravel()
    quads = np.stack([a, a + m, a + m + 1, a + 1], 1)
    slack = mesh_of("slack", np.stack([gx, gy, gz], -1).reshape(-1, 3), quads)
    layer = slack.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    edge = smoothed(0.7, 1.05, np.hypot(gx / 2.21, gy / 1.73)).ravel()
    tone = np.array([0.016, 0.0155, 0.016]) - edge[:, None] * np.array([0.008, 0.007, 0.006])
    layer.data.foreach_set("color", np.concatenate([tone, np.full((len(tone), 1), 0.92)], 1).astype(np.float32).ravel())
    return lumps, slack, (points, faces, size)


def put(mesh, name=None):
    obj = bpy.data.objects.new(name or mesh.name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def select(active, *others):
    view = bpy.context.view_layer
    view.update()
    for obj in view.objects:
        obj.select_set(obj == active or obj in others)
    view.objects.active = active


def plain(obj):
    """The mesh of an object with its modifiers applied."""
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    bpy.data.objects.remove(obj)
    return mesh


def cut(mesh, triangles, name):
    """A copy with about this many triangles, taken away where they matter least."""
    obj = put(mesh.copy(), name)
    faces = sum(len(p.vertices) - 2 for p in mesh.polygons)
    modifier = obj.modifiers.new("Cut", "DECIMATE")
    modifier.ratio = min(1, triangles / faces)
    modifier.use_collapse_triangulate = True
    out = plain(obj)
    out.name = name
    return out


def drop(mesh, below):
    """Leave out the faces that never leave the ground."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if max(v.co.z for v in f.verts) < below], context="FACES")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def unwrap(mesh, cell):
    """Lay the mesh out flat in its square of the sheet."""
    obj = put(mesh)
    select(obj)
    mesh.uv_layers.new(name="uv")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.12, island_margin=0.012, area_weight=0.4)
    bpy.ops.object.mode_set(mode="OBJECT")
    layer = mesh.uv_layers[0].uv
    uv = np.zeros(len(layer) * 2, dtype=np.float32)
    layer.foreach_get("vector", uv)
    uv = uv.reshape(-1, 2)
    pad = 4 / CELL
    uv = (np.clip(uv, 0, 1) * (1 - 2 * pad) + pad + [cell % 2, cell // 2]) / 2
    layer.foreach_set("vector", uv.astype(np.float32).ravel())
    return obj


def developed(name, size):
    image = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    return image


def surface(name, channel):
    """What a sculpture shows the camera while it is baked: its colour, or its polish."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    tone = t.nodes.new("ShaderNodeAttribute")
    tone.attribute_name = "tone"
    glow = t.nodes.new("ShaderNodeEmission")
    t.links.new(tone.outputs[channel], glow.inputs["Color"])
    out = t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(glow.outputs[0], out.inputs["Surface"])
    return m


def bake(low, sculptures, reach):
    """Read the sculptures off the surface of the light mesh: colour with the sky in alpha, and
    the lie of the stone with its polish."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.seed = 1941
    cycles.use_adaptive_sampling = False
    cycles.use_denoising = False
    world = bpy.data.worlds.new("Sky")
    world.light_settings.distance = 1.1
    scene.world = world
    paint = bpy.data.materials.new("Low")
    paint.use_nodes = True
    node = paint.node_tree.nodes.new("ShaderNodeTexImage")
    paint.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(paint)
    select(low, *sculptures)
    size = 2 * CELL
    out = {}
    for name, kind, samples, channel in (("colour", "EMIT", 4, "Color"), ("polish", "EMIT", 4, "Alpha"), ("sky", "AO", 48, "Color"), ("lie", "NORMAL", 8, "Color")):
        cycles.samples = samples
        material = surface(name, channel)
        for obj in sculptures:
            obj.data.materials.clear()
            obj.data.materials.append(material)
        image = developed(name, size)
        node.image = image
        bpy.ops.object.bake(
            type=kind, use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2.2,
            margin=12, margin_type="EXTEND", normal_space="TANGENT", target="IMAGE_TEXTURES",
        )
        pixels = np.zeros(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        out[name] = pixels.reshape(size, size, 4)[..., :3].astype(np.float64)
        bpy.data.images.remove(image)
    return out


def soup(mesh):
    """A mesh as plain arrays, its corners split where the sheet is cut."""
    mesh.calc_loop_triangles()
    n = len(mesh.loop_triangles)
    loops = np.zeros(n * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get("loops", loops)
    vertex = np.zeros(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", vertex)
    uv = np.zeros(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers[0].uv.foreach_get("vector", uv)
    corners = np.column_stack([vertex[loops], np.round(uv.reshape(-1, 2)[loops] * 65536).astype(np.int64)])
    kept, index = np.unique(corners, axis=0, return_inverse=True)
    points = np.zeros(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", points)
    return dict(
        points=points.reshape(-1, 3)[kept[:, 0]],
        normal=normals_of(mesh)[kept[:, 0]],
        uv=kept[:, 1:] / 65536,
        faces=index.reshape(-1, 3),
    )


def quarry(say, step=0.028):
    """Every stone at two levels, with their common sheet. Returns plain meshes by node name, the
    colour sheet and the relief sheet."""
    size = 2 * CELL
    colour = np.zeros((size, size, 4))
    relief = np.full((size, size, 4), 0.5)
    meshes = {}
    for cell, name in enumerate(STONES):
        kind = name.rstrip("0123456789")
        near, far = LEVELS[kind]
        if kind == "outcrop":
            sculpture, body = ledge(name, step)
            sources = [put(sculpture)]
            low = cut(drop(body, BURIED), near, f"{name}_near")
            low = unwrap(low, cell)
            shot = bake(low, sources, 0.14)
        else:
            lumps, slack, _ = coal()
            sources = [put(lumps), put(slack)]
            body = cut(drop(slack.copy(), -0.3), near - LOOSE[0] * 8, f"{name}_near")
            layer = body.uv_layers.new(name="uv")
            for loop in body.loops:
                layer.uv[loop.index].vector = heap_uv(*body.vertices[loop.vertex_index].co.xy)
            low = put(body)
            shot = bake(low, sources, 0.17)
        x, y = (cell % 2) * CELL, (cell // 2) * CELL
        here = np.s_[y : y + CELL, x : x + CELL]
        sky = np.clip(shot["sky"][here][..., :1], 0, 1)
        colour[here] = np.concatenate([np.sqrt(np.clip(shot["colour"][here], 0, 1)), sky], -1)
        relief[here] = np.concatenate([shot["lie"][here][..., :2], np.clip(shot["polish"][here][..., :1], 0, 1), np.ones((CELL, CELL, 1))], -1)
        mesh = low.data
        mesh.materials.clear()
        # Reduce only the body. Collapsing a small loose chip can leave two coincident faces.
        if kind == "coalpile":
            distant = cut(mesh, far - LOOSE[1] * 8, f"{name}_far")
            spill_coal(mesh, LOOSE[0])
            spill_coal(distant, LOOSE[1])
        else:
            distant = cut(mesh, far, f"{name}_far")
        meshes[f"{name}_near"] = soup(mesh)
        bpy.data.objects.remove(low)
        meshes[f"{name}_far"] = soup(distant)
        for obj in sources:
            bpy.data.objects.remove(obj)
        say("stone", name, {k: len(v["faces"]) for k, v in meshes.items() if k.startswith(name)})
    return meshes, colour, relief
