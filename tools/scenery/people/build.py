"""Model the townspeople of Laurel Gap in Blender and paint their shared sheet.

    /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \\
      --python-exit-code 1 --python tools/scenery/people/build.py -- [--draft] [--view] [agent ...]
    node tools/scenery/people/pack.mjs

figures.py describes each garment, head and hand as a solid. This turns every one into a mesh
with OpenVDB, reduces it with Blender's decimation, shades it with the solid's own normals,
unwraps all the figures onto one sheet and paints that sheet from the same solids: cloth, faces
and wear, with the shade of every fold and overlap. `--draft` carves coarser, `--view` also
renders the figures in a row. Everything is written under ignored output/scenery/people.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from time import perf_counter

import bpy
import numpy as np
import openvdb

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from clay import F, v
from figures import FIGURES

ARGS = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
DRAFT = "--draft" in ARGS
OUT = HERE.parents[2]/"output/scenery/people"
SIZE = 1024
LEVELS = ("Full", "Mid", "Far")
# Heights a figure in a crowd is cut at, as parts of its own: soles, ankles, knees, waist, chest,
# neck, brow and crown.
CUTS = (0, .07, .30, .58, .77, .865, .93, .985)
# In the largest crowd a layout may hold everybody is three-sided: legs, body and a pointed head.
FEW = (0, .56, .82)
# How deep inside another garment a face lies before it is thrown away.
BURIED = .007
# Of the triangles each piece asks for at Full, what the site's asset budget leaves room for.
SHARE = .78


def evaluate(solid, P):
    return np.concatenate([solid(P[i:i+400_000]) for i in range(0, len(P), 400_000)])


def lattice(low, high, step):
    axes = [np.arange(a, b+step, step, dtype=F) for a, b in zip(low, high, strict=True)]
    P = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)
    return P.reshape(-1, 3), P.shape[:3]


def carve(piece):
    """The surface of one solid as points and quads, wound outward."""
    step = piece.step*(1.7 if DRAFT else 1)
    low = np.array(piece.low, dtype=F)
    P, shape = lattice(low, piece.high, step)
    field = evaluate(piece.solid, P).reshape(shape)
    # Close whatever the box cuts, such as a neck that goes on inside a coat.
    for a in range(3):
        for k in (0, -1):
            wall = field[(slice(None),)*a+(k,)]
            np.maximum(wall, step, out=wall)
    grid = openvdb.FloatGrid(9.)
    grid.copyFromArray(field)
    points, quads = grid.convertToQuads(0.)
    return points.astype(F)*step+low, quads.astype(np.int64)


def normals(solid, P, e=.0012):
    n = np.stack([evaluate(solid, P+e*axis)-evaluate(solid, P-e*axis) for axis in np.eye(3, dtype=F)], axis=1)
    return n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def inside(piece, P):
    """How deep each point lies in a piece, zero or less outside."""
    out = np.full(len(P), -1., dtype=F)
    near = np.all((P > v(*piece.low)) & (P < v(*piece.high)), axis=1)
    if near.any():
        out[near] = -evaluate(piece.solid, P[near])
    return out


def mesh(name, points, faces):
    data = bpy.data.meshes.new(name)
    # Blender's Z is up.
    data.from_pydata(np.stack((points[:, 0], -points[:, 2], points[:, 1]), axis=1).tolist(), [], faces.tolist())
    data.update()
    return data


def linked(data):
    obj = bpy.data.objects.new(data.name, data)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def positions(data):
    p = np.empty(len(data.vertices)*3, dtype=F)
    data.vertices.foreach_get("co", p)
    p = p.reshape(-1, 3)
    return np.stack((p[:, 0], p[:, 2], -p[:, 1]), axis=1)


def reduce(obj, triangles):
    """Collapse to a number of triangles, keeping the unwrapping."""
    tri = obj.modifiers.new("Triangles", "TRIANGULATE")
    tri.min_vertices = 4
    count = sum(len(p.vertices)-2 for p in obj.data.polygons)
    if count > triangles:
        cut = obj.modifiers.new("Reduce", "DECIMATE")
        cut.ratio = triangles/count
        cut.use_collapse_triangulate = True
    done = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    done.name = obj.name
    obj.modifiers.clear()
    return done


def make(figure):
    """Every piece of a figure at full detail, without what its clothes cover."""
    with ThreadPoolExecutor(4) as pool:
        carved = list(pool.map(carve, figure.pieces))
    made = []
    for piece, (points, quads) in zip(figure.pieces, carved, strict=True):
        deep = np.max([inside(other, points) for other in figure.pieces if other is not piece], axis=0)
        # Nothing shows from below through the soles either.
        quads = quads[~(deep[quads] > BURIED).all(axis=1)]
        used, faces = np.unique(quads, return_inverse=True)
        obj = linked(mesh(f"{figure.name}.{piece.name}", points[used], faces.reshape(quads.shape)))
        obj.data = reduce(obj, round(piece.triangles*(1 if piece.frame else SHARE)))
        made.append((piece, obj))
    return made


def charts(data):
    """Seams that part a garment as a tailor would: front, back, sides, top and underside."""
    n = np.empty(len(data.polygons)*3, dtype=F)
    data.polygons.foreach_get("normal", n)
    n = n.reshape(-1, 3)
    areas = np.empty(len(data.polygons), dtype=F)
    data.polygons.foreach_get("area", areas)
    sides = {}
    for face in data.polygons:
        for key in face.edge_keys:
            sides.setdefault(key, []).append(face.index)
    pairs = np.array([f for f in sides.values() if len(f) == 2])
    a, b = np.concatenate((pairs, pairs[:, ::-1])).T
    soft = n*areas[:, None]
    for _ in range(6):
        total = soft.copy()
        np.add.at(total, a, soft[b])
        soft = total/3
    soft /= np.maximum(np.linalg.norm(soft, axis=1, keepdims=True), 1e-9)
    chart = np.where(soft[:, 2] > .80, 2, np.where(soft[:, 2] < -.80, 3, np.where(soft[:, 1] < 0, 0, 1)))
    chart = np.where(np.abs(soft[:, 0]) > .80, np.where(soft[:, 0] > 0, 4, 5), chart)
    halves = np.where(n[:, 1] < 0, 0, 1)
    # Slivers join whichever neighbour holds most of their edge.
    while True:
        group = np.arange(len(n))
        while True:
            same = chart[a] == chart[b]
            low = group.copy()
            np.minimum.at(low, a[same], group[b[same]])
            if (low == group).all():
                break
            group = low
        size = np.bincount(group, minlength=len(n))
        least = max(14, len(n)//45)
        small = [g for g in np.flatnonzero((size > 0) & (size < least))]
        moved = False
        for g in sorted(small, key=lambda g: size[g]):
            touching = (group[a] == g) & (group[b] != g)
            if touching.any():
                chart[group == g] = np.bincount(chart[b[touching]]).argmax()
                moved = True
                break
        if not moved:
            break
    # A closed shape left without any seam cannot be laid flat, so it is halved.
    body = np.arange(len(n))
    while True:
        low = body.copy()
        np.minimum.at(low, a, body[b])
        if (low == body).all():
            break
        body = low
    for part in np.unique(body):
        on = body == part
        if len(np.unique(chart[on])) == 1:
            chart[on] = halves[on]
    for edge in data.edges:
        faces = sides.get(edge.key, ())
        edge.use_seam = bool(len(faces) == 2 and chart[faces[0]] != chart[faces[1]])


def wrapped(data, frame, fine):
    """A head rolled out from ear to ear, parted at the back, so its features never stretch."""
    tri, uv = corners(data)
    x, y, z = frame.local(positions(data)).T
    round = np.arctan2(x, z)[tri]
    round -= 2*np.pi*np.round((round-round[:, :1])/(2*np.pi))
    # Most of the back is under hair and headgear. Spend those texels on eyes and lips.
    across = .34*round+1.12*np.clip(round, -.85, .85)
    high = .45*y+.86*np.clip(y, -.078, .048)
    out = np.stack((across*.082, high[tri]), axis=2)*frame.scale*fine**.5
    data.uv_layers["Sheet"].data.foreach_set("uv", out.astype(F).ravel())


def scaled(data, before, fine):
    """Every island in metres, times the room its piece gets on the sheet."""
    P = positions(data)
    tri, uv = corners(data)
    before, uv = before.reshape(-1, 3, 2), uv.reshape(-1, 3, 2).copy()
    group = np.arange(len(tri))
    sides = {}
    for face in data.polygons:
        for key in face.edge_keys:
            sides.setdefault(key, []).append(face.index)
    seams = {e.key for e in data.edges if e.use_seam}
    pairs = np.array([f for key, f in sides.items() if len(f) == 2 and key not in seams]).reshape(-1, 2)
    while True:
        low = group.copy()
        np.minimum.at(low, pairs[:, 0], group[pairs[:, 1]])
        np.minimum.at(low, pairs[:, 1], group[pairs[:, 0]])
        if (low == group).all():
            break
        group = low
    corner = P[tri]
    way = np.cross(corner[:, 1]-corner[:, 0], corner[:, 2]-corner[:, 0])
    area = np.linalg.norm(way, axis=1)
    e, f = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]
    flat = np.abs(e[:, 0]*f[:, 1]-e[:, 1]*f[:, 0])
    failed = np.abs(uv-before).max(axis=(1, 2)) < 1e-6
    for g in np.unique(group):
        on = group == g
        spot = corner[on].reshape(-1, 3)
        reach = np.linalg.norm(np.ptp(spot, axis=0))
        scale = np.sqrt(area[on].sum()/max(flat[on].sum(), 1e-12))
        # Where the sheet would be spread too thin for what is painted there.
        thin = area[on][np.sqrt(flat[on]/np.maximum(area[on], 1e-12))*scale < .62].sum() > .08*area[on].sum()
        if thin and on.sum() > 150 or failed[on].any() or np.ptp(uv[on].reshape(-1, 2), axis=0).max()*scale > 1.8*reach:
            # What will not lie flat is seen from its own front instead.
            n = way[on].sum(axis=0)
            n = n/np.linalg.norm(n) if np.linalg.norm(n) > 1e-12 else v(0, 0, 1)
            x = np.cross(n, v(0, 1, 0) if abs(n[1]) < .9 else v(1, 0, 0))
            x /= np.linalg.norm(x)
            uv[on] = np.stack((spot@x, spot@np.cross(n, x)), axis=1).reshape(-1, 3, 2)
            scale = 1
        uv[on] *= scale*fine**.5
    data.uv_layers["Sheet"].data.foreach_set("uv", uv.astype(F).ravel())


def unwrap(objects):
    """One atlas for everybody, with more room for faces."""
    for obj in bpy.context.scene.objects:
        obj.select_set(False)
    before = []
    for piece, obj in objects:
        charts(obj.data)
        obj.data.uv_layers.new(name="Sheet")
        before.append(corners(obj.data)[1].copy())
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0][1]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", fill_holes=True, margin=0)
    bpy.ops.object.mode_set(mode="OBJECT")
    for (piece, obj), old in zip(objects, before, strict=True):
        if piece.frame:
            wrapped(obj.data, piece.frame, piece.fine)
        else:
            scaled(obj.data, old, piece.fine)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=.002, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")


def corners(data):
    """Triangles as vertex indices, with the sheet place of each corner."""
    index = np.empty(len(data.loops), dtype=np.int64)
    data.loops.foreach_get("vertex_index", index)
    uv = np.empty(len(data.loops)*2, dtype=F)
    data.uv_layers["Sheet"].data.foreach_get("uv", uv)
    return index.reshape(-1, 3), uv.reshape(-1, 3, 2)


def spread(triangles, uv, P, N):
    """Every texel a set of triangles covers: where it is on the figure and how it faces."""
    size = SIZE
    texels, places, ways = [], [], []
    # Where a nose or a strap folds over itself on the sheet, what faces the sheet squarely wins.
    e, f = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]
    corner = P[triangles]
    real = np.linalg.norm(np.cross(corner[:, 1]-corner[:, 0], corner[:, 2]-corner[:, 0]), axis=1)
    order = np.argsort(np.abs(e[:, 0]*f[:, 1]-e[:, 1]*f[:, 0])/np.maximum(real, 1e-12), kind="stable")
    triangles, uv = triangles[order], uv[order]
    at = uv*size-.5
    for (a, b, c), p, n in zip(at, P[triangles], N[triangles], strict=True):
        lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int)-1, 0)
        hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)+1, size-1)
        area = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
        if abs(area) < 1e-9:
            continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0]+1), np.arange(lo[1], hi[1]+1))
        x, y = x.ravel(), y.ravel()
        s = ((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/area
        t = ((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/area
        # Half a texel over the edge, so filtering never meets the gap between islands.
        slack = .8*np.sqrt(((b-a)**2).sum()+((c-a)**2).sum())/abs(area)
        on = (s > -slack) & (t > -slack) & (s+t < 1+slack)
        s, t = np.maximum(s[on], 0)[:, None], np.maximum(t[on], 0)[:, None]
        # Even the padding of a thin triangle samples its cloth, never the next panel.
        total = np.maximum(1, s+t)
        s, t = s/total, t/total
        texels.append(y[on]*size+x[on])
        places.append(p[0]+(p[1]-p[0])*s+(p[2]-p[0])*t)
        ways.append(n[0]+(n[1]-n[0])*s+(n[2]-n[0])*t)
    N = np.concatenate(ways)
    return np.concatenate(texels), np.concatenate(places), N/np.linalg.norm(N, axis=1, keepdims=True)


class Shade:
    """How much sky each place on a figure sees past its own arms, hat and folds."""
    STEP = .0075

    def __init__(self, figure):
        low = np.min([p.low for p in figure.pieces], axis=0)-.05
        high = np.max([p.high for p in figure.pieces], axis=0)+.05
        P, shape = lattice(low, high, self.STEP)
        field = np.full(len(P), .3, dtype=F)
        for piece in figure.pieces:
            near = np.all((P > v(*piece.low)-.04) & (P < v(*piece.high)+.04), axis=1)
            field[near] = np.minimum(field[near], evaluate(piece.solid, P[near]))
        self.low, self.field, self.shape = low.astype(F), field.reshape(shape), np.array(shape)

    def distance(self, P):
        q = np.clip((P-self.low)/self.STEP, 0, self.shape-1.001)
        i = q.astype(int)
        f = (q-i).astype(F)
        out = 0
        for c in np.ndindex(2, 2, 2):
            w = np.prod(np.where(c, f, 1-f), axis=1)
            out = out+w*self.field[tuple((i+c).T)]
        return np.minimum(out, P[:, 1])

    def __call__(self, P, N):
        side = np.cross(N, v(.31, .22, .93))
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
        other = np.cross(N, side)
        dark = 0
        for way, share in ((N, .32), *((N*.6+.8*(side*c+other*s), .17) for c, s in ((1, 0), (-1, 0), (0, 1), (0, -1)))):
            for h, weight in ((.012, .22), (.030, .26), (.075, .28), (.16, .24)):
                dark = dark+share*weight*np.clip(1-self.distance(P+way*h)/(h*np.maximum((way*N).sum(axis=1), .3)), 0, 1.2)
        # Undersides see the ground, which is darker than the sky.
        return np.clip(1-1.12*dark, .10, 1)**1.15*(.90+.12*N[:, 1])


def paint(figures):
    sheet = np.zeros((SIZE*SIZE, 3), dtype=np.float32)
    filled = np.zeros(SIZE*SIZE, dtype=bool)

    def color(job):
        figure, made = job
        shade, out = Shade(figure), []
        for piece, P, (tri, uv) in made:
            at, p, n = spread(tri, uv, P, normals(piece.solid, P))
            p, n = p.astype(F), n.astype(F)
            # A nose is too small to darken a face as deeply as an arm darkens a coat.
            sky = shade(p, n)
            sky = np.maximum(sky, .30+.55*sky) if piece.frame else sky
            out.append((at, piece.paint(p, n)*sky[:, None]))
        return out
    # Blender's data is read here, on its own thread.
    jobs = [(figure, [(piece, positions(obj.data), corners(obj.data)) for piece, obj in made]) for figure, made in figures]
    with ThreadPoolExecutor(3) as pool:
        for done in pool.map(color, jobs):
            for at, tint in done:
                sheet[at] = tint
                filled[at] = True
    sheet, filled = sheet.reshape(SIZE, SIZE, 3), filled.reshape(SIZE, SIZE)
    print(f"{filled.mean():.0%} of the sheet is painted")
    # Carry each edge into the gap around it for the small mip levels.
    for _ in range(12):
        total, count = np.zeros_like(sheet), np.zeros((SIZE, SIZE, 1), dtype=np.float32)
        for a, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(filled, s, axis=a)[:, :, None]
            total += np.roll(sheet, s, axis=a)*near
            count += near
        grow = ~filled & (count[:, :, 0] > 0)
        sheet[grow] = (total/np.maximum(count, 1))[grow]
        filled |= grow
    sheet[~filled] = sheet[filled].mean(axis=0)
    c = np.clip(sheet, 0, 1)
    rgba = np.ones((SIZE, SIZE, 4), dtype=np.float32)
    rgba[:, :, :3] = np.where(c < .0031308, c*12.92, 1.055*c**(1/2.4)-.055)
    image = bpy.data.images.new("People", SIZE, SIZE, alpha=False)
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(OUT/"people.png")
    image.file_format = "PNG"
    image.save()
    return image


def finish(image):
    m = bpy.data.materials.new("People")
    m.use_backface_culling = True
    tree = m.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = .82
    bsdf.inputs["Metallic"].default_value = 0
    texture = tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    tree.links.new(texture.outputs[0], bsdf.inputs["Base Color"])
    return m


def joined(name, parts, material):
    """One mesh of many pieces, each shaded by the normals of its own solid."""
    points, faces, uvs, ways, first = [], [], [], [], 0
    for piece, data in parts:
        P = positions(data)
        tri, uv = corners(data)
        # Collapsing thin parts can lay two faces on the same corners. One is enough.
        _, once = np.unique(np.sort(tri, axis=1), axis=0, return_index=True)
        once = once[np.diff(np.sort(tri[once], axis=1), axis=1).all(axis=1)]
        tri, uv = tri[np.sort(once)], uv[np.sort(once)]
        points.append(P)
        ways.append(normals(piece.solid, P))
        faces.append(tri+first)
        uvs.append(uv.reshape(-1, 2))
        first += len(P)
    data = mesh(name, np.concatenate(points), np.concatenate(faces))
    data.uv_layers.new(name="Sheet").data.foreach_set("uv", np.concatenate(uvs).ravel())
    n = np.concatenate(ways)
    data.shade_smooth()
    data.normals_split_custom_set_from_vertices(np.stack((n[:, 0], -n[:, 2], n[:, 1]), axis=1).tolist())
    data.materials.append(material)
    return linked(data)


def simplest(figure, full, material):
    """Two last levels: a figure cut across at a few heights and joined up by flat faces."""
    step = .02
    low = np.min([p.low for p in figure.pieces], axis=0)-2*step
    high = np.max([p.high for p in figure.pieces], axis=0)+2*step
    P, shape = lattice(low, high, step)
    solid = np.zeros(len(P), dtype=bool)
    for piece in figure.pieces:
        near = np.flatnonzero(np.all((P > v(*piece.low)) & (P < v(*piece.high)), axis=1))
        solid[near] |= evaluate(piece.solid, P[near]) < 0
    P, solid = P.reshape(*shape, 3), solid.reshape(shape)
    ys = P[0, :, 0, 1]
    # A feather or a raised hand is not the top of the head.
    top = ys[(solid.sum(axis=(0, 2))*step**2 > .008) & (ys > 0)].max()

    def ring(share, corners):
        on = solid & (np.abs(P[..., 1]-share*top) < 1.6*step)
        x, z = P[on][:, 0], P[on][:, 2]
        # Most of what is there, so thin things in a hand do not swell it.
        (cx, dx), (cz, dz) = ((q.mean(), 1.75*q.std()) for q in (x, z))
        y = share*top if share else 0
        return [(cx+a*dx, y, cz+b*dz) for a, b in corners]
    rings = [ring(share, ((-1, 1), (1, 1), (1, -1), (-1, -1))) for share in CUTS]
    faces = []
    for i in range(len(rings)-1):
        for k in range(4):
            a, b = i*4+k, i*4+(k+1) % 4
            faces += [(a, b, b+4), (a, b+4, a+4)]
    last = 4*(len(rings)-1)
    faces += [(last, last+1, last+2), (last, last+2, last+3)]
    crowd = colored(f"{figure.name}_Crowd", np.array(rings, dtype=F).reshape(-1, 3), faces, full, material)
    points = [p for share in FEW for p in ring(share, ((-1, 1), (1, 1), (0, -1)))]
    faces = [(i+k, i+(k+1) % 3, i+(k+1) % 3+3) for i in (0, 3) for k in range(3)]
    faces += [(i+k, i+(k+1) % 3+3, i+k+3) for i in (0, 3) for k in range(3)]
    faces += [(6+k, 6+(k+1) % 3, 9) for k in range(3)]
    x, _, z = np.mean(points[6:], axis=0)
    dot = colored(f"{figure.name}_Dot", np.array([*points, (x, top, z)], dtype=F), faces, full, material)
    return crowd, dot


def colored(name, points, faces, full, material):
    """A plain shape whose every face takes the one colour of what it covers."""
    data = mesh(name, points, np.array(faces))
    layer = data.uv_layers.new(name="Sheet").data
    source = full.data.uv_layers["Sheet"].data
    for face in data.polygons:
        _, at, _, index = full.closest_point_on_mesh(face.center)
        under = full.data.polygons[index]
        corner = np.array([full.data.vertices[i].co for i in under.vertices])
        share = np.linalg.lstsq(np.vstack((corner.T, np.ones(3))), np.append(np.array(at), 1), rcond=None)[0]
        spot = np.clip(share, 0, 1)@np.array([source[i].uv for i in under.loop_indices])/max(np.clip(share, 0, 1).sum(), 1e-6)
        for i in face.loop_indices:
            layer[i].uv = spot
    data.shade_smooth()
    data.materials.append(material)
    return linked(data)


def view(objects):
    """A look at the figures in a row, before any of it goes into the game."""
    scene = bpy.context.scene
    for i, obj in enumerate(objects):
        obj.location.x = (i-(len(objects)-1)/2)*.95
    ground = linked(mesh("Ground", np.array(((-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)), dtype=F), np.array(((3, 2, 1, 0),))))
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 3.2, .03, (.95, .1, .75)
    sun.data.color = (1, .86, .68)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    for obj in (sun, camera):
        scene.collection.objects.link(obj)
    scene.camera = camera
    world = scene.world = bpy.data.worlds.new("Sky")
    world.node_tree.nodes["Background"].inputs[0].default_value = (.55, .66, .82, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .8
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "AgX"
    n = len(objects)
    shots = [("front", (0, -8, 1.25), 0, n*.95+.3, 2000), ("back", (0, 8, 1.25), np.pi, n*.95+.3, 2000)]
    for i in range(n):
        x = objects[i].location.x
        top = max(c[2] for c in objects[i].bound_box)
        shots.append((f"face-{objects[i].name.split('_')[0].lower()}", (x+.25, -2, top-.10), .125, .62, 700))
    camera.data.type = "ORTHO"
    for name, at, yaw, width, pixels in shots:
        camera.location, camera.rotation_euler = at, (np.pi/2-.03, 0, yaw)
        camera.data.ortho_scale = width
        scene.render.resolution_x = pixels
        scene.render.resolution_y = int(pixels*2.15/width) if pixels == 2000 else pixels
        scene.render.filepath = str(OUT/f"view-{name}.png")
        bpy.ops.render.render(write_still=True)
    for obj in (ground, sun, camera):
        bpy.data.objects.remove(obj)
    for obj in objects:
        obj.location.x = 0


def run():
    started = perf_counter()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUT.mkdir(parents=True, exist_ok=True)
    names = {a for a in ARGS if not a.startswith("--")}
    figures = [f() for f in FIGURES if not names or f.__name__ in names]
    figures = [(figure, make(figure)) for figure in figures]
    print(f"carved in {perf_counter()-started:.0f} s")
    pieces = [part for _, made in figures for part in made]
    unwrap(pieces)
    material = finish(paint(figures))
    print(f"painted at {perf_counter()-started:.0f} s")
    levels = {level: [] for level in LEVELS}
    for figure, made in figures:
        for level in LEVELS:
            parts = []
            for piece, obj in made:
                limit = {"Full": piece.triangles, "Mid": piece.middle, "Far": piece.far}[level]
                if limit:
                    parts.append((piece, obj.data if level == "Full" else reduce(obj, limit)))
            obj = joined(f"{figure.name}_{level}", parts, material)
            levels[level].append(obj)
            print(f"{obj.name:16} {len(obj.data.polygons):6} triangles")
            if level == "Far":
                for name, least in zip(("Crowd", "Dot"), simplest(figure, levels["Full"][-1], material), strict=True):
                    levels.setdefault(name, []).append(least)
                    print(f"{least.name:16} {len(least.data.polygons):6} triangles")
    for _, obj in pieces:
        bpy.data.objects.remove(obj)
    bpy.ops.export_scene.gltf(filepath=str(OUT/"people.glb"), export_format="GLB", export_yup=True,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_extras=False, export_vertex_color="NONE")
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"people.blend"))
    if "--view" in ARGS:
        for level in ("Mid", "Far", "Crowd", "Dot"):
            for obj in levels[level]:
                obj.hide_render = True
        view(levels["Full"])
    print(f"done in {perf_counter()-started:.0f} s")


run()
