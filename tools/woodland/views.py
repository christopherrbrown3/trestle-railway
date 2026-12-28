"""Sixty-four views of each tree from the upper half of the sky.

The far trees are pictures. Directions are laid out on a square by the octahedral map, so the
shader finds the three nearest views of any camera and blends them. Each view stores the height
of every pixel, which gives the picture back its depth: neighbouring crowns pass through one
another, throw shadows and catch the sun on the right side.
"""

import numpy as np

from shell import unit

GRID = 8


def direction(u, v):
    """The octahedral map of the upper half sphere, u and v from -1 to 1, Y up."""
    x, z = (u + v) / 2, (u - v) / 2
    return unit([x, 1 - abs(x) - abs(z), z])


def axes(d):
    """The picture axes of a view: right and up."""
    right = np.cross([0.0, 1.0, 0.0], d)
    right = np.array([1.0, 0, 0]) if np.linalg.norm(right) < 1e-4 else unit(right)
    return right, np.cross(d, right)


def frames():
    for j in range(GRID):
        for i in range(GRID):
            yield i, j, direction(2 * i / (GRID - 1) - 1, 2 * j / (GRID - 1) - 1)


def bounds(xyz):
    """A tree's picture box: middle height, half width and half height, in metres."""
    wide = np.percentile(np.linalg.norm(xyz[:, :2], axis=1), 99.9) + 0.1
    top = xyz[:, 2].max() + 0.1
    low = -0.25
    return (top + low) / 2, wide, (top - low) / 2


def half_height(d, wide, tall):
    """How tall the box looks from a direction."""
    return tall * np.sqrt(max(0, 1 - d[1] ** 2)) + wide * abs(d[1])


def poses(box, cell, margin):
    """For each view, the matrix that stands the tree in its cell of the sheet."""
    middle, wide, tall = box
    cw, ch = cell
    deep = np.hypot(wide, tall)
    for i, j, d in frames():
        right, up = axes(d)
        # From the engine's Y up to Blender's Z up.
        turn = np.array([[a[0], -a[2], a[1]] for a in (right, up, d)])
        size = np.array([(cw / 2 - margin) / wide, (ch / 2 - margin) / half_height(d, wide, tall), 1 / deep])
        m = np.eye(4)
        m[:3, :3] = turn * size[:, None]
        m[:3, 3] = m[:3, :3] @ [0, 0, -middle]
        m[0, 3] += (i + 0.5) * cw
        m[1, 3] += (j + 0.5) * ch
        yield m


def encode_normal(n):
    """Blender normals to the engine's axes, folded onto a square with up in the middle."""
    n = unit(n)
    x, y, z = n[..., 0], n[..., 2], -n[..., 1]
    s = np.abs(x) + np.abs(y) + np.abs(z)
    p, q = x / s, z / s
    under = y < 0
    a = np.where(under, (1 - np.abs(q)) * np.where(p >= 0, 1, -1), p)
    b = np.where(under, (1 - np.abs(p)) * np.where(q >= 0, 1, -1), q)
    return np.stack([a, b], -1) * 0.5 + 0.5
