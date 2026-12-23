"""Photograph models onto sheets.

Leaf sprays, boughs and whole trees are photographed by Cycles from an orthographic camera
above the XY plane. No lamp is lit: each surface reports its own tone, shading normal and
height, so WebGL can light the picture for any hour. Cycles runs on the CPU with a fixed seed,
a fixed sample count and no denoiser, so a second build gives the same bytes.
"""

from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
import OpenImageIO as oiio

SEED = 1941
PEAK = 1.44
"""The brightest tone a colour sheet can hold. src/view/foliage.ts reads the same."""


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def node(tree, kind, **values):
    n = tree.nodes.new(kind)
    for key, value in values.items():
        setattr(n, key, value)
    return n


def study(name="study", crease=0.0, deep=0.25, veins=False, tint=False):
    """The material models wear while they are photographed.

    `crease` darkens a surface where its neighbours close round it, over that distance, down to
    `deep` of its light. `veins`
    draws a midrib and side veins from the leaf's own texture coordinates. `tint` is for models
    whose tone is a colour, all of which the creases darken.
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    link = t.links.new
    tone = node(t, "ShaderNodeAttribute", attribute_name="tone")
    parts = node(t, "ShaderNodeSeparateColor")
    link(tone.outputs["Color"], parts.inputs[0])
    light, turn, wood = parts.outputs[:3]

    def maths(op, a, b, clamp=False):
        n = node(t, "ShaderNodeMath", operation=op, use_clamp=clamp)
        for socket, value in zip(n.inputs, (a, b)):
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                link(value, socket)
        return n.outputs[0]

    if veins:
        # u runs across the leaf from its midrib, v along it.
        uv = node(t, "ShaderNodeUVMap", uv_map="uv")
        xyz = node(t, "ShaderNodeSeparateXYZ")
        link(uv.outputs[0], xyz.inputs[0])
        across = maths("ABSOLUTE", xyz.outputs[0], 0)
        rib = maths("SMOOTH_MIN", maths("MULTIPLY", across, 26), 1)
        rib.node.inputs[2].default_value = 0.1
        # Side veins leave the midrib at forty-five degrees.
        slant = maths("SUBTRACT", xyz.outputs[1], maths("MULTIPLY", across, 0.9))
        wave = maths("ABSOLUTE", maths("SUBTRACT", maths("FRACT", maths("MULTIPLY", slant, 7), 0), 0.5), 0)
        side = maths("MULTIPLY", wave, 9)
        side = maths("MINIMUM", side, 1)
        vein = maths("MULTIPLY", maths("ADD", maths("MULTIPLY", rib, 0.6), 0.4), maths("ADD", maths("MULTIPLY", side, 0.13), 0.87))
        edge = maths("SUBTRACT", 1, maths("MULTIPLY", maths("POWER", across, 2), 0.7))
        leaf = maths("MULTIPLY", vein, edge)
        # Twigs have none.
        leaf = maths("ADD", maths("MULTIPLY", leaf, maths("SUBTRACT", 1, parts.outputs[2])), parts.outputs[2])
        light = maths("MULTIPLY", light, leaf)
    if crease:
        ao = node(t, "ShaderNodeAmbientOcclusion", samples=1)
        ao.inputs["Distance"].default_value = crease
        shade = maths("ADD", maths("MULTIPLY", ao.outputs["AO"], 1 - deep), deep)
        light = maths("MULTIPLY", light, shade)
        if tint:
            turn, wood = maths("MULTIPLY", turn, shade), maths("MULTIPLY", wood, shade)
    sheet = node(t, "ShaderNodeCombineColor")
    for source, socket in zip((light, turn, wood), sheet.inputs):
        link(source, socket)
    out = node(t, "ShaderNodeOutputAOV", aov_name="Tone")
    link(sheet.outputs[0], out.inputs["Color"])

    lean = node(t, "ShaderNodeAttribute", attribute_name="lean")
    out = node(t, "ShaderNodeOutputAOV", aov_name="Lean")
    link(lean.outputs["Vector"], out.inputs["Color"])

    # The true surface normal, turned to face the camera above.
    geometry = node(t, "ShaderNodeNewGeometry")
    xyz = node(t, "ShaderNodeSeparateXYZ")
    link(geometry.outputs["Normal"], xyz.inputs[0])
    out = node(t, "ShaderNodeOutputAOV", aov_name="Facing")
    link(geometry.outputs["Normal"], out.inputs["Color"])

    place = node(t, "ShaderNodeSeparateXYZ")
    link(geometry.outputs["Position"], place.inputs[0])
    depth = node(t, "ShaderNodeCombineXYZ")
    link(place.outputs[2], depth.inputs[0])
    link(tone.outputs["Alpha"], depth.inputs[1])
    out = node(t, "ShaderNodeOutputAOV", aov_name="Depth")
    link(depth.outputs[0], out.inputs["Color"])

    emit = node(t, "ShaderNodeEmission")
    end = node(t, "ShaderNodeOutputMaterial")
    link(emit.outputs[0], end.inputs["Surface"])
    return m


def shoot(width, height, span, samples=32, center=(0.0, 0.0), filter_width=1.0):
    """Photograph the scene. `span` is the width of the picture in metres.

    Returns Tone, Lean, Facing and Depth as (height, width, 3) arrays, row 0 at the bottom, with
    the coverage of each pixel in Alpha. Values are averages over the covered part of a pixel.
    """
    scene = bpy.context.scene
    camera = bpy.data.cameras.new("Sheet")
    camera.type = "ORTHO"
    camera.ortho_scale = span if width >= height else span * height / width
    camera.clip_start, camera.clip_end = 1, 2000
    eye = bpy.data.objects.new("Sheet", camera)
    eye.location = (center[0], center[1], 1000)
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.samples = samples
    cycles.seed = SEED
    cycles.use_adaptive_sampling = False
    cycles.use_denoising = False
    cycles.max_bounces = 0
    cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    cycles.filter_width = filter_width
    render = scene.render
    render.film_transparent = True
    render.resolution_x, render.resolution_y = width, height
    render.resolution_percentage = 100
    render.use_persistent_data = False
    layer = scene.view_layers[0]
    names = ["Tone", "Lean", "Facing", "Depth"]
    for name in names:
        if name not in layer.aovs:
            aov = layer.aovs.add()
            aov.name = name
            aov.type = "COLOR"
    settings = render.image_settings
    if hasattr(settings, "media_type"):
        settings.media_type = "MULTI_LAYER_IMAGE"
    settings.file_format = "OPEN_EXR_MULTILAYER"
    settings.color_depth = "32"
    settings.exr_codec = "NONE"
    with TemporaryDirectory() as folder:
        path = Path(folder) / "sheet.exr"
        render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        source = oiio.ImageInput.open(str(path))
        if not source:
            raise RuntimeError(oiio.geterror())
        passes = {}
        while True:
            spec = source.spec()
            data = source.read_image(oiio.FLOAT)
            for i, channel in enumerate(spec.channelnames):
                passes[channel.split(".", 1)[1] if channel.count(".") > 1 else channel] = data[..., i]
            if not source.seek_subimage(source.current_subimage() + 1, 0):
                break
        source.close()

    def channel(*options):
        for name in options:
            if name in passes:
                return passes[name][::-1].astype(np.float64)
        raise KeyError(f"no {options} in {sorted(passes)}")

    alpha = channel("Combined.A", "A")
    out = {"Alpha": np.clip(alpha, 0, 1)}
    cover = np.maximum(alpha, 1e-6)[..., None]
    for name in names:
        stack = np.stack(
            [channel(f"{name}.R", f"{name}.X"), channel(f"{name}.G", f"{name}.Y"), channel(f"{name}.B", f"{name}.Z")], -1
        )
        out[name] = stack / cover
    bpy.data.objects.remove(eye)
    bpy.data.cameras.remove(camera)
    return out


def bleed(values, alpha, cell=None, solid=0.35):
    """Carry the colours of covered pixels outwards, so mipmaps and filtering never fetch the
    empty background. `cell` keeps each picture of a sheet to itself."""
    h, w, c = values.shape
    if cell:
        cw, ch = cell
        out = np.empty_like(values)
        for y in range(0, h, ch):
            for x in range(0, w, cw):
                out[y : y + ch, x : x + cw] = bleed(values[y : y + ch, x : x + cw], alpha[y : y + ch, x : x + cw], None, solid)
        return out
    weight = np.where(alpha > solid, alpha, 0.0)
    if not weight.any():
        weight = alpha
    if not weight.any():
        return values
    levels = [(values * weight[..., None], weight)]
    while max(levels[-1][1].shape) > 1:
        v, a = levels[-1]
        pad = ((0, v.shape[0] % 2), (0, v.shape[1] % 2))
        v, a = np.pad(v, (*pad, (0, 0))), np.pad(a, pad)
        levels.append(
            (
                v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2],
                a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2],
            )
        )
    v, a = levels[-1]
    fill = v / np.maximum(a, 1e-9)[..., None]
    for v, a in reversed(levels[:-1]):
        fill = np.repeat(np.repeat(fill, 2, 0), 2, 1)
        # Soften the steps; blocks of flat colour would cost the compressor more than they hide.
        soft = np.pad(fill, ((1, 1), (1, 1), (0, 0)), mode="edge")
        fill = (soft[:-2, 1:-1] + soft[2:, 1:-1] + soft[1:-1, :-2] + soft[1:-1, 2:] + 2 * fill) / 6
        fill = fill[: v.shape[0], : v.shape[1]]
        # Where a level has its own pixels they win; elsewhere the coarser fill shows.
        known = np.clip(a / solid, 0, 1)[..., None]
        fill = fill * (1 - known) + v / np.maximum(a, 1e-9)[..., None] * known
    return fill


def around(values, weight, cell, reach):
    """The mean of the pixels round each pixel, `reach` of them to either side across and up, for
    every picture of a sheet by itself."""
    h, w = values.shape
    cw, ch = cell

    def soft(v):
        v = v.reshape(h // ch, ch, w // cw, cw)
        for axis, r in ((1, reach[1]), (3, reach[0])):
            for _ in range(2):
                line = np.moveaxis(v, axis, -1)
                total = np.cumsum(np.pad(line, [(0, 0)] * 3 + [(r + 1, r)]), -1)
                v = np.moveaxis((total[..., 2 * r + 1 :] - total[..., : -2 * r - 1]) / (2 * r + 1), -1, axis)
        return v.reshape(h, w)

    return soft(values * weight) / np.maximum(soft(weight), 1e-3)


def deepen(shot, sky, cell, reach, amount=0.24):
    """Darken the hollows of a crown and lift what stands out of it, by the sky each spot sees
    against the spots round it. The boughs of a near tree shade one another in the sun. A picture
    lies flat to the light, so it has to bring that shade along."""
    tone = shot["Tone"]
    leaf = np.where(tone[..., 2] < 0.5, shot["Alpha"], 0)
    apart = np.where(leaf > 0.5, sky - around(sky, leaf, cell, reach), 0)
    shade = 1 + amount * apart / apart[leaf > 0.5].std()
    tone[..., 0] *= np.clip(shade, 0.5, 1.4)


def level(shot, cell, reach):
    """Take the slow changes of light out of a picture and leave the ones from leaf to leaf. A
    limb is darkest along its middle, and a crown made of the same few limbs would show that as
    a pattern of rosettes."""
    tone = shot["Tone"]
    leaf = np.where(tone[..., 2] < 0.5, shot["Alpha"], 0)
    mean = around(tone[..., 0], leaf, cell, reach)
    tone[..., 0] *= np.where(leaf > 0, np.clip(mean[leaf > 0.5].mean() / np.maximum(mean, 1e-3), 0.6, 1.8), 1)


def even(shot, cell, light=0.72):
    """Bring the leaves of every picture to the same mean light. The shade between leaves makes
    crowded pictures darker, and a tree must not change its tone from one level to the next."""
    tone, alpha = shot["Tone"], shot["Alpha"]
    h, w = alpha.shape
    cw, ch = cell
    gains = []
    for y in range(0, h, ch):
        for x in range(0, w, cw):
            part = tone[y : y + ch, x : x + cw]
            weight = np.where((alpha[y : y + ch, x : x + cw] > 0.5) & (part[..., 2] < 0.5), 1.0, 0.0)
            if not weight.any():
                continue
            gain = light / (part[..., 0] * weight).sum() * weight.sum()
            part[..., 0] = np.where(part[..., 2] < 0.5, part[..., 0] * gain, part[..., 0])
            gains.append(round(float(gain), 2))
    return gains


def tones(shot, cell=None):
    """The colour sheet: light with the hue mask and the bark mask as differences from it, and
    coverage in alpha. Block compression keeps one hue for sixteen pixels and only their light
    apart, and these differences survive that."""
    alpha = shot["Alpha"]
    tone = bleed(shot["Tone"], alpha, cell)
    light = 0.4 + 0.6 * np.sqrt(np.clip(tone[..., 0] / PEAK, 0, 1))
    turn, wood = np.clip(tone[..., 1], 0, 1), np.clip(tone[..., 2], 0, 1)
    return np.stack([light, light - 0.4 * turn, light - 0.4 * wood, alpha], -1)


def filled(path, columns, rows, edge):
    """The part of its cell that each picture of a sheet fills: left, foot, right and tip as shares
    of the cell, counted from the bottom left. It ends `edge` pixels before the next cell."""
    source = oiio.ImageInput.open(str(path))
    if not source:
        raise RuntimeError(oiio.geterror())
    alpha = source.read_image(oiio.FLOAT)[::-1, :, 3]
    source.close()
    high, wide = alpha.shape[0] // rows, alpha.shape[1] // columns
    out = []
    for n in range(rows * columns):
        x, y = n % columns * wide, n // columns * high
        seen = alpha[y : y + high, x : x + wide] > 0.1
        across, up = np.flatnonzero(seen.any(0)), np.flatnonzero(seen.any(1))
        if not len(up):
            out.append(np.array([0, 0, 1, 1], dtype=float))
            continue
        low = np.maximum([across[0] - 1.5, up[0] - 1.5], edge)
        top = np.minimum([across[-1] + 2.5, up[-1] + 2.5], [wide - edge, high - edge])
        out.append(np.concatenate([low / [wide, high], top / [wide, high]]))
    return out


def save(path, pixels):
    """Write 8-bit PNG from values in 0 to 1, row 0 at the bottom."""
    data = np.clip(np.round(pixels[::-1] * 255), 0, 255).astype(np.uint8).copy(order="C")
    h, w, c = data.shape
    spec = oiio.ImageSpec(w, h, c, oiio.UINT8)
    spec.attribute("oiio:ColorSpace", "linear")
    # Without this the writer takes the colours for premultiplied and divides them by alpha.
    spec.attribute("oiio:UnassociatedAlpha", 1)
    out = oiio.ImageOutput.create(str(path))
    if not out or not out.open(str(path), spec) or not out.write_image(data):
        raise RuntimeError(oiio.geterror())
    out.close()
    return path


def image(path, name, data=True):
    picture = bpy.data.images.load(str(path), check_existing=False)
    picture.name = name
    picture.colorspace_settings.name = "Non-Color" if data else "sRGB"
    picture.pack()
    return picture
