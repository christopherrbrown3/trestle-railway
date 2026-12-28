"""Mesh soup in numpy, and its way into Blender.

Trees are built from tens of thousands of leaves, so their meshes are assembled as arrays and
handed to Blender whole. Everything is in metres with Z up; the glTF exporter turns Y up.

Each vertex carries a texture coordinate, a shading normal and a tone of four values:

    light     leaf or bark brightness, before any species colour
    turn      0 where the leaf keeps the tree's first autumn colour, 1 where it takes the second
    wood      1 on bark, 0 on leaves
    exposure  how much of the sky the point sees through the rest of the crown

Cards of leaves lie folded into their middle. `corner` says how many metres each corner reaches
across and along the card, and `along` which way its twig points; the shader opens them.
"""

import numpy as np


def unit(v, axis=-1):
    v = np.asarray(v, dtype=np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-9)


class Shell:
    """Triangles with per-vertex attributes. `fields` maps a name to an (n, width) array."""

    WIDTHS = {"normal": 3, "uv": 2, "tone": 4, "corner": 2, "along": 3}

    def __init__(self):
        self.points = []
        self.faces = []
        self.fields = {}
        self.count = 0

    def add(self, points, faces, **fields):
        points = np.asarray(points, dtype=np.float64).reshape(-1, 3)
        faces = np.asarray(faces, dtype=np.int64).reshape(-1, 3)
        n = len(points)
        known = set(self.fields) | set(fields)
        for name in known:
            width = self.WIDTHS[name]
            column = self.fields.setdefault(name, [np.zeros((self.count, width))])
            value = fields.get(name)
            if value is None:
                value = np.zeros((n, width))
            value = np.asarray(value, dtype=np.float64)
            if value.ndim == 1:
                value = np.broadcast_to(value, (n, width))
            column.append(value.reshape(n, width))
        self.points.append(points)
        self.faces.append(faces + self.count)
        self.count += n
        return self

    def merge(self, other):
        if other.count:
            self.add(other.xyz, other.tris, **{k: other.field(k) for k in other.fields})
        return self

    @property
    def xyz(self):
        return np.concatenate(self.points) if self.points else np.zeros((0, 3))

    @property
    def tris(self):
        return np.concatenate(self.faces) if self.faces else np.zeros((0, 3), dtype=np.int64)

    def field(self, name):
        return np.concatenate(self.fields[name])

    @property
    def triangles(self):
        return sum(len(f) for f in self.faces)

    def mesh(self, name, material=None, layers=("uv", "corner"), colour="tone", shading=True):
        """A Blender mesh. `shading` makes the normals its custom normals, for export; models
        that only pose for the camera carry them as the `lean` attribute alone."""
        import bpy

        xyz, tris = self.xyz, self.tris
        mesh = bpy.data.meshes.new(name)
        mesh.vertices.add(len(xyz))
        mesh.vertices.foreach_set("co", xyz.astype(np.float32).ravel())
        mesh.loops.add(tris.size)
        mesh.loops.foreach_set("vertex_index", tris.astype(np.int32).ravel())
        mesh.polygons.add(len(tris))
        mesh.polygons.foreach_set("loop_start", np.arange(0, tris.size, 3, dtype=np.int32))
        flat = tris.ravel()
        for layer in layers:
            if layer in self.fields:
                uv = mesh.uv_layers.new(name=layer, do_init=False)
                uv.uv.foreach_set("vector", self.field(layer)[flat].astype(np.float32).ravel())
        if colour in self.fields:
            tone = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
            tone.data.foreach_set("color", self.field(colour).astype(np.float32).ravel())
            mesh.color_attributes.active_color = tone
        mesh.update(calc_edges=True)
        if "normal" in self.fields:
            if shading:
                mesh.polygons.foreach_set("use_smooth", np.ones(len(tris), dtype=bool))
                mesh.normals_split_custom_set_from_vertices(unit(self.field("normal")).tolist())
            lean = mesh.attributes.new("lean", "FLOAT_VECTOR", "POINT")
            lean.data.foreach_set("vector", unit(self.field("normal")).astype(np.float32).ravel())
        if "along" in self.fields:
            # The exporter passes on attributes whose names begin with an underscore, as they are.
            # A folded card has no area, so Blender would lose its normal: that goes the same way,
            # and pack.mjs puts it back in its place.
            for name, value in (("_along", self.field("along")), ("_out", unit(self.field("normal")))):
                x, y, z = value.T
                way = mesh.attributes.new(name, "FLOAT_VECTOR", "POINT")
                way.data.foreach_set("vector", np.stack([x, z, -y], 1).astype(np.float32).ravel())
        if material:
            mesh.materials.append(material)
        return mesh


