"""Model the woods of Laurel Gap. Run in a factory-startup Blender background process.

    blender --background --factory-startup --python-exit-code 1 --python tools/woodland/build.py

That makes everything. To work on one part, append -- and what to make again: any of sprays,
boughs, canopy, bark and stone, or a plant whose far views have changed. The other sheets are
kept from the last run. The meshes are always made again.
"""

import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import bpy
import numpy as np
from mathutils import Matrix

import bark
import crown
import foliage
import sheets
import stone
import views
from growth import raise_tree
from shell import Shell, unit
from species import HABITS

OUT = ROOT / "output/woodland"
SPRAY_CELL = 512
BARK_CELL = 512
SPRAYS = [("oak", 3), ("maple", 3), ("poplar", 3), ("hemlock", 3), ("laurel", 2), ("rhododendron", 2)]
VARIANTS = dict(SPRAYS)
SPRAY_ROWS = -(-sum(VARIANTS.values()) // 4)
BOUGH_CELL = 128
BOUGHS = 4
STAGES = ("sprays", "boughs", "canopy", "bark", "stone")
SEED = {"oak": 1100, "maple": 1200, "poplar": 1300, "hemlock": 1400, "laurel": 1500, "rhododendron": 1600}
# Clumps in the middle tree, and the picture size of a far view.
CLUMPS = {"oak": 390, "maple": 290, "poplar": 320, "hemlock": 350, "laurel": 44, "rhododendron": 42, "sapling": 44}
VIEW = {
    "oak": (112, 136),
    "maple": (104, 136),
    "poplar": (96, 176),
    "hemlock": (80, 160),
    "laurel": (64, 56),
    "rhododendron": (64, 56),
    "sapling": (64, 88),
}
VIEWS_WIDE = 4096
CANOPY_CELL = 256
CANOPY_SPAN = 2.2
"""Metres of foliage in the picture that repeats over far crowns. src/view/foliage.ts reads the same."""
REACH = 2.5
"""Metres that a packed corner coordinate can hold either way. src/view/foliage.ts reads the same."""
clock = time.time()


def say(*words):
    print(f"[{time.time() - clock:6.1f}s]", *words, flush=True)


def stand(name, shell, material, matrix=None, scale=1, at=(0, 0, 0)):
    """Put a model in front of the camera."""
    mesh = shell if isinstance(shell, bpy.types.Mesh) else shell.mesh(name, material, shading=False)
    obj = bpy.data.objects.new(name, mesh)
    if matrix is None:
        obj.location = at
        obj.scale = (scale,) * 3
    else:
        # A parent's inverse holds a matrix whole, shear and all.
        root = bpy.data.objects.get("Root")
        if not root:
            root = bpy.data.objects.new("Root", None)
            bpy.context.scene.collection.objects.link(root)
        obj.parent = root
        obj.matrix_parent_inverse = Matrix(matrix.tolist())
    bpy.context.scene.collection.objects.link(obj)
    return obj


def coded(shell):
    """Bring tones and corners between 0 and 1, the range packed attributes can hold. The shader
    turns them back: twice the light, a turn from -1 to 1, and corners within REACH metres."""
    if "tone" in shell.fields:
        light, turn, wood, exposure = shell.field("tone").T
        shell.fields["tone"] = [np.clip(np.stack([light * 0.5, turn * 0.5 + 0.5, wood, exposure], 1), 0, 1)]
    if "corner" in shell.fields:
        corner = shell.field("corner")
        if np.abs(corner).max() > REACH:
            raise ValueError(f"A clump reaches {np.abs(corner).max():.2f} m from its middle")
        shell.fields["corner"] = [corner / (2 * REACH) + 0.5]
    return shell


def boxes(first, count, columns, rows, filled):
    """Where numbered pictures lie on their sheet, counted from the bottom left, and which part of
    its cell each of them fills, from -1 to 1. Cards are cut to that part. The rest would only be
    drawn and thrown away, and at its rim it would show slivers of the next cell."""
    out = []
    for n in range(first, first + count):
        x, y = n % columns, n // columns
        left, foot, right, tip = filled[n]
        out.append(((x + left) / columns, (y + foot) / rows, (x + right) / columns, (y + tip) / rows, *(2 * filled[n] - 1)))
    return out


def spray_cells():
    filled = sheets.filled(OUT / "Sprays.png", 4, SPRAY_ROWS, edge=5)
    cells, n = {}, 0
    for species, count in SPRAYS:
        cells[species] = boxes(n, count, 4, SPRAY_ROWS, filled)
        n += count
    return cells


def bough_cells():
    # Two species share a row.
    across, rows = 2 * BOUGHS, len(SPRAYS) // 2
    filled = sheets.filled(OUT / "Boughs.png", across, rows, edge=3.5)
    return {s: boxes(k * BOUGHS, BOUGHS, across, rows, filled) for k, (s, _) in enumerate(SPRAYS)}


def in_pairs(strips):
    return np.concatenate([np.concatenate(strips[k : k + 2], 1) for k in range(0, len(strips), 2)])


def photograph_sprays():
    sheets.clear()
    material = sheets.study("spray", crease=0.1, deep=0.1, veins=True)
    rows, n = SPRAY_ROWS, 0
    for species, count in SPRAYS:
        for k in range(count):
            wide = foliage.span(species)
            model = foliage.spray(species, SEED[species] + k)
            stand(f"{species}{k}", model, material, scale=1 / wide, at=(n % 4 - 1.5, n // 4 - rows / 2 + foliage.FOOT / wide, 0))
            n += 1
    shot = sheets.shoot(4 * SPRAY_CELL, rows * SPRAY_CELL, 4, samples=24)
    cell = (SPRAY_CELL, SPRAY_CELL)
    gain = sheets.even(shot, cell)
    sheets.save(OUT / "Sprays.png", sheets.tones(shot, cell))
    facing = unit(sheets.bleed(shot["Facing"], shot["Alpha"], cell))
    sheets.save(OUT / "Sprays Relief.png", facing * 0.5 + 0.5)
    say("sprays", "cover", shot["Alpha"].reshape(rows, SPRAY_CELL, 4, SPRAY_CELL).mean((1, 3)).round(2).tolist(), "gain", gain)


def photograph_boughs():
    """The leafy ends of a few limbs of each species, for the trees of the middle distance."""
    pictures, reliefs = [], []
    for species, count in SPRAYS:
        sheets.clear()
        material = sheets.study("bough", crease=0.2, deep=0.08)
        sprays = [foliage.spray(species, SEED[species] + k, plain=True) for k in range(count)]
        for k in range(BOUGHS):
            model = foliage.branch(species, SEED[species] + 50 + k, sprays)
            stand(f"bough{k}", model, material, at=(k - BOUGHS / 2 + 0.5, -0.485, 0))
        shot = sheets.shoot(BOUGHS * BOUGH_CELL, BOUGH_CELL, BOUGHS, samples=48)
        cell = (BOUGH_CELL, BOUGH_CELL)
        sheets.level(shot, cell, (BOUGH_CELL // 12,) * 2)
        gain = sheets.even(shot, cell)
        pictures.append(sheets.tones(shot, cell))
        reliefs.append(unit(sheets.bleed(shot["Facing"], shot["Alpha"], cell)) * 0.5 + 0.5)
        say("boughs", species, "cover", shot["Alpha"].reshape(BOUGH_CELL, BOUGHS, BOUGH_CELL).mean((0, 2)).round(2).tolist(), "gain", gain)
    sheets.save(OUT / "Boughs.png", in_pairs(pictures))
    sheets.save(OUT / "Boughs Relief.png", in_pairs(reliefs))


def photograph_canopy():
    """A closed patch of foliage that meets itself on all four sides. Far crowns wear it when the
    camera comes close enough to miss their leaves. It has no colour: its light is set against
    the mean, which is one half, and alpha says how far each spot stands out."""
    sheets.clear()
    rng = np.random.default_rng(71)
    templates = [(foliage.spray(s, SEED[s] + k, plain=True), foliage.span(s)) for s in ("oak", "maple") for k in range(3)]
    patch = Shell()
    for n in range(170):
        template, wide = templates[n % len(templates)]
        turn, tip = rng.uniform(0, 2 * np.pi), rng.normal(0, 0.45)
        c, s, d, e = np.cos(turn), np.sin(turn), np.cos(tip), np.sin(tip)
        spin = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, d, -e], [0, e, d]])
        points = (template.xyz - [0, wide / 2 - foliage.FOOT, 0]) @ spin.T * rng.uniform(0.8, 1.1) / wide / CANOPY_SPAN
        x, y, z = rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 0.3)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                if max(abs(x + dx), abs(y + dy)) < 0.85:
                    patch.add(points + [x + dx, y + dy, z], template.tris, **{k: template.field(k) for k in template.fields})
    stand("canopy", patch, sheets.study("canopy", crease=0.16, deep=0.1))
    shot = sheets.shoot(CANOPY_CELL, CANOPY_CELL, 1, samples=48)
    light, high = shot["Tone"][..., 0], shot["Depth"][..., 0]
    light = np.clip(light / light.mean() * 0.5, 0, 1)
    high = np.clip((high - high.mean()) / (5 * high.std()) + 0.5, 0, 1)
    sheets.save(OUT / "Views Canopy.png", np.stack([light, light, light, high], -1))
    say("canopy", "cover", shot["Alpha"].mean().round(3), "light spread", light.std().round(3))


def photograph_bark():
    """The bark of each kind of tree, side by side."""
    tones, reliefs = [], []
    for name in bark.ORDER:
        sheets.clear()
        mesh = bark.panel(name)
        mesh.materials.append(sheets.study("bark", crease=0.014, tint=True))
        stand(name, mesh, None)
        shot = sheets.shoot(BARK_CELL, BARK_CELL, 1, samples=24)
        tones.append(np.sqrt(np.clip(shot["Tone"], 0, 1)))
        reliefs.append(unit(shot["Facing"]) * 0.5 + 0.5)
        say("bark", name, shot["Tone"].mean((0, 1)).round(3).tolist())
    sheets.save(OUT / "Bark.png", np.concatenate(tones, 1))
    sheets.save(OUT / "Bark Relief.png", np.concatenate(reliefs, 1))


def photograph_stone():
    """Ledges and coal, sculpted, cut down and baked. Their meshes wait in a file for the export."""
    sheets.clear()
    meshes, colour, relief = stone.quarry(say)
    sheets.save(OUT / "Stone.png", colour)
    sheets.save(OUT / "Stone Relief.png", relief[..., :3])
    np.savez(OUT / "stone.npz", **{f"{name}/{key}": value for name, mesh in meshes.items() for key, value in mesh.items()})


def photograph_views(name, tree):
    """Sixty-four pictures of a tree: its tones, and at half the size its relief."""
    sheets.clear()
    species = tree.habit.species
    cell = view_cell(name)
    sprays = [foliage.spray(species, SEED[species] + k, plain=True) for k in range(VARIANTS[species])]
    model = crown.original(tree, sprays)
    model.merge(crown.limbs(tree, 0.012 * tree.habit.grain, lambda r: 12 if r > 0.2 else 8 if r > 0.1 else 5 if r > 0.05 else 3, 0.4 * tree.habit.grain))
    box = views.bounds(model.xyz)
    # The roots end where the picture does.
    model.points = [np.maximum(p, [-np.inf, -np.inf, box[0] - box[2]]) for p in model.points]
    margin = 1.5
    material = sheets.study("tree", crease=0.3 * (cell[0] / 2 - margin) / box[1], deep=0.12)
    mesh = model.mesh(name, material, shading=False)
    for k, matrix in enumerate(views.poses(box, cell, margin)):
        stand(f"view{k}", mesh, None, matrix=matrix)
    width, height = views.GRID * cell[0], views.GRID * cell[1]
    shot = sheets.shoot(width, height, width, samples=16, center=(width / 2, height / 2))
    # Half the size is plenty for the shape of a crown. Alpha holds the depth, because block
    # compression codes it apart from the other three.
    alpha = shot["Alpha"]
    depth = sheets.bleed(shot["Depth"], alpha, cell)
    reach = 0.75 * min(1, tree.habit.grain * 1.4) * (np.array(cell) / 2 - margin) / box[1:]
    sheets.deepen(shot, depth[..., 1], cell, np.maximum(1, np.round(reach)).astype(int))
    gain = sheets.even(shot, (width, height))
    normal = views.encode_normal(sheets.bleed(shot["Lean"], alpha, cell))
    relief = np.concatenate([normal, depth[..., 1:2], depth[..., :1] * 0.5 + 0.5], -1)
    relief = relief.reshape(height // 2, 2, width // 2, 2, 4).mean((1, 3))
    say("views", name, "triangles", model.triangles, "box", np.round(box, 2).tolist(), "gain", gain)
    np.savez(OUT / f"{name}.npz", tones=sheets.tones(shot, cell), relief=relief, box=box, inset=[margin / cell[0], margin / cell[1]])


def view_cell(name):
    return VIEW[name.rstrip("0123456789")]


def hang(names):
    """Where each tree's views hang on the shared sheet: rows of falling height, the widest first,
    in pixels from the top left."""
    spots, x, y, row = {}, 0, 0, 0
    for name in sorted(names, key=lambda n: (-view_cell(n)[1], -view_cell(n)[0], n)):
        w, h = (views.GRID * side for side in view_cell(name))
        if x + w > VIEWS_WIDE:
            x, y, row = 0, y + row, 0
        spots[name] = (x, y, w, h)
        x, row = x + w, max(row, h)
    return spots, y + row


def hang_views(names):
    """Bring the pictures of all trees together on one sheet."""
    spots, tall = hang(names)
    wide = max(x + w for x, _, w, _ in spots.values())
    colour, relief = np.zeros((tall, wide, 4)), np.full((tall // 2, wide // 2, 4), 0.5)
    facts = {}
    for name in names:
        x, y, w, h = spots[name]
        with np.load(OUT / f"{name}.npz") as shot:
            # Rows run upwards in these arrays.
            colour[tall - y - h : tall - y, x : x + w] = shot["tones"]
            relief[(tall - y - h) // 2 : (tall - y) // 2, x // 2 : (x + w) // 2] = shot["relief"]
            middle, half, high = shot["box"].tolist()
            facts[name] = dict(middle=middle, wide=half, tall=high, inset=shot["inset"].tolist())
        facts[name]["frame"] = [x / wide, y / tall, w / wide, h / tall]
    sheets.save(OUT / "Views.png", colour)
    sheets.save(OUT / "Views Relief.png", relief)
    return facts


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    trees = {}
    for species, forms in HABITS.items():
        for k, habit in enumerate(forms, 1):
            trees[f"{species}{k}"] = raise_tree(habit, VARIANTS[habit.species])
    say("grown", ", ".join(f"{n} {len(t.place)} sprays" for n, t in trees.items()))
    if unknown := set(wanted) - {*STAGES, *trees, "meshes"}:
        raise SystemExit(f"Nothing here is called {', '.join(sorted(unknown))}")
    photograph = dict(sprays=photograph_sprays, boughs=photograph_boughs, canopy=photograph_canopy, bark=photograph_bark, stone=photograph_stone)
    for stage in STAGES:
        if not wanted or stage in wanted:
            photograph[stage]()
    for name, tree in trees.items():
        if not wanted or name in wanted:
            photograph_views(name, tree)
    facts = hang_views(trees)
    near_cells, middle_cells = spray_cells(), bough_cells()

    sheets.clear()
    plain = {}

    def finish(name):
        if name not in plain:
            plain[name] = bpy.data.materials.new(name)
        return plain[name]

    for name, tree in trees.items():
        habit = tree.habit
        g = habit.grain
        middle = crown.branches(tree, CLUMPS[name.rstrip("0123456789")], middle_cells[habit.species])
        # The limbs of the middle tree share its material: the shader knows them by their tone.
        wood = crown.limbs(tree, 0.075 * g, lambda r: 7 if r > 0.2 else 4 if r > 0.12 else 3, 1.1 * g)
        wood.fields["uv"] = [np.full((wood.count, 2), 0.5)]
        middle.merge(wood)
        parts = {
            f"{name}_leaves_near": (crown.cards(tree, near_cells[habit.species]), "Sprays"),
            f"{name}_wood_near": (crown.limbs(tree, habit.finest * g, crown.facets, 0.5 * g), "Bark"),
            f"{name}_tree_middle": (middle, "Boughs"),
        }
        for label, (shell, material) in parts.items():
            obj = bpy.data.objects.new(label, coded(shell).mesh(label, finish(material)))
            bpy.context.scene.collection.objects.link(obj)
        far = bpy.data.objects.new(f"{name}_far", None)
        for key, value in facts[name].items():
            far[key] = value
        bpy.context.scene.collection.objects.link(far)
        say(name, {k.split("_", 1)[1]: v[0].triangles for k, v in parts.items()})
    with np.load(OUT / "stone.npz") as quarried:
        for name in sorted({key.split("/")[0] for key in quarried}):
            kept = Shell()
            points, faces, normal, uv = (quarried[f"{name}/{key}"] for key in ("points", "faces", "normal", "uv"))
            kept.add(points, faces, normal=normal, uv=uv)
            what, level = name.rsplit("_", 1)
            label = f"{what}_stone_{level}"
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(label, kept.mesh(label, finish("Stone"))))
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / "woodland.glb"),
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_attributes=True,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
    )
    say("exported")


if __name__ == "__main__":
    main()
