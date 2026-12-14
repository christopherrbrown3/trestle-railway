"""Seeded, tileable timber finishes for freight stock. No external textures."""
from math import atan2, tau

import bpy
import numpy as np

SURFACES = {
    "Larch": ("ffffff", 0.72, 0.015, 1),
    "Bark": ("ffffff", 0.91, 0, 1),
    "Heartwood": ("ffffff", 0.79, 0, 1),
}


def texture(name):
    w, h = (256, 256) if name == "Heartwood" else (512, 256)
    rng = np.random.default_rng(241)
    y, x = np.indices((h, w), dtype=np.float32)
    x, y = x/w, y/h

    def noise(nx, ny, u=x, v=y):
        a = rng.standard_normal((ny, nx))
        i, j = np.mod(nx*u, nx), np.mod(ny*v, ny)
        p, q = i.astype(int), j.astype(int)
        du, dv = i-p, j-q
        r, s = (p+1)%nx, (q+1)%ny
        return ((1-dv)*((1-du)*a[q, p]+du*a[q, r])
                + dv*((1-du)*a[s, p]+du*a[s, r]))

    # Domain warping bends the longitudinal fibres around changes in growth.
    warp = y + 0.008*noise(3, 5) + 0.002*noise(8, 12)
    grain = noise(8, 183, x, warp)
    flecks = noise(w, h)
    if name == "Larch":
        # Resin and fibre run across each board, water stains run straight down.
        streaks = np.maximum(0, noise(173, 6)-0.68)
        tears = np.maximum(0, noise(21, 204, x, warp)-1.23)
        value = (0.875 + 0.033*flecks + 0.069*grain + 0.042*noise(13, 16, x, warp)
                 - 0.133*tears - 0.119*streaks - 0.089*noise(11, 4))
    elif name == "Bark":
        warp += 0.009*noise(13, 21)
        ridges = noise(21, 77, x, warp)
        fissures = np.maximum(0, 1-3.5*np.abs(noise(12, 32, x, warp)))
        chips = np.maximum(0, noise(30, 67, x, warp)-0.83)
        value = (0.706 + 0.077*flecks + 0.053*grain + 0.092*ridges
                 - 0.282*fissures + 0.235*chips + 0.132*noise(7, 15))
    else:
        # Uneven growth rings, pale sapwood and saw marks on each sawn end.
        dx, dy = x-0.481, y-0.519
        radius = np.sqrt(dx*dx+dy*dy) + 0.004*noise(6, 5)
        angle = np.arctan2(dy, dx)
        phase = tau*(radius*39 + 0.17*np.sin(4*angle) + 0.64*np.cos(22*radius))
        winter = np.maximum(0, np.cos(phase))**4
        bark = np.clip((radius-0.439)*25, 0, 1)
        value = (0.787 + 0.036*flecks + 0.021*noise(181, 13) + 0.134*bark
                 - 0.224*winter - 0.081*np.sin(17*radius))
    pixels = np.ones((h, w, 4), dtype=np.float32)
    pixels[:, :, :3] -= (1-np.clip(value, 0.06, 1))[:, :, None]*[0.94, 1, 1.046]
    image = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    image.colorspace_settings.name = "sRGB"
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()
    return image


def unwrap(data, name):
    """The connected components of each timber batch are separate logs or boards."""
    layer = data.uv_layers.new(name=name)
    points = [v.co for v in data.vertices]
    parent = list(range(len(points)))

    def root(i):
        while i != parent[i]:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for edge in data.edges:
        a, b = edge.vertices
        parent[root(a)] = root(b)
    components = {}
    for i, p in enumerate(points):
        components.setdefault(root(i), []).append(p)
    bounds = {}
    for i, group in components.items():
        ys, zs = [p.y for p in group], [p.z for p in group]
        bounds[i] = ((min(ys)+max(ys))/2, (min(zs)+max(zs))/2,
                     max(ys)-min(ys), max(zs)-min(zs))
    texels = []
    for face in data.polygons:
        index = root(face.vertices[0])
        cy, cz, w, h = bounds[index]
        coords = [points[i] for i in face.vertices]
        if name == "Larch":
            nx, ny, nz = map(abs, face.normal)
            uv = [((p.y if nx > max(ny, nz) else p.x)/3.97 + index*0.016,
                   (p.y if nz >= max(nx, ny) else p.z)/1.351) for p in coords]
        elif name == "Bark":
            uv = [(p.x/3.742+index*0.026, atan2(p.z-cz, p.y-cy)/tau) for p in coords]
            if max(v for u, v in uv)-min(v for u, v in uv) > 0.5:
                uv = [(u, v+1 if v < 0 else v) for u, v in uv]
        else:
            uv = [(0.5+0.984*(p.y-cy)/w, 0.5+0.984*(p.z-cz)/h) for p in coords]
        for u, v in uv:
            texels.extend((u, v))
    layer.uv.foreach_set("vector", texels)
