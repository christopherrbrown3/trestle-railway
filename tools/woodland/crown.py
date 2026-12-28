"""Turn a grown tree into meshes: the modelled original, the near card tree and the middle tree."""

import numpy as np

import bark
from foliage import FOOT, span
from growth import chains
from shell import Shell, tube, unit

RISE = 16
"""Bark photographs that a packed texture coordinate can climb. src/view/foliage.ts reads the same."""


def thin(line, nodes, radius, spacing):
    """Drop the nodes of a limb that its silhouette would not miss."""
    keep = [line[0]]
    last = nodes[line[0]]
    way = None
    for i, k in enumerate(line[1:-1], 1):
        gap = np.linalg.norm(nodes[k] - last)
        ahead = unit(nodes[line[i + 1]] - nodes[k])
        turn = 0 if way is None else np.arccos(np.clip(ahead @ way, -1, 1))
        if gap > spacing * (1.4 + 9 * radius[k]) or (turn > 0.3 and gap > spacing):
            keep.append(k)
            last = nodes[k]
            way = ahead
        elif way is None:
            way = ahead
    if line[-1] != keep[-1]:
        keep.append(line[-1])
    return keep


def flare(tree, rng):
    """Root flare: the bole widens over the last metre, more along a few roots than between."""
    grain = tree.habit.grain
    count = int(rng.integers(4, 6))
    phase = rng.uniform(0, 2 * np.pi)
    uneven = rng.uniform(0.7, 1.25, count)
    heights = tree.nodes[:, 2]

    def lobes(ring, angle):
        near = np.exp(-np.maximum(heights[np.asarray(ring)], 0) / (0.42 * grain))
        k = (angle * count / (2 * np.pi) + phase) % count
        i = np.floor(k).astype(int) % count
        strength = uneven[i] * (1 - (k % 1)) + uneven[(i + 1) % count] * (k % 1)
        root = (0.5 + 0.5 * np.cos(2 * np.pi * (k % 1))) ** 1.25
        burl = 1 + 0.025 * np.sin(3 * angle + heights[np.asarray(ring)] * 1.7) + 0.02 * np.sin(5 * angle - heights[np.asarray(ring)] * 2.3)
        return burl + near * (0.1 + 1.05 * root * strength)

    return lobes


def facets(radius):
    """How many sides a limb of the near tree has."""
    return 18 if radius > 0.2 else 8 if radius > 0.09 else 5 if radius > 0.05 else 3


def limbs(tree, finest, sides, spacing):
    """Trunk and branches as one mesh. `sides(radius)` gives the facets of a limb.

    One bark photograph goes once round every limb, so thin limbs have the finer bark they
    should. Its height keeps its shape."""
    strip, count = bark.ORDER.index(bark.WEAR.get(tree.habit.species, tree.habit.species)), len(bark.ORDER)
    light = bark.LIGHT[bark.ORDER[strip]]
    rng = np.random.default_rng(tree.habit.seed + 5)
    shell = Shell()
    grow_at = flare(tree, rng)
    air = tree.air
    for n, line in enumerate(chains(tree.parent, tree.children, tree.radius)):
        body = line if n == 0 else line[1:]
        while len(body) > 1 and tree.radius[body[-1]] < finest:
            body.pop()
        line = body if n == 0 else [line[0], *body]
        if len(line) < 2 or (n and tree.radius[line[1]] < finest):
            continue
        r = tree.radius
        if n == 0:
            # The flare of the foot needs its rings close together.
            foot = [k for k in line[:-1] if tree.nodes[k][2] < 1.7 * tree.habit.grain]
            keep = foot[:: 1 if spacing < 0.4 * tree.habit.grain + 0.01 else 2] + thin(line[len(foot) :], tree.nodes, r, spacing)
        else:
            keep = thin(line, tree.nodes, r, spacing)
        path = tree.nodes[keep].copy()
        girth = r[keep].copy()
        m = sides(girth[1] if n else girth[0])
        lobes = None
        if n == 0:
            index = np.array(keep)

            def lobes(ring, angle, index=index):
                return grow_at(index[ring], angle)
        else:
            # A branch swells into the limb it leaves.
            girth[0] = min(girth[1] * 1.45, r[line[0]] * 0.92)
            collar = path[0] + (path[1] - path[0]) * 0.3
            path = np.insert(path, 1, collar, axis=0)
            girth = np.insert(girth, 1, girth[1] * 1.16)
        tip = girth[-1] * (0.35 if tree.children[line[-1]] == [] else 0.8)
        girth[-1] = tip
        # Bark is as high as it is wide at every ring, coarse at the roots and fine at the tips.
        ring = girth if n else girth * lobes(np.arange(len(path))[:, None], np.linspace(0, 2 * np.pi, 48, endpoint=False)[None]).mean(1)
        tile = np.maximum(0.35, 2 * np.pi * ring)
        climb = (2 * np.linalg.norm(np.diff(path, axis=0), axis=1) / (tile[1:] + tile[:-1])).sum()
        points, faces, normal, uv = tube(path, girth, m, tile * max(1, climb / RISE), girth=1, lobes=lobes)
        uv = np.stack([(strip + 0.004 + 0.992 * uv[:, 0]) / count, uv[:, 1] / RISE], 1)
        exposure = np.clip(air.exposure(points, normal), 0.03, 1)
        tone = np.stack([np.full(len(points), light), np.zeros(len(points)), np.ones(len(points)), exposure], 1)
        shell.add(points, faces, normal=normal, uv=uv, tone=tone)
    return shell


