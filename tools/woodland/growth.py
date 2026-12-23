"""How a tree stands: its crown, its limbs and where each spray of leaves hangs.

A crown is an envelope filled with boughs, the rounded masses you see on a hillside in autumn.
Limbs grow from the trunk towards the boughs by space colonization: every node of the tree
reaches for the unshaded points nearest to it, which gives forks, crooks and spacing that no
drawn curve has. Girths follow the pipe model, where a limb carries the sum of its twigs.
"""

from dataclasses import dataclass, field

import numpy as np

from shell import unit


@dataclass
class Habit:
    """The habit of one form of a species, in metres."""

    species: str
    height: float
    radius: float
    base: float
    """Height of the lowest leaves."""
    profile: list
    """Crown radius against height, both from 0 to 1."""
    bough: float
    """Radius of a bough low in the crown."""
    girth: float
    """Trunk radius above the root flare."""
    leader: float = 0.75
    """How far up the crown one trunk still leads, 1 for a spire."""
    rise: tuple = (0.5, 1.2)
    """Slope of the limbs, at the bottom and the top of the crown."""
    lean: float = 0.03
    lobes: float = 0.16
    """How much the crown swells and pinches round its girth."""
    uneven: float = 0.2
    """How far one bough stands out of the crown or falls back behind the next, as a share of
    its radius. Light and shade between them give a crown its depth from afar."""
    front: float = 0.0
    """How much lower the leaves come on the open side, +X, as a share of the crown."""
    flat: float = 0.66
    spacing: float = 0.98
    inner: int = 6
    under: float = 1.15
    """How fast the leaves thin out towards the underside of a bough."""
    sprays: float = 2.0
    """Layers of spray cards over a bough."""
    spray: float = 1.15
    """Span of a spray card."""
    hang: float = 0.25
    """How far a spray droops."""
    level: float = 0.3
    """How much a spray lies flat rather than facing out of its bough."""
    turning: float = 1.0
    """How far cards of leaves turn to the viewer, 1 for leaves that point all ways and 0 for
    the flat sprays of a hemlock."""
    grain: float = 1.0
    """Scale of the branching, 1 for a full-grown tree."""
    stems: int = 1
    """Stems from the ground."""
    twig: float = 0.014
    finest: float = 0.03
    """Radius of the thinnest limbs the near tree shows, on a full-grown tree."""
    seed: int = 1
    low: int = 0
    """Small living limbs on the trunk below the crown."""
    snags: int = 0
    """Dead stubs on the trunk below the crown."""


@dataclass
class Tree:
    habit: Habit
    nodes: np.ndarray
    parent: np.ndarray
    radius: np.ndarray
    boughs: np.ndarray
    """Centre and radius of each bough."""
    place: np.ndarray = field(default=None)
    """Spray centres."""
    basis: np.ndarray = field(default=None)
    """Spray axes as columns: across, along, face."""
    out: np.ndarray = field(default=None)
    """The direction each spray faces out of its bough and crown."""
    variant: np.ndarray = field(default=None)
    scale: np.ndarray = field(default=None)
    """Size of each spray, 1 for the habit's own."""
    exposure: np.ndarray = field(default=None)
    tint: np.ndarray = field(default=None)
    """Light and autumn turn of each spray."""


def profile_at(habit, t):
    points = np.array(habit.profile)
    return np.interp(t, points[:, 0], points[:, 1])


def swell(habit, rng):
    """A smooth, irregular scale of the crown radius by bearing and height."""
    waves = [(k, rng.uniform(0, 2 * np.pi), rng.uniform(0, 2 * np.pi), rng.uniform(1.5, 4)) for k in (1, 2, 3, 5)]
    size = np.array([0.8, 1, 0.8, 0.5])
    size = size / np.linalg.norm(size)

    def at(bearing, t):
        s = 0
        for (k, phase, tilt, climb), w in zip(waves, size):
            s = s + w * np.sin(k * bearing + phase + 1.2 * np.sin(climb * t + tilt))
        return 1 + habit.lobes * s

    return at


