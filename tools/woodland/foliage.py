"""Leaves, needles and the sprays they make.

A spray is the end of a branch, about a metre of twig with every leaf modelled. It lies along
+Y with its upper face to +Z. The near trees wear photographs of these sprays on cards; the
photographs of whole trees and boughs are taken of the modelled leaves themselves.
"""

import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from shell import Shell, tube, turn_about, unit

# Half outlines from the stalk to the tip of a leaf one unit long, drawn from the usual keys for
# northern red oak, red and sugar maple, tulip poplar, mountain laurel and rosebay rhododendron.
OUTLINES = {
    "oak": [
        (0.012, 0), (0.05, 0.045), (0.15, 0.13), (0.21, 0.175), (0.1, 0.215), (0.12, 0.27), (0.3, 0.32),
        (0.35, 0.385), (0.27, 0.392), (0.125, 0.42), (0.135, 0.485), (0.33, 0.56), (0.405, 0.655),
        (0.31, 0.645), (0.13, 0.64), (0.13, 0.7), (0.25, 0.785), (0.285, 0.865), (0.18, 0.85), (0.085, 0.845),
        (0.06, 0.92), (0, 1),
    ],
    "maple": [
        (0.012, 0), (0.14, -0.03), (0.3, 0.03), (0.41, 0.1), (0.36, 0.17), (0.255, 0.245), (0.36, 0.33),
        (0.47, 0.395), (0.6, 0.545), (0.47, 0.545), (0.42, 0.59), (0.31, 0.53), (0.165, 0.46), (0.18, 0.6),
        (0.25, 0.71), (0.135, 0.735), (0.105, 0.83), (0, 1),
    ],
    "poplar": [
        (0.012, 0), (0.16, 0.005), (0.32, 0.075), (0.49, 0.27), (0.42, 0.36), (0.285, 0.445), (0.29, 0.56),
        (0.385, 0.76), (0.43, 0.9), (0.27, 0.9), (0.12, 0.925), (0, 0.845),
    ],
    "laurel": [(0.012, 0), (0.08, 0.1), (0.155, 0.28), (0.175, 0.48), (0.14, 0.72), (0.07, 0.9), (0, 1)],
    "rhododendron": [(0.012, 0), (0.06, 0.1), (0.115, 0.26), (0.145, 0.5), (0.135, 0.72), (0.08, 0.9), (0, 1)],
}
# How wide a leaf is and where, for the leaves of a whole tree. Nobody sees those closer than a
# photograph, so each is a folded kite.
KITES = {"oak": (0.34, 0.55), "maple": (0.5, 0.42), "poplar": (0.44, 0.5), "laurel": (0.19, 0.5), "rhododendron": (0.17, 0.5)}


