"""Brushes for the trackside sheet. Numpy only, seeded, in metres.

A Patch is one rectangle of the sheet with its own real size. It carries colour
(sRGB), relief (metres) and roughness, so a stain, a crack or a bolt changes all
three together. X runs right, Y runs down and gravity follows Y unless a brush
says otherwise.
"""
import numpy as np


def smooth(a, b, t):
    t = np.clip((t-a)/(b-a),0,1)
    return t*t*(3-2*t)


def mix(a, b, t):
    return a+(b-a)*t


def ink(value):
    return np.array([int(value[i:i+2],16)/255 for i in (0,2,4)],dtype=np.float32)


def curve(x, knots, values):
    """A smooth line through evenly spaced knots (Catmull-Rom), so nothing kinks."""
    n = len(values)
    t = np.clip((x-knots[0])/(knots[-1]-knots[0]),0,.999999)*(n-1)
    i = t.astype(int)
    t = t-i
    a,b,c,d = (values[np.clip(i+k,0,n-1)] for k in (-1,0,1,2))
    return (b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))).astype(np.float32)


def blur(field, radius):
    """Three box passes, close to a Gaussian. Edges repeat."""
    r = max(1,int(round(radius)))
    for _ in range(3):
        for axis in (0,1):
            n = field.shape[axis]
            pad = [(0,0),(0,0)]
            pad[axis] = (r+1,r)
            total = np.cumsum(np.pad(field,pad,mode="edge"),axis=axis,dtype=np.float64)
            hi = np.take(total,np.arange(2*r+1,2*r+1+n),axis=axis)
            lo = np.take(total,np.arange(n),axis=axis)
            field = ((hi-lo)/(2*r+1)).astype(np.float32)
    return field


class Patch:
    def __init__(self, rect, size, seed, color="808080", rough=.85):
        self.left,self.top,self.w,self.h = rect
        self.width,self.height = size
        self.rng = np.random.default_rng(seed)
        self.x = ((np.arange(self.w)+.5)*self.width/self.w).astype(np.float32)[None,:]
        self.y = ((np.arange(self.h)+.5)*self.height/self.h).astype(np.float32)[:,None]
        self.shape = (self.h,self.w)
        self.rgb = np.empty((*self.shape,3),dtype=np.float32)
        self.rgb[:] = ink(color)
        self.relief = np.zeros(self.shape,dtype=np.float32)
        self.rough = np.full(self.shape,rough,dtype=np.float32)

    def noise(self, dx, dy, octaves=1, u=None, v=None):
        """Value noise with a cell of dx by dy metres and about unit spread."""
        total = np.zeros(self.shape,dtype=np.float32)
        gain = norm = 1.0
        for _ in range(octaves):
            total += gain*self._cells(dx,dy,u,v)
            norm += gain*gain
            dx,dy,gain = dx/2,dy/2,gain/2
        return total/np.sqrt(max(norm-1,1))*1.35

    def _cells(self, dx, dy, u, v):
        x = (self.x if u is None else u)/dx
        y = (self.y if v is None else v)/dy
        i,j = np.floor(x).astype(np.int32),np.floor(y).astype(np.int32)
        fx,fy = x-i,y-j
        fx,fy = fx*fx*(3-2*fx),fy*fy*(3-2*fy)
        i -= i.min()
        j -= j.min()
        grid = self.rng.standard_normal((j.max()+2,i.max()+2)).astype(np.float32)
        if u is None and v is None:
            i,j = i[0],j[:,0]
            a = grid[j]
            b = grid[j+1]
            low = a[:,i]*(1-fx)+a[:,i+1]*fx
            high = b[:,i]*(1-fx)+b[:,i+1]*fx
        else:
            i,j = np.broadcast_arrays(i,j)
            low = grid[j,i]*(1-fx)+grid[j,i+1]*fx
            high = grid[j+1,i]*(1-fx)+grid[j+1,i+1]*fx
        return low*(1-fy)+high*fy

    def tint(self, color, amount):
        color = ink(color) if isinstance(color,str) else np.asarray(color,dtype=np.float32)
        amount = np.clip(np.broadcast_to(amount,self.shape),0,1)[...,None]
        self.rgb += (color-self.rgb)*amount

    def shade(self, factor):
        self.rgb *= np.broadcast_to(factor,self.shape)[...,None]

    def cavity(self, reach=.008, depth=.004, amount=.6):
        """Dirt settles where the relief sits below its surroundings."""
        around = blur(self.relief,reach*self.w/self.width)
        self.shade(1-amount*np.clip((around-self.relief)/depth,0,1))

    def close(self, share=.16):
        """Fold the start of the strip over its end, so paint runs round a pipe without a seam."""
        n = max(2,int(self.h*share))
        t = smooth(0,1,(np.arange(n)+.5)/n)[:,None]
        for field in (self.rgb,self.relief,self.rough):
            k = t[...,None] if field.ndim==3 else t
            field[-n:] = mix(field[-n:],field[:n][::-1],k)

    def distance(self, a, b):
        """Metres from the segment a-b."""
        (ax,ay),(bx,by) = a,b
        dx,dy = bx-ax,by-ay
        t = np.clip(((self.x-ax)*dx+(self.y-ay)*dy)/max(dx*dx+dy*dy,1e-9),0,1)
        return np.hypot(self.x-ax-t*dx,self.y-ay-t*dy)

    def head(self, x, y, r, rise=.004, color=None):
        """A domed rivet or bolt head with grime around its foot."""
        d = np.hypot(self.x-x,self.y-y)
        near = d<3*r
        self.shade(np.where(near,1-.42*smooth(2.1*r,.9*r,d)*(d>r*.93),1))
        self.relief += np.where(d<r,rise*np.sqrt(np.clip(1-(d/r)**2,0,1)),0)
        if color is not None:
            self.tint(color,smooth(r*1.02,r*.86,d)*.85)

    def runs(self, starts, length, width, sway=.004):
        """Streaks below each (x, y), wandering a little and thinning as they dry."""
        total = np.zeros(self.shape,dtype=np.float32)
        for x,y in starts:
            reach = length*self.rng.uniform(.35,1.3)
            w = width*self.rng.uniform(.5,1.6)
            t = (self.y-y)/reach
            wander = sway*curve(self.y[:,0],np.linspace(0,self.height,9),
                                self.rng.standard_normal(9))[:,None]
            across = np.abs(self.x-x-wander*np.clip(t,0,1))
            body = smooth(w*(1.15-.55*np.clip(t,0,1)),w*.1,across)
            fade = np.clip(1-t,0,1)**1.4*smooth(-.001,.02,t)
            total = np.maximum(total,body*fade)
        return total