def make_boughs(habit, rng):
    """Fill the envelope with overlapping boughs."""
    shape = swell(habit, rng)
    crown = habit.height - habit.base
    found = []

    def floor(bearing):
        # On the open side the crown reaches lower, and on the shaded side it lifts.
        return habit.base - habit.front * crown * 0.5 * np.cos(bearing)

    def attempt(rho, tries, spacing, scale=1.0):
        for _ in range(tries):
            t = rng.uniform(0, 1) ** 0.92
            bearing = rng.uniform(0, 2 * np.pi)
            low = floor(bearing)
            size = habit.bough * (1.12 - 0.42 * t) * rng.uniform(0.8, 1.22) * scale
            reach = habit.radius * profile_at(habit, t) * shape(bearing, t)
            z = low + (habit.height - low) * t
            z = min(z, habit.height - size * habit.flat * 0.92)
            r = max(0, reach * (1 + habit.uneven * rng.uniform(-1.25, 0.75)) - size * 0.82) * rho
            if rho == 1 and rng.uniform() > 0.25 + 0.75 * reach / habit.radius:
                continue
            c = np.array([r * np.cos(bearing), r * np.sin(bearing), z])
            others = np.array(found)
            gap = np.linalg.norm((others[:, :3] - c) * [1, 1, 1 / habit.flat], axis=1)
            if np.all(gap > spacing * (size + others[:, 3]) * 0.7):
                found.append(np.array([*c, size]))

    # A crown always closes over its leader, a spire with no more than a tuft.
    top = habit.bough * (0.34 if habit.leader > 0.95 else 0.72)
    found.append(np.array([0, 0, habit.height - top * habit.flat, top]))
    attempt(1.0, 2600, habit.spacing)
    before = len(found)
    for _ in range(40):
        if len(found) - before >= habit.inner:
            break
        attempt(rng.uniform(0.15, 0.6), 30, habit.spacing * 0.9)
    for i in range(habit.low):
        # A few small, leafy limbs low on the trunk.
        t = (i + rng.uniform(0.2, 0.8)) / habit.low
        z = habit.base * (0.56 + 0.4 * t)
        bearing = 2.4 * i + rng.uniform(-0.5, 0.5)
        reach = habit.radius * rng.uniform(0.5, 0.78)
        for k in range(4):
            f = 0.4 + 0.2 * k
            size = habit.bough * (0.42 - 0.05 * k) * rng.uniform(0.8, 1.2)
            side = bearing + rng.uniform(-0.3, 0.3)
            lift = habit.bough * (0.16 * k + rng.uniform(-0.12, 0.12))
            found.append(np.array([reach * f * np.cos(side), reach * f * np.sin(side), z + lift, -size]))
    return np.array(found)


def attractors(habit, boughs, rng, crowd=17):
    points = []
    crowd = crowd / habit.grain**1.6
    for x, y, z, size in np.abs(boughs * [0, 0, 0, 1]) + boughs * [1, 1, 1, 0]:
        n = max(5, int(crowd * size**1.6))
        d = unit(rng.normal(size=(n, 3)) + [0, 0, 0.35])
        r = size * rng.uniform(0.3, 0.8, (n, 1))
        points.append([x, y, z] + d * r * [1, 1, habit.flat])
    return np.concatenate(points)


