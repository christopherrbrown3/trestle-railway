"""Clay for the figures: smooth solids as distance fields, in metres, Y up and +Z ahead.

Every function takes an (n, 3) array of points and returns how far each lies outside the
solid. Blended together they give rounded, continuous anatomy and cloth, which build.py turns
into meshes with the OpenVDB that ships inside Blender.
"""
import numpy as np

F = np.float32


def v(*p):
    return np.array(p, dtype=F)


def smin(a, b, k):
    """Join two solids with a fillet about k wide."""
    h = np.maximum(k-np.abs(a-b), 0)/k
    return np.minimum(a, b)-h*h*k*.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def join(k, *solids):
    out = solids[0]
    for s in solids[1:]:
        out = smin(out, s, k)
    return out


def along(P, a, b):
    """How far along a to b each point is, clamped, and its offset from that place."""
    a, b = v(*a), v(*b)
    ab = b-a
    t = np.clip((P-a)@ab/(ab@ab), 0, 1)
    return t, P-a-t[:, None]*ab


def bone(P, a, b, ra, rb):
    """A limb: a line with a radius that changes along it."""
    t, d = along(P, a, b)
    return np.linalg.norm(d, axis=1)-(ra+(rb-ra)*t)


def ball(P, c, r):
    return np.linalg.norm(P-v(*c), axis=1)-r


def egg(P, c, r):
    """An ellipsoid."""
    q = (P-v(*c))/v(*r)
    k = np.linalg.norm(q, axis=1)
    return k*(k-1)/np.maximum(np.linalg.norm(q/v(*r), axis=1), 1e-5)


def block(P, c, half, r=.01):
    q = np.abs(P-v(*c))-v(*half)+r
    return np.linalg.norm(np.maximum(q, 0), axis=1)+np.minimum(q.max(axis=1), 0)-r


def ring(P, c, normal, radius, r):
    """A torus."""
    n = v(*normal)/np.linalg.norm(normal)
    d = P-v(*c)
    h = d@n
    out = np.linalg.norm(d-h[:, None]*n, axis=1)-radius
    return np.hypot(out, h)-r


def disc(P, a, b, r, round=.004):
    """A cylinder from a to b."""
    a, b = v(*a), v(*b)
    length = np.linalg.norm(b-a)
    n = (b-a)/length
    h = (P-a)@n
    out = np.linalg.norm(P-a-h[:, None]*n, axis=1)-r+round
    cap = np.abs(h-length/2)-length/2+round
    return np.hypot(np.maximum(out, 0), np.maximum(cap, 0))+np.minimum(np.maximum(out, cap), 0)-round


def loft(P, rows, power=2.25, edge=.02):
    """A trunk through level sections of (y, x, z, half width, depth ahead, depth behind)."""
    rows = np.array(sorted(rows), dtype=F)
    y = np.linspace(rows[0, 0], rows[-1, 0], 160)
    soft = np.exp(-np.linspace(-2, 2, 17)**2)
    soft /= soft.sum()
    at = []
    for k in range(1, 6):
        line = np.interp(y, rows[:, 0], rows[:, k])
        ends = np.concatenate((2*line[0]-line[8:0:-1], line, 2*line[-1]-line[-2:-10:-1]))
        at.append(np.interp(P[:, 1], y, np.convolve(ends, soft, "valid")))
    x, z, w, ahead, behind = at
    dz = P[:, 2]-z
    d = np.where(dz > 0, ahead, behind)
    side = (np.abs((P[:, 0]-x)/w)**power+np.abs(dz/d)**power+1e-9)**(1/power)
    out = (side-1)*np.minimum(w, d)
    ends = np.maximum(rows[0, 0]-P[:, 1], P[:, 1]-rows[-1, 0])
    return smax(out, ends, edge)


def lattice(P, seed):
    """Smooth value noise in -1..1, one cell a unit."""
    i = np.floor(P).astype(np.int64)
    f = (P-i).astype(F)
    f = f*f*(3-2*f)

    def corner(dx, dy, dz):
        h = ((i[:, 0]+dx)*374761393+(i[:, 1]+dy)*668265263+(i[:, 2]+dz)*2147483647+seed*974711) & 0xffffffff
        h = ((h ^ (h >> 13))*1274126177) & 0xffffffff
        return ((h ^ (h >> 16)) & 0xffff).astype(F)/32767.5-1
    x, y, z = f.T

    def mix(a, b, t):
        return a+(b-a)*t
    return mix(mix(mix(corner(0, 0, 0), corner(1, 0, 0), x), mix(corner(0, 1, 0), corner(1, 1, 0), x), y),
               mix(mix(corner(0, 0, 1), corner(1, 0, 1), x), mix(corner(0, 1, 1), corner(1, 1, 1), x), y), z)


def noise(P, size, seed=0):
    """Noise with cells of a size, or of a size on each axis."""
    return lattice(P/np.broadcast_to(np.asarray(size, dtype=F), 3), seed)


def drape(P, amount, seed=0, size=(.05, .19, .05)):
    """Long soft folds hanging down cloth."""
    n = noise(P+.02*noise(P, .09, seed+5)[:, None], size, seed)
    return amount*(1-2.4*np.abs(n))


def crumple(P, a, b, c, amount, seed=0, pitch=.045, reach=.13):
    """Folds that gather where a limb a, b, c bends at b, and slacken away from it."""
    b = v(*b)
    way = v(*c)-v(*a)
    way /= np.linalg.norm(way)
    d = P-b
    # They run round the limb, a little aslant, and break up.
    s = d@way+.35*d[:, 0]*np.sign(b[0]+1e-6)+.016*noise(P, .045, seed)
    near = np.exp(-(np.linalg.norm(d, axis=1)/reach)**2)
    return amount*near*(1-2*np.abs(np.sin(np.pi*s/pitch)))


def smooth(x, a, b):
    t = np.clip((x-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


def turn(yaw=0, pitch=0, roll=0):
    """A rotation: roll, then nod, then turn. Rows are the turned axes."""
    cy, sy, cp, sp, cr, sr = (f(a) for a in (yaw, pitch, roll) for f in (np.cos, np.sin))
    ry = np.array(((cy, 0, sy), (0, 1, 0), (-sy, 0, cy)))
    rx = np.array(((1, 0, 0), (0, cp, -sp), (0, sp, cp)))
    rz = np.array(((cr, -sr, 0), (sr, cr, 0), (0, 0, 1)))
    return (ry@rx@rz).astype(F)


class Frame:
    """A turned and scaled place, such as a head on its neck or a hand on its wrist."""
    def __init__(self, at, basis, scale=1):
        self.at, self.basis, self.scale = v(*at), basis, scale

    def local(self, P):
        return (P-self.at)@self.basis/self.scale

    def world(self, p):
        return self.at+self.basis@(v(*p)*self.scale)