def lumber(p, ring=.014, pith=.4, knots=(), checks=5, lean=1.0, depth=.0035):
    """One sawn face, grain along X. Returns tone about zero and a mask of open checks."""
    x,y = p.x,p.y
    n = 24
    along = np.linspace(-.2,p.width+.2,n)
    walk = np.cumsum(p.rng.standard_normal(n))*.012*lean
    wander = curve(x[0],along,walk-np.linspace(walk[0],walk[-1],n)*.6)[None,:]
    dive = np.abs(curve(x[0],along,.020+.055*np.abs(p.rng.standard_normal(n))))[None,:]
    across = y-pith*p.height-wander
    boss = np.zeros(p.shape,dtype=np.float32)
    for kx,ky,kr in knots:
        d = np.hypot((x-kx)/2.1,y-ky)
        side = np.where(y>ky,1.0,-1.0)
        across = across+side*kr*1.5*np.exp(-(d/(2.6*kr))**2)
        boss = np.maximum(boss,smooth(kr*1.25,kr*.8,np.hypot((x-kx)/1.25,y-ky)))
    phase = np.sqrt(across**2+dive**2)/ring
    phase = phase+.34*p.noise(.55,.03)+.10*p.noise(.12,.012)
    f = phase-np.floor(phase)
    late = smooth(.35,.86,f)*(1-smooth(.9,1,f))
    fibre = p.noise(.22,p.height/p.h*1.1)
    fine = p.noise(.05,p.height/p.h)
    tone = -.62*late+.36*fibre+.16*fine+.22*p.noise(.6,.05)
    p.relief += .0005*fibre-.0006*late
    for kx,ky,kr in knots:
        d = np.hypot((x-kx)/1.25,y-ky)
        rings = .5+.5*np.cos(d/kr*11)
        tone = np.where(d<kr*1.2,mix(tone,-1.0-.5*rings,boss),tone)
        p.relief += .0012*boss
    # Seasoning checks follow the grain, open in the middle and close to a hair at both ends.
    crack = np.zeros(p.shape,dtype=np.float32)
    pixel = p.height/p.h
    for _ in range(checks):
        start = p.rng.uniform(-.1,p.width*.92)
        reach = p.rng.uniform(.25,1.5)
        base = p.rng.uniform(.12,.88)*p.height
        t = (x-start)/reach
        line = base+wander-wander.flat[np.argmin(np.abs(x-start-reach/2))]
        line = line+.0022*curve(x[0],along,p.rng.standard_normal(n))[None,:]
        open_ = np.where((t>0)&(t<1),np.sqrt(np.clip(4*t*(1-t),0,1)),0)
        w = pixel*(.45+p.rng.uniform(.2,1.15)*open_)
        crack = np.maximum(crack,open_*smooth(w*1.25,w*.35,np.abs(y-line)))
    p.relief -= depth*crack
    return tone,crack