def grow(habit, boughs, rng):
    """Space colonization, with limbs that climb at the slope their species prefers."""
    step, kill = 0.34 * habit.grain, 0.62 * habit.grain
    crown = habit.height - habit.base
    targets = attractors(habit, boughs, rng)
    top = habit.base + crown * habit.leader
    count = int((top + 0.7 * habit.grain) / step)
    heights = np.linspace(-0.7 * habit.grain, top, count)
    drift = np.cumsum(rng.normal(0, habit.lean, (count, 2)), axis=0) * np.clip(heights / 6, 0, 1)[:, None]
    # Keep the leader within the crown it carries.
    drift -= drift[-1] * np.clip(heights / top, 0, 1)[:, None] * 0.55
    nodes = [np.array([dx, dy, z]) for (dx, dy), z in zip(drift, heights)]
    parent = [-1, *range(count - 1)]
    lowest = max(0.8, habit.base * 0.3)
    usable = [z > lowest for z in heights]
    for k in range(1, habit.stems):
        # More stems lean out from the same root.
        bearing = 2 * np.pi * (k + rng.uniform(-0.25, 0.25)) / max(1, habit.stems - 1)
        way = unit([np.cos(bearing), np.sin(bearing), rng.uniform(1.1, 1.9)])
        last = int(np.argmin(np.abs(heights + 0.3 * habit.grain)))
        for _ in range(int(habit.height * 0.42 / step)):
            nodes.append(nodes[last] + way * step)
            parent.append(last)
            last = len(nodes) - 1
            usable.append(nodes[-1][2] > lowest)
            way = unit(way + rng.normal(0, 0.12, 3) + [0, 0, 0.05])

    def slope(z):
        t = np.clip((z - habit.base) / crown, 0, 1)
        return habit.rise[0] + (habit.rise[1] - habit.rise[0]) * t

    best = np.full(len(targets), np.inf)
    owner = np.full(len(targets), -1)
    alive = np.ones(len(targets), dtype=bool)

    def offer(first):
        """Let new nodes claim the points they reach most easily."""
        fresh = np.array(nodes[first:])
        ok = np.array(usable[first:])
        if not ok.any():
            return
        gap = targets[None] - fresh[:, None]
        run = np.linalg.norm(gap[..., :2], axis=-1)
        # A limb that would have to run flat or fall to its bough costs more than one that climbs.
        shortfall = np.maximum(0, slope(fresh[:, 2])[:, None] * run - gap[..., 2])
        cost = np.linalg.norm(gap, axis=-1) + 0.85 * shortfall
        cost[~ok] = np.inf
        i = np.argmin(cost, axis=0)
        c = cost[i, np.arange(len(targets))]
        better = c < best
        best[better] = c[better]
        owner[better] = first + i[better]
        near = np.linalg.norm(gap, axis=-1).min(axis=0) < kill
        alive[near] = False

    offer(0)
    for _ in range(140):
        if not alive.any():
            break
        first = len(nodes)
        active = np.unique(owner[alive])
        for i in active:
            mine = alive & (owner == i)
            pull = unit(targets[mine] - nodes[i])
            along = unit(nodes[i] - nodes[parent[i]]) if parent[i] >= 0 else np.array([0, 0, 1.0])
            way = unit(pull.mean(axis=0) + 0.42 * along + rng.normal(0, 0.07, 3))
            if i < count:
                # Leave the trunk at an angle rather than along it.
                flat = unit(way * [1, 1, 0])
                way = unit(way + flat * 0.35)
            nodes.append(nodes[i] + way * step)
            parent.append(int(i))
            usable.append(True)
        offer(first)
        if len(nodes) > 12000:
            break
        # A node whose child did not come nearer would spin; retire its points.
        stuck = alive & (owner < first)
        moved = np.zeros(len(targets), dtype=bool)
        moved[stuck] = np.isin(owner[stuck], active)
        alive[moved & (rng.uniform(size=len(targets)) < 0.4)] = False
    nodes, parent = np.array(nodes), np.array(parent)
    return nodes, parent, count


def snag(nodes, parent, trunk, habit, rng):
    """Short dead stubs where the shaded lower limbs died."""
    nodes, parent = list(nodes), list(parent)
    levels = [i for i in range(trunk) if habit.base * 0.3 < nodes[i][2] < habit.base * 0.95]
    for k in range(habit.snags if levels else 0):
        i = levels[rng.integers(len(levels))]
        a = rng.uniform(0, 2 * np.pi)
        way = unit([np.cos(a), np.sin(a), rng.uniform(0.1, 0.6)])
        last = i
        for j in range(rng.integers(3, 6)):
            nodes.append(np.array(nodes[last]) + way * 0.24)
            parent.append(last)
            last = len(nodes) - 1
            way = unit(way + rng.normal(0, 0.16, 3))
    return np.array(nodes), np.array(parent)