def blade(species, plain=False, fold=0.32, curl=0.2):
    """One leaf: points, faces and texture coordinates (across, along)."""
    if plain:
        w, m = KITES[species]
        flat = np.array([[0, 0], [w, m], [0, 1.0], [-w, m], [0, m]])
        z = np.array([0, fold * w - curl * m**2, -curl, fold * w - curl * m**2, -curl * m**2])
        return np.column_stack([flat, z]), np.array([[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]), flat
    half = OUTLINES[species]
    rim = half + [(-x, y) for x, y in reversed(half[:-1])]
    tip = half[-1][1]
    ribs = [(0.0, tip * k / 7) for k in range(1, 7)]
    cloud = [Vector(p) for p in rim + ribs]
    ring = list(range(len(rim)))
    # Keep the triangles inside the outline: the constrained edges are its boundary.
    points, _, faces, *_ = delaunay_2d_cdt(cloud, [], [ring], 1, 1e-6)
    flat = np.array([tuple(p) for p in points])
    x, y = flat[:, 0], flat[:, 1]
    # A leaf folds along its midrib, its tip falls, and its lobes cup or lift a little.
    z = fold * np.abs(x) - curl * y**2 + 0.12 * np.sin(6 * y + 5 * np.abs(x)) * np.abs(x)
    return np.stack([x, y, z], 1), np.array([tuple(f) for f in faces]), flat


def place(shell, template, origin, along, up, size, tone):
    """Put many leaves at once. `along` and `up` steer each one; `tone` is per leaf."""
    points, faces, uv = template
    k, n = len(origin), len(points)
    y = unit(along)
    x = unit(np.cross(y, up))
    z = np.cross(x, y)
    basis = np.stack([x, y, z], -1)
    world = np.einsum("kij,nj->kni", basis * size[:, None, None], points) + origin[:, None]
    f = faces[None] + (np.arange(k) * n)[:, None, None]
    # The vertex normal of a leaf is nearly its own plane; folding is left to the geometry.
    shell.add(
        world.reshape(-1, 3),
        f.reshape(-1, 3),
        uv=np.broadcast_to(uv, (k, n, 2)).reshape(-1, 2),
        normal=np.broadcast_to(z[:, None], (k, n, 3)).reshape(-1, 3),
        tone=np.broadcast_to(tone[:, None], (k, n, 4)).reshape(-1, 4),
    )


def shoot_path(rng, start, heading, length, lift, steps=7, wander=0.12):
    """A twig that wanders a little and droops under its leaves."""
    direction = unit(heading)
    path = [np.asarray(start, dtype=float)]
    step = length / (steps - 1)
    for i in range(1, steps):
        direction = unit(direction + rng.normal(0, wander, 3) * [1, 1, 0.7] + [0, 0, lift * step])
        path.append(path[-1] + direction * step)
    return np.array(path)


def along_path(path, t):
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    s = np.asarray(t) * run[-1]
    point = np.stack([np.interp(s, run, path[:, i]) for i in range(3)], -1)
    i = np.clip(np.searchsorted(run, s, side="right") - 1, 0, len(path) - 2)
    return point, unit(path[i + 1] - path[i])


BARK = [0.62, 0.0, 1.0, 1.0]
# The square each spray is photographed in, in metres, and how high its stalk starts there.
SPAN = {"laurel": 0.95, "rhododendron": 1.0}
FOOT = 0.035


def span(species):
    return SPAN.get(species, 1.15)

BROADLEAF = {
    # leaf length, leaves per metre of shoot, leaves in the rosette at a shoot's end, stalk,
    # angle from the shoot, droop of the blade, opposite pairs
    "oak": dict(leaf=0.2, dense=14, rosette=3, stalk=0.02, open=(0.6, 1.15), droop=0.32, pair=False),
    "maple": dict(leaf=0.17, dense=18, rosette=3, stalk=0.055, open=(0.7, 1.2), droop=0.4, pair=True),
    "poplar": dict(leaf=0.17, dense=15, rosette=2, stalk=0.07, open=(0.65, 1.2), droop=0.3, pair=False),
}


def broadleaf(species, seed, length=1.02, plain=False):
    """A spray of a deciduous tree."""
    spec = BROADLEAF[species]
    rng = np.random.default_rng(seed)
    shell = Shell()
    sides = 3 if plain else 6
    leader = shoot_path(rng, (0, 0, 0), (rng.normal(0, 0.09), 1, 0.1), length * 0.86, -0.25, wander=0.07)
    shoots = [(leader, 0.011)]
    count = 9
    for i in range(count):
        t = 0.05 + 0.8 * (i + rng.uniform(-0.2, 0.2)) / (count - 1)
        start, along = along_path(leader, t)
        side = (-1) ** i
        angle = side * rng.uniform(0.7, 1.1)
        heading = turn_about([0, 0, 1], angle)[0] @ along + [0, 0, rng.normal(0.05, 0.13)]
        reach = length * (0.5 - 0.3 * t) * rng.uniform(0.88, 1.16)
        shoots.append((shoot_path(rng, start, heading, reach, -0.4, wander=0.09), 0.006))
        if t < 0.6:
            # The lower side shoots fork again, both ways.
            limb = shoots[-1][0]
            for way, spot in ((-side, rng.uniform(0.3, 0.5)), (side, rng.uniform(0.4, 0.6))):
                start, along = along_path(limb, spot)
                heading = turn_about([0, 0, 1], way * rng.uniform(0.5, 0.9))[0] @ along
                shoots.append((shoot_path(rng, start, heading, reach * 0.48, -0.4, wander=0.09), 0.004))
    origin, heading, up, size = [], [], [], []

    def leaf(at, along, turn, scale=1.0):
        direction = turn_about([0, 0, 1], turn)[0] @ along
        direction = unit(direction * [1, 1, 0.4] + [0, 0, -rng.uniform(0.1, spec["droop"] * 1.9)])
        stalk = spec["stalk"] * rng.uniform(0.6, 1.3)
        origin.append(at + direction * stalk + [0, 0, rng.uniform(-0.03, 0.045)])
        heading.append(direction)
        up.append(unit(np.array([rng.normal(0, 0.3), rng.normal(0, 0.3), 1.0])))
        size.append(spec["leaf"] * scale * rng.uniform(0.72, 1.14))

    for path, radius in shoots:
        reach = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        if not plain or radius > 0.005:
            line = path[::3] if plain else path
            pts, faces, normal, uv = tube(line, np.linspace(radius, radius * 0.4, len(line)), sides)
            shell.add(pts, faces, normal=normal, uv=uv, tone=BARK)
        first = 0.16 if radius > 0.01 else 0.1
        n = max(2, round(reach * spec["dense"] * (1 - first)))
        if spec["pair"]:
            n = max(1, n // 2)
        for j in range(n):
            t = first + (0.97 - first) * (j + rng.uniform(0, 0.8)) / n
            at, along = along_path(path, t)
            side = (-1) ** j
            leaf(at, along, side * rng.uniform(*spec["open"]))
            if spec["pair"]:
                leaf(at, along, -side * rng.uniform(*spec["open"]))
        at, along = along_path(path, 1.0)
        for j in range(spec["rosette"]):
            leaf(at, along, rng.uniform(-1.1, 1.1), 0.95)
    origin, heading, up, size = map(np.array, (origin, heading, up, size))
    k = len(origin)
    # Leaves in the light at the ends turn first; the ones beneath stay greener and darker.
    outer = np.clip(origin[:, 1] / length + np.abs(origin[:, 0]) * 0.5, 0, 1.2)
    high = np.clip((origin[:, 2] - np.percentile(origin[:, 2], 10)) / 0.16, 0, 1)
    light = 0.72 + 0.1 * high + rng.normal(0, 0.085, k)
    turn = np.clip(0.62 - 0.42 * outer + rng.normal(0, 0.26, k), 0, 1)
    tone = np.stack([np.clip(light, 0.42, 1), turn, np.zeros(k), np.ones(k)], 1)
    place(shell, blade(species, plain), origin, heading, up, size, tone)
    return shell


EVERGREEN = {
    "laurel": dict(leaf=0.1, whorl=11, sprigs=17, spread=0.42, droop=(0.0, 0.5)),
    "rhododendron": dict(leaf=0.175, whorl=11, sprigs=9, spread=0.38, droop=(0.3, 0.9)),
}


def rosette(species, seed, length=0.62, plain=False):
    """The top of a laurel or rhododendron: whorls of leathery leaves at the ends of the stems."""
    spec = EVERGREEN[species]
    rng = np.random.default_rng(seed)
    shell = Shell()
    origin, heading, up, size, turn = [], [], [], [], []
    ends = [np.array([0, length * 0.55, 0.06])]
    for i in range(spec["sprigs"] - 1):
        a = 2.4 * i + rng.uniform(-0.3, 0.3)
        r = spec["spread"] * length * np.sqrt((i + 0.8) / spec["sprigs"]) * 1.35
        ends.append(np.array([r * np.cos(a), length * 0.55 + r * np.sin(a) * 0.85, rng.uniform(-0.09, 0.03)]))
    for end in ends:
        base = np.array([end[0] * 0.15, 0.0, -0.12])
        middle = (base + end) / 2 + [0, 0, -0.05]
        pts, faces, normal, uv = tube([base, middle, end], [0.008, 0.006, 0.004], 3 if plain else 5)
        shell.add(pts, faces, normal=normal, uv=uv, tone=BARK)
        n = spec["whorl"] + rng.integers(-2, 2)
        for ring in range(3):
            m = (n, n // 2 + 1, 4)[ring]
            for j in range(m):
                a = 2 * np.pi * (j + 0.5 * ring + rng.uniform(-0.2, 0.2)) / m
                droop = rng.uniform(*spec["droop"]) - 0.6 * ring
                direction = unit([np.cos(a), np.sin(a), -droop])
                origin.append(end + direction * 0.012 + [0, 0, 0.012 * ring])
                heading.append(direction)
                up.append([rng.normal(0, 0.16), rng.normal(0, 0.16), 1])
                size.append(spec["leaf"] * (1 - 0.26 * ring) * rng.uniform(0.8, 1.15))
                turn.append(0.12 + 0.36 * ring)
    origin, heading, up, size, turn = map(np.array, (origin, heading, up, size, turn))
    k = len(origin)
    light = 0.72 + rng.normal(0, 0.1, k)
    tone = np.stack([np.clip(light, 0.4, 1), np.clip(turn + rng.normal(0, 0.16, k), 0, 1), np.zeros(k), np.ones(k)], 1)
    place(shell, blade(species, plain, fold=0.5, curl=0.16), origin, heading, up, size, tone)
    return shell


def frond(seed, length=1.06):
    """The hemlock spray for whole trees: each twig a feathered strip instead of its needles."""
    rng = np.random.default_rng(seed)
    shell = Shell()
    leader = shoot_path(rng, (0, 0, 0), (rng.normal(0, 0.06), 1, 0.05), length * 0.93, -0.55, steps=9, wander=0.05)
    pts, faces, normal, uv = tube(leader[::4], np.linspace(0.008, 0.004, 3), 3)
    shell.add(pts, faces, normal=normal, uv=uv, tone=[0.6, 0.1, 0.75, 1])
    origin, heading, size, wide, tone = [], [], [], [], []

    def strip(at, way, reach, width, tip):
        origin.append(at)
        heading.append(unit(way + [0, 0, -0.16]))
        size.append(reach)
        wide.append(width / reach)
        tone.append([0.62 + 0.14 * tip + rng.normal(0, 0.05), np.clip(0.5 - 0.5 * tip + rng.normal(0, 0.12), 0, 1), 0, 1])

    strip(leader[-3], leader[-1] - leader[-3], 0.2, 0.045, 1)
    count = 25
    for i in range(count):
        t = 0.06 + 0.88 * i / (count - 1)
        at, along = along_path(leader, t)
        side = (-1) ** i
        reach = length * (0.45 * (1 - t) ** 0.75 + 0.07) * rng.uniform(0.82, 1.14)
        way = turn_about([0, 0, 1], side * rng.uniform(0.78, 1.02))[0] @ along
        strip(at, way, reach, 0.045, t)
        for j in range(1, int(reach / 0.062)):
            f = j * 0.062 / reach
            turn = turn_about([0, 0, 1], (-1) ** j * rng.uniform(0.7, 1.0))[0] @ way
            strip(at + unit(way) * reach * f + [0, 0, -0.05 * f], turn, reach * 0.42 * (1 - 0.7 * f) + 0.035, 0.04, f)
    origin, heading, size, wide, tone = map(np.array, (origin, heading, size, wide, tone))
    k = len(origin)
    y = unit(heading)
    x = unit(np.cross(y, unit(np.stack([rng.normal(0, 0.12, k), rng.normal(0, 0.12, k), np.ones(k)], 1))))
    z = np.cross(x, y)
    half = (wide * size * 0.5)[:, None]
    points = np.stack([origin, origin + y * size[:, None] * 0.55 + x * half, origin + y * size[:, None], origin + y * size[:, None] * 0.55 - x * half], 1)
    faces = np.array([[0, 1, 2], [0, 2, 3]])[None] + (np.arange(k) * 4)[:, None, None]
    shell.add(points.reshape(-1, 3), faces.reshape(-1, 3), normal=np.repeat(z, 4, 0), uv=np.zeros((4 * k, 2)), tone=np.repeat(tone, 4, 0))
    return shell


def hemlock(seed, length=1.06):
    """A flat, feathery spray of eastern hemlock: needles in two ranks along fine twigs."""
    rng = np.random.default_rng(seed)
    shell = Shell()
    leader = shoot_path(rng, (0, 0, 0), (rng.normal(0, 0.06), 1, 0.05), length * 0.93, -0.55, steps=9, wander=0.05)
    twigs = [(leader, 0.008, 0.1)]
    count = 21
    for i in range(count):
        t = 0.07 + 0.88 * i / (count - 1)
        start, along = along_path(leader, t)
        side = (-1) ** i
        reach = length * (0.45 * (1 - t) ** 0.75 + 0.07) * rng.uniform(0.82, 1.14)
        heading = turn_about([0, 0, 1], side * rng.uniform(0.78, 1.02))[0] @ along + [0, 0, rng.normal(0, 0.05)]
        path = shoot_path(rng, start, heading, reach, -0.7, steps=6, wander=0.05)
        twigs.append((path, 0.004, 0.02))
        n = int(reach / 0.068)
        for j in range(1, n):
            s = j / n
            at, way = along_path(path, s)
            turn = (-1) ** j * rng.uniform(0.7, 1.0)
            twigs.append(
                (
                    shoot_path(
                        rng, at, turn_about([0, 0, 1], turn)[0] @ way, reach * 0.42 * (1 - 0.72 * s) + 0.035, -0.6, 4, 0.05
                    ),
                    0.0024,
                    0.0,
                )
            )
    needle = 0.024
    pitch = 0.0062
    origin, heading, size, tone = [], [], [], []
    for path, radius, first in twigs:
        pts, faces, normal, uv = tube(path, np.linspace(radius, radius * 0.45, len(path)), 4)
        shell.add(pts, faces, normal=normal, uv=uv, tone=[0.6, 0.1, 0.75, 1])
        reach = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        n = max(3, int(reach * (1 - first) / pitch))
        t = first + (1 - first) * (np.arange(n) + 0.5) / n
        at, way = along_path(path, t)
        tip = t**2
        for side in (-1, 1):
            angle = side * rng.uniform(1.05, 1.4, n) * (1 - 0.35 * tip)
            c, s = np.cos(angle), np.sin(angle)
            direction = np.stack([way[:, 0] * c - way[:, 1] * s, way[:, 0] * s + way[:, 1] * c, way[:, 2] - 0.05], 1)
            origin.append(at)
            heading.append(direction)
            # Needles are longest halfway along a twig, which leaves light between the twigs.
            size.append(0.45 + 0.55 * np.clip(1 - np.abs(t - 0.5) * 1.7, 0, 1) * rng.uniform(0.8, 1.15, n))
            shade = 0.66 + 0.2 * tip + rng.normal(0, 0.06, n)
            tone.append(np.stack([shade, np.clip(0.5 - 0.5 * tip + rng.normal(0, 0.12, n), 0, 1), 0 * t, 0 * t + 1], 1))
    origin, heading, size, tone = map(np.concatenate, (origin, heading, size, tone))
    k = len(origin)
    w = 0.13
    points = np.array([[-w, 0.0, 0], [w, 0.0, 0], [w * 0.8, 0.8, 0.02], [0, 1, 0], [-w * 0.8, 0.8, 0.02]])
    faces = np.array([[0, 1, 2], [0, 2, 4], [4, 2, 3]])
    up = np.stack([rng.normal(0, 0.12, k), rng.normal(0, 0.12, k), np.ones(k)], 1)
    place(shell, (points, faces, points[:, :2]), origin, heading, up, needle * size, tone)
    return shell


def spray(species, seed, plain=False):
    if species == "hemlock":
        model = frond(seed) if plain else hemlock(seed)
    elif species in EVERGREEN:
        model = rosette(species, seed, plain=plain)
    else:
        model = broadleaf(species, seed, plain=plain)
    # Keep every leaf inside its picture.
    xyz = model.xyz
    wide = span(species)
    middle = (xyz[:, 0].min() + xyz[:, 0].max()) / 2
    fit = min((wide - 0.05) / np.ptp(xyz[:, 0]), (wide - FOOT - 0.02) / xyz[:, 1].max())
    model.points = [(p - [middle, 0, 0]) * [min(fit, 1.12), min(fit, 1.12), 1] for p in model.points]
    return model


BRANCH = 1.95
"""How many sprays wide the picture of a branch is."""


def branch(species, seed, sprays):
    """The leafy end of a limb: sprays that overlap like shingles down both of its sides, drawn
    as large as on the near trees. One unit is the width of its picture, which begins at the
    origin. The branch lies along +Y, like a spray."""
    rng = np.random.default_rng(seed)
    shell = Shell()
    wide = span(species)
    limb = shoot_path(rng, (0, 0, 0), (rng.normal(0, 0.1), 1, 0), 0.98, -0.1, wander=0.08)
    pts, faces, normal, uv = tube(limb * wide, np.linspace(0.024, 0.01, len(limb)) * wide, 5)
    shell.add(pts, faces, normal=normal, uv=uv, tone=BARK)
    first = rng.choice([-1, 1])
    spots = [(0.97, rng.normal(0, 0.2), 0.84)]
    for t, open_to, size in ((0.76, 0.78, 0.7), (0.5, 1.02, 0.84), (0.25, 1.2, 0.82), (0.03, 1.45, 0.64)):
        for side in (first, -first):
            spots.append((t + rng.uniform(-0.12, 0.12), side * (open_to + rng.uniform(-0.22, 0.22)), size))
    # No branch is whole. One side shoot has broken off somewhere.
    spots.pop(rng.integers(1, len(spots)))
    for t, turn, size in spots:
        at, along = along_path(limb, np.clip(t, 0.02, 1))
        way = turn_about([0, 0, 1], -turn)[0] @ along
        way = unit(way * [1, 1, 0] + [0, 0, -rng.uniform(0.1, 0.5)])
        face = np.array([way[0] * 0.35, way[1] * 0.35, 1.0]) + rng.normal(0, 0.24, 3)
        face = unit(face - way * (way @ face))
        basis = np.stack([np.cross(way, face), way, face], -1)
        t = sprays[rng.integers(len(sprays))]
        size *= rng.uniform(0.8, 1.2)
        lift = np.array([0, 0, rng.uniform(0, 0.42)])
        world = (t.xyz * size) @ basis.T + (at + lift) * wide
        tone = t.field("tone").copy()
        leaf = tone[:, 2] < 0.5
        tone[leaf, 0] *= 1 + rng.normal(0, 0.06)
        tone[leaf, 1] = np.clip(tone[leaf, 1] + rng.normal(0, 0.09), 0, 1)
        shell.add(world, t.tris, normal=t.field("normal") @ basis.T, uv=t.field("uv"), tone=tone)
    # Leave a little room round it, and light it as the rounded mass it is part of.
    low, high = shell.xyz.min(axis=0), shell.xyz.max(axis=0)
    fit = 0.97 / max(BRANCH * wide, *(high - low)[:2])
    points = (shell.xyz - [(low[0] + high[0]) / 2, low[1], 0]) * fit
    dome = unit(points * [1.2, 1.2, 0] - [0, 0.5, 0] + [0, 0, 0.62])
    model = Shell()
    model.add(points, shell.tris, normal=unit(shell.field("normal") * 0.45 + dome * 0.8), uv=shell.field("uv"), tone=shell.field("tone"))
    return model