def original(tree, sprays):
    """Every leaf of the tree, for the camera only."""
    shell = Shell()
    for v, template in enumerate(sprays):
        mine = np.flatnonzero(tree.variant == v)
        if not len(mine):
            continue
        xyz, tris, uv = template.xyz, template.tris, template.field("uv")
        lean, tone = template.field("normal"), template.field("tone")
        k, n = len(mine), len(xyz)
        # A spray hangs from its stalk; the middle of its picture sits at the place the tree gave it.
        wide = span(tree.habit.species)
        shift = xyz - [0, wide / 2 - FOOT, 0]
        size = tree.habit.spray / wide * tree.scale[mine]
        world = np.einsum("kij,nj->kni", tree.basis[mine] * size[:, None, None], shift) + tree.place[mine][:, None]
        normal = np.einsum("kij,nj->kni", tree.basis[mine], lean)
        normal = unit(normal * 0.35 + tree.air.outward(world.reshape(-1, 3)).reshape(k, n, 3) * 0.85)
        t = np.broadcast_to(tone, (k, n, 4)).copy()
        leaf = 1 - t[..., 2:3]
        t[..., 0] *= np.where(leaf[..., 0] > 0.5, tree.tint[mine, 0][:, None], 1)
        t[..., 1] = np.clip(t[..., 1] + (tree.tint[mine, 1][:, None]) * leaf[..., 0], 0, 1)
        t[..., 3] = tree.air.exposure(world.reshape(-1, 3), normal.reshape(-1, 3)).reshape(k, n)
        f = tris[None] + (np.arange(k) * n)[:, None, None]
        shell.add(
            world.reshape(-1, 3),
            f.reshape(-1, 3),
            normal=normal.reshape(-1, 3),
            uv=np.broadcast_to(uv, (k, n, 2)).reshape(-1, 2),
            tone=t.reshape(-1, 4),
        )
    return shell


def outermost(tree, points):
    """Order that draws the outside of a crown first, so that it hides what lies further in."""
    h = tree.habit
    middle = h.base + (h.height - h.base) * 0.45
    depth = np.linalg.norm((points - [0, 0, middle]) / [h.radius, h.radius, (h.height - h.base) * 0.5], axis=1)
    return np.argsort(-depth, kind="stable")


def turning(habit, along):
    """How far each card turns to the viewer. Shoots that stand up do so in every tree."""
    return np.where(along[:, 2] > 0.6, 1, habit.turning)


def plane(place, along, turn):
    """The way a card faces: away from the trunk, or upwards for sprays that lie flat. The shader
    works it out in the same way."""
    away = unit(place * [1, 1, 0] + [0, 0, 0.5])
    face = [0, 0, 1.0] * (1 - turn[:, None]) + away * turn[:, None]
    face = unit(face - along * (face * along).sum(-1, keepdims=True))
    return face, np.cross(along, face)


def folded(rng, middle, normal, along, half, exposure, tint, boxes, turn):
    """Cards of leaves, each folded into its middle. The shader opens a card along its twig and
    leans it towards the viewer, so leaves are never seen squashed. `half` is how far a whole
    cell of the sheet reaches across and along, and `boxes` says where on the sheet the picture
    is and which part of its cell it fills. `normal` and `exposure` have a value for each corner.
    How far a card may lean is the length of `along`, from one half for not at all to one."""
    n = len(middle)
    tone = np.stack([np.repeat(tint[:, :1], 4, 1), np.repeat(tint[:, 1:], 4, 1), np.zeros((n, 4)), np.clip(exposure, 0, 1)], -1)
    u0, v0, u1, v1, left, foot, right, tip = boxes.T
    # Half the cards show their picture mirrored.
    flip = rng.uniform(size=n) < 0.5
    u0, u1 = np.where(flip, u1, u0), np.where(flip, u0, u1)
    left, right = np.where(flip, -right, left), np.where(flip, -left, right)

    def round_card(x0, y0, x1, y1):
        return np.stack([np.stack([x0, x1, x1, x0], 1), np.stack([y0, y0, y1, y1], 1)], -1)

    uv = round_card(u0, v0, u1, v1)
    return dict(
        points=np.repeat(middle, 4, 0),
        normal=normal.reshape(-1, 3),
        along=np.repeat(unit(along) * (0.5 + 0.5 * turn[:, None]), 4, 0),
        corner=(round_card(left, foot, right, tip) * half[:, None]).reshape(-1, 2),
        uv=uv.reshape(-1, 2),
        tone=tone.reshape(-1, 4),
    )