def frames(path):
    """Unit tangents of a polyline and two side directions that do not twist along it."""
    path = np.asarray(path, dtype=np.float64)
    along = np.gradient(path, axis=0)
    along = unit(along)
    side = np.cross(along[0], [0.0, 0.0, 1.0])
    if np.linalg.norm(side) < 0.2:
        side = np.cross(along[0], [0.0, 1.0, 0.0])
    sides = [unit(side)]
    for i in range(1, len(path)):
        s = sides[-1] - along[i] * np.dot(sides[-1], along[i])
        sides.append(unit(s))
    sides = np.array(sides)
    return along, sides, np.cross(along, sides)


def tube(path, radii, sides, repeat=1.0, girth=None, lobes=None, start=0.0):
    """A closed limb along a polyline.

    `repeat` is the height in metres of one bark tile, one for all rings or one for each, and
    `girth` how many tiles go round. `lobes(ring, angle)` scales the radius, for root flare and
    burls. Returns arrays ready for Shell.add; the seam is duplicated so the bark wraps.
    """
    path = np.asarray(path, dtype=np.float64)
    radii = np.asarray(radii, dtype=np.float64)
    along, right, up = frames(path)
    n, m = len(path), sides
    angle = np.linspace(0, 2 * np.pi, m + 1)
    around = np.cos(angle)[None, :, None] * right[:, None] + np.sin(angle)[None, :, None] * up[:, None]
    r = np.repeat(radii[:, None], m + 1, axis=1)
    if lobes is not None:
        r = r * lobes(np.arange(n)[:, None], angle[None, :])
    points = path[:, None] + around * r[..., None]
    # Lean the normals along the taper so a bough catches light at its shoulder.
    step = np.linalg.norm(np.diff(path, axis=0), axis=1)
    run = np.concatenate([[0], np.cumsum(step)])
    slope = np.gradient(radii, np.maximum(run, 1e-6 * np.arange(n)))
    normal = unit(around - along[:, None] * slope[:, None, None])
    if lobes is not None:
        # Roots and burls turn the light, so take the normal from the surface itself.
        ring = np.arange(m + 1)
        across = points[:, np.where(ring == m, 1, ring + 1)] - points[:, np.where(ring == 0, m - 1, ring - 1)]
        normal = unit(np.cross(across, np.gradient(points, axis=0)))
        normal *= np.where((normal * around).sum(-1, keepdims=True) < 0, -1, 1)
    u = np.linspace(0, girth or max(1, round(2 * np.pi * radii[0] / repeat)), m + 1)
    tile = np.broadcast_to(repeat, n)
    climb = np.concatenate([[0], np.cumsum(2 * step / (tile[1:] + tile[:-1]))])
    uv = np.stack(np.broadcast_arrays(u[None, :], (start + climb)[:, None]), axis=-1)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m), indexing="ij")
    a = (i * (m + 1) + j).ravel()
    b, c, d = a + 1, a + m + 1, a + m + 2
    faces = np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, c], 1)])
    return points.reshape(-1, 3), faces, normal.reshape(-1, 3), uv.reshape(-1, 2)


def turn_about(axis, angle):
    """Rotation matrices about unit axes."""
    axis = unit(np.atleast_2d(axis))
    angle = np.atleast_1d(angle)
    c, s = np.cos(angle), np.sin(angle)
    x, y, z = axis.T
    t = 1 - c
    return np.stack(
        [
            np.stack([t * x * x + c, t * x * y - s * z, t * x * z + s * y], -1),
            np.stack([t * x * y + s * z, t * y * y + c, t * y * z - s * x], -1),
            np.stack([t * x * z - s * y, t * y * z + s * x, t * z * z + c], -1),
        ],
        -2,
    )