def girths(nodes, parent, trunk, habit, power=2.25):
    n = len(nodes)
    children = [[] for _ in range(n)]
    for i in range(1, n):
        children[parent[i]].append(i)
    r = np.zeros(n)
    for i in range(n - 1, -1, -1):
        r[i] = habit.twig if not children[i] else sum(r[c] ** power for c in children[i]) ** (1 / power)
    # Heavier near the trunk, so its girth is the one asked for and the twigs keep theirs.
    breast = int(np.argmin(np.abs(nodes[:trunk, 2] - 1.4)))
    gain = habit.girth / r[breast]
    share = np.clip((r - habit.twig) / (r[breast] - habit.twig), 0, 1)
    r = r * (1 + (gain - 1) * share**0.5)
    # Limbs below the crown stand alone, so they have to be seen to carry their leaves.
    low = np.arange(n) >= trunk
    low &= (nodes[:, 2] < habit.base * 0.97) & (habit.low > 0)
    r[low] = np.maximum(r[low], habit.finest * habit.grain * 1.05)
    # A trunk tapers all the way, not only where limbs leave it.
    for i in range(trunk):
        t = np.clip(nodes[i, 2] / nodes[trunk - 1, 2], 0, 1)
        r[i] = min(r[i] * (1.06 - 0.16 * t), habit.girth * 1.06)
    return r, children


def smooth(nodes, parent, children, trunk, rounds=3):
    """Round the corners of the grid the limbs grew on."""
    p = nodes.copy()
    for _ in range(rounds):
        q = p.copy()
        for i in range(trunk, len(p)):
            if children[i]:
                q[i] = 0.5 * p[i] + 0.25 * p[parent[i]] + 0.25 * p[children[i][0]]
        p = q
    return p


def chains(parent, children, radius):
    """Split the tree into limbs, each following its thickest fork to a tip."""
    out = []
    stack = [(0, None)]
    while stack:
        start, origin = stack.pop()
        line = [] if origin is None else [origin]
        i = start
        while True:
            line.append(i)
            kids = sorted(children[i], key=lambda c: -radius[c])
            if not kids:
                break
            for c in kids[1:]:
                stack.append((c, i))
            i = kids[0]
        out.append(line)
    return out


def hang_sprays(habit, boughs, rng, variants):
    """Cover the outside of every bough with sprays, like shingles that lift at their ends."""
    place, basis, out, variant, scale, owner = [], [], [], [], [], []
    cover = habit.spray**2 * 0.5
    axis_z = habit.base + (habit.height - habit.base) * 0.42
    thin = boughs[:, 3] < 0
    boughs = np.abs(boughs * [0, 0, 0, 1]) + boughs * [1, 1, 1, 0]
    for b, (x, y, z, size) in enumerate(boughs):
        center = np.array([x, y, z])
        area = 4 * np.pi * size**2 * 0.8
        n = max(3 if thin[b] else 6, int(area * habit.sprays / cover * (0.3 if thin[b] else 0.5)))
        k = np.arange(n) + 0.5
        polar = np.arccos(1 - 2 * k / n * 0.88)
        bearing = np.pi * (1 + 5**0.5) * k + rng.uniform(0, 6)
        d = np.stack([np.sin(polar) * np.cos(bearing), np.sin(polar) * np.sin(bearing), np.cos(polar)], 1)
        d = unit(d + rng.normal(0, 0.13, d.shape))
        depth = rng.uniform(0.66, 1.0, (n, 1)) ** 0.7
        p = center + d * size * depth * [1, 1, habit.flat]
        # Leave out what other boughs would hide.
        gap = np.linalg.norm((p[:, None] - boughs[None, :, :3]) / [1, 1, habit.flat], axis=-1) / boughs[None, :, 3]
        gap[:, b] = 9
        buried = gap.min(axis=1) < 0.62
        keep = ~buried | (rng.uniform(size=n) < 0.1)
        # The underside of a bough is shaded and nearly bare.
        keep &= rng.uniform(size=n) < np.clip(1.02 + habit.under * d[:, 2], 0.12, 1)
        p, d = p[keep], d[keep]
        m = len(p)
        crown = unit(p - [0, 0, axis_z] * np.ones(3)) if m else p
        out_of = 1.35 - 1.1 * habit.level
        face = unit(out_of * (0.51 * d + 0.24 * crown) + [0, 0, habit.level] + rng.normal(0, 0.26 * out_of, (m, 3)))
        way = unit(0.5 * d + 0.35 * crown * [1, 1, 0.3] + [0, 0, -habit.hang] + rng.normal(0, 0.26, (m, 3)))
        way = way - face * (way * face).sum(-1, keepdims=True)
        way = unit(way)
        across = np.cross(way, face)
        place.append(p)
        basis.append(np.stack([across, way, face], -1))
        out.append(unit(0.6 * d + 0.4 * crown + [0, 0, 0.12]))
        variant.append(rng.integers(0, variants, m))
        # Sprays are smaller on the young wood at the top of a spire.
        young = np.clip(0.44 + 0.2 * (habit.height - p[:, 2]) / habit.spray, 0, 1) if habit.leader > 0.95 else 1
        scale.append(young * rng.uniform(0.88, 1.12, m))
        owner.append(np.full(m, b))
    if habit.leader > 0.95:
        # The leader itself: short shoots that reach out below and up at the tip.
        n = 13
        t = np.linspace(0, 1, n)
        bearing = 2.39996 * np.arange(n) + rng.uniform(0, 6)
        radial = np.stack([np.cos(bearing), np.sin(bearing), np.zeros(n)], 1)
        size = 0.62 - 0.24 * t
        way = unit(radial * (1 - 0.86 * t**1.5)[:, None] + np.stack([np.zeros(n), np.zeros(n), 0.1 + 1.2 * t**1.5], 1))
        stem = np.stack([np.zeros(n), np.zeros(n), habit.height - habit.spray * (1.7 - 1.35 * t)], 1)
        face = [0, 0, 1.0] * np.ones((n, 3)) + radial * 0.5
        face = unit(face - way * (way * face).sum(-1, keepdims=True))
        place.append(stem + way * (habit.spray * size * 0.45)[:, None])
        basis.append(np.stack([np.cross(way, face), way, face], -1))
        out.append(unit(radial + [0, 0, 0.5]))
        variant.append(rng.integers(0, variants, n))
        scale.append(size)
        owner.append(np.zeros(n, dtype=int))
    return tuple(np.concatenate(v) for v in (place, basis, out, variant, scale, owner))