def pack(tree, card):
    n = len(card["points"]) // 4
    faces = np.array([[0, 1, 2], [0, 2, 3]])[None] + (np.arange(n) * 4)[:, None, None]
    faces = faces[outermost(tree, card["points"][::4])]
    shell = Shell()
    shell.add(card.pop("points"), faces.reshape(-1, 3), **card)
    return shell


def cards(tree, cells):
    """The near tree's foliage: one card a spray. `cells` says where the pictures of its sprays are."""
    habit = tree.habit
    n = len(tree.place)
    square = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]) * habit.spray / 2
    corners = np.einsum("kij,nj->kni", tree.basis * tree.scale[:, None, None], square) + tree.place[:, None]
    normal = tree.air.outward(corners.reshape(-1, 3))
    exposure = tree.air.exposure(corners.reshape(-1, 3), normal).reshape(n, 4)
    rng = np.random.default_rng(habit.seed + 9)
    half = np.repeat(tree.scale[:, None], 2, 1) * habit.spray / 2
    along = tree.basis[:, :, 1]
    return pack(tree, folded(rng, tree.place, normal, along, half, exposure, tree.tint, np.asarray(cells)[tree.variant], turning(habit, along)))


def gather(tree, count):
    """Group the sprays into the branches a middle-distance tree is drawn with."""
    where = np.concatenate([tree.place, tree.out * tree.habit.spray * 0.55], 1)
    n = len(where)
    count = min(count, n)
    # Farthest-point seeds, then a few rounds of k-means: no random numbers, same clumps.
    seeds = [int(np.argmax(where[:, 2]))]
    gap = np.linalg.norm(where - where[seeds[0]], axis=1)
    for _ in range(count - 1):
        seeds.append(int(np.argmax(gap)))
        gap = np.minimum(gap, np.linalg.norm(where - where[seeds[-1]], axis=1))
    middle = where[seeds].copy()
    for _ in range(8):
        label = np.argmin(((where[:, None] - middle[None]) ** 2).sum(-1), axis=1)
        for k in range(count):
            mine = label == k
            if mine.any():
                middle[k] = where[mine].mean(axis=0)
    return label


def branches(tree, count, cells):
    """The middle tree's foliage: one card a branch, cut to the sprays it stands for."""
    habit = tree.habit
    label = gather(tree, count)
    square = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 0, 0]]) * habit.spray * 0.48
    tips = np.einsum("kij,nj->kni", tree.basis * tree.scale[:, None, None], square) + tree.place[:, None]
    middle, out, along, half, tint = [], [], [], [], []
    for k in np.unique(label):
        mine = np.flatnonzero(label == k)
        o, a = unit(tree.out[mine].mean(axis=0)), unit(tree.basis[mine, :, 1].mean(axis=0))
        c = tree.place[mine].mean(axis=0)
        face, across = plane(c[None], a[None], turning(habit, a[None]))
        spread = (tips[mine] - c).reshape(-1, 3) @ np.stack([across[0], a], 1)
        low, high = np.percentile(spread, 3, axis=0), np.percentile(spread, 97, axis=0)
        size = np.maximum((high - low) / 2, habit.spray * tree.scale[mine].mean() * 0.5)
        # Leaves may not look stretched, and the picture leaves some of its square empty.
        size = np.maximum(size, size.max() * 0.78) * 1.17
        middle.append(c + np.stack([across[0], a], 1) @ ((low + high) / 2))
        out.append(o)
        along.append(a)
        half.append(size)
        tint.append(tree.tint[mine].mean(axis=0))
    middle, out, along, half, tint = map(np.array, (middle, out, along, half, tint))
    n = len(middle)
    turn = turning(habit, along)
    face, across = plane(middle, along, turn)
    # The light falls off from the tip of each branch to its foot.
    square = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]) * 0.7
    corners = middle[:, None] + across[:, None] * square[None, :, :1] * half[:, None, :1] + along[:, None] * square[None, :, 1:] * half[:, None, 1:]
    corners = corners + out[:, None] * half.mean(-1)[:, None, None] * 0.25
    normal = tree.air.outward(corners.reshape(-1, 3))
    exposure = tree.air.exposure(corners.reshape(-1, 3), normal).reshape(n, 4)
    rng = np.random.default_rng(habit.seed + 21)
    return pack(tree, folded(rng, middle, normal, along, half, exposure, tint, np.asarray(cells)[rng.integers(0, len(cells), n)], turn))