def sphere(count):
    """Even directions over the whole sphere, from the zenith down."""
    k = np.arange(count) + 0.5
    polar = np.arccos(1 - 2 * k / count)
    bearing = np.pi * (1 + 5**0.5) * k
    return np.stack([np.sin(polar) * np.cos(bearing), np.sin(polar) * np.sin(bearing), np.cos(polar)], 1)


class Air:
    """How much light reaches each point of the crown from each direction.

    The leaves are spread over a grid, and the light of each direction is carried through it
    layer by layer, so asking about a point afterwards is a lookup.
    """

    RAYS = 40

    def __init__(self, habit, places, area, cell=0.42, extinction=0.4):
        self.cell = cell
        side = habit.radius * 1.55 + 4 * cell
        self.low = np.array([-side, -side, -1.2])
        size = np.ceil((np.array([side, side, habit.height + 1.5]) - self.low) / cell).astype(int) + 2
        density = np.zeros(size)
        for i, w in self.corners(places, size):
            np.add.at(density, tuple(i.T), w * area / cell**3)
        self.ways = sphere(self.RAYS)
        self.light = np.stack([self.carry(density * extinction, d) for d in self.ways], -1)
        # Blurred over a bough or so, the leaves thin out towards the outside of the crown.
        soft = density
        for axis in range(3):
            for _ in range(5):
                soft = (np.roll(soft, 1, axis) + 2 * soft + np.roll(soft, -1, axis)) / 4
        self.thinning = -np.stack(np.gradient(soft), -1)
        self.axis = np.array([0, 0, habit.base + (habit.height - habit.base) * 0.4])

    def corners(self, p, size):
        q = (p - self.low) / self.cell - 0.5
        q = np.clip(q, 0, np.array(size) - 1.001)
        i = np.floor(q).astype(int)
        f = q - i
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    step = np.array([dx, dy, dz])
                    yield i + step, np.prod(np.abs(1 - step - f), axis=-1)

    def carry(self, density, way):
        """Transmission along one direction for every cell, swept from the lit side."""
        axis = int(np.argmax(np.abs(way)))
        order = [axis, *(a for a in range(3) if a != axis)]
        grid = density.transpose(order)
        forward = way[axis] > 0
        if forward:
            grid = grid[::-1]
        shift = way[order[1:]] / abs(way[axis])
        length = self.cell / abs(way[axis])
        base = np.floor(shift).astype(int)
        part = shift - base

        def moved(layer):
            """The layer above, read where a ray from each cell crosses it."""
            out = np.zeros_like(layer)
            for a in (0, 1):
                for b in (0, 1):
                    w = abs(1 - a - part[0]) * abs(1 - b - part[1])
                    if w < 1e-9:
                        continue
                    dx, dy = base[0] + a, base[1] + b
                    h, k = layer.shape
                    x0, x1 = max(0, -dx), min(h, h - dx)
                    y0, y1 = max(0, -dy), min(k, k - dy)
                    out[x0:x1, y0:y1] += w * layer[x0 + dx : x1 + dx, y0 + dy : y1 + dy]
            return out

        depth = np.zeros_like(grid)
        above = np.zeros_like(grid[0])
        for z in range(len(grid)):
            # Half a cell's own leaves shade its middle.
            depth[z] = above + grid[z] * length * 0.5
            above = moved(above + grid[z] * length) if z + 1 < len(grid) else above
        if forward:
            depth = depth[::-1]
        return np.exp(-depth).transpose(np.argsort(order))

    def lookup(self, points):
        total = np.zeros((len(points), self.RAYS))
        for i, w in self.corners(points, self.light.shape[:3]):
            total += w[:, None] * self.light[tuple(i.T)]
        return total

    def outward(self, points):
        """The way out of the leaves round each point. It turns smoothly over the boughs of a
        crown, so all levels of a tree take the light alike, however large their cards are."""
        way = np.zeros((len(points), 3))
        for i, w in self.corners(points, self.light.shape[:3]):
            way += w[:, None] * self.thinning[tuple(i.T)]
        size = np.linalg.norm(way, axis=1, keepdims=True)
        return unit(way / np.maximum(size, np.percentile(size, 30) + 1e-9) + 0.3 * unit(points - self.axis) + [0, 0, 0.1])

    def exposure(self, points, normals):
        """The share of an open sky, with a little light back from the ground, 0 to 1."""
        d = self.ways
        weight = np.clip(0.35 + 0.65 * normals @ d.T, 0.03, 1)
        weight = weight * np.where(d[:, 2] > 0, 0.55 + 0.45 * d[:, 2], 0.16)[None]
        return (weight * self.lookup(points)).sum(axis=1) / weight.sum(axis=1)

    def openness(self, points):
        """The clearest view out from each point in any direction."""
        return np.sort(self.lookup(points), axis=1)[:, -5:].mean(axis=1)


def raise_tree(habit, variants=3):
    rng = np.random.default_rng(habit.seed)
    boughs = make_boughs(habit, rng)
    nodes, parent, trunk = grow(habit, boughs, rng)
    nodes, parent = snag(nodes, parent, trunk, habit, rng)
    radius, children = girths(nodes, parent, trunk, habit)
    nodes = smooth(nodes, parent, children, trunk)
    tree = Tree(habit, nodes, parent, radius, boughs)
    tree.children = children
    tree.trunk = trunk
    tree.place, tree.basis, tree.out, tree.variant, tree.scale, tree.owner = hang_sprays(habit, boughs, rng, variants)
    tree.air = Air(habit, tree.place, habit.spray**2 * 0.55, cell=0.42 * habit.grain**0.8)
    # Nobody can see the sprays buried in the middle of the crown.
    seen = tree.air.openness(tree.place) > 0.3
    for key in ("place", "basis", "out", "variant", "scale", "owner"):
        setattr(tree, key, getattr(tree, key)[seen])
    tree.exposure = tree.air.exposure(tree.place, tree.out)
    # Whole boughs turn together, and the sunlit outside turns before the shade.
    tree.boughs = boughs = np.abs(boughs * [0, 0, 0, 1]) + boughs * [1, 1, 1, 0]
    mood = rng.normal(0, 0.15, len(boughs))
    glow = rng.normal(0, 0.05, len(boughs))
    n = len(tree.place)
    t = np.clip((tree.place[:, 2] - habit.base) / (habit.height - habit.base), 0, 1)
    turn = 0.16 + mood[tree.owner] + 0.3 * (0.55 - tree.exposure) + 0.14 * (0.5 - t) + rng.normal(0, 0.07, n)
    light = 1 + glow[tree.owner] + rng.normal(0, 0.035, n)
    tree.tint = np.stack([light, turn], 1)
    return tree
