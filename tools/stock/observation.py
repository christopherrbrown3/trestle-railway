"""Laurel Gap, the train's round-ended lounge."""
from math import cos, pi, sin
from daycoach import saloon, vestibule
from geometry import X, Y, Z, BLACK, box, part, place
from herald import badge
from truck import lamps, truck


def build():
    with part("Body"):
        tail = [(-11.05-1.51*cos(i*pi/16),1.51*sin(i*pi/16)) for i in range(1,9)]
        saloon(tail+[(12.5,1.51)],"1590",round_end=True)
        vestibule(1)
        box((-12.53,2.64,0),(0.08,0.99,0.60),BLACK)
        with place((-12.58,1.79,0),Z,Y,-X):
            badge((0,0,0),0.59)
        lamps("Rear",(-12.58,2.98,0),(-12.19,1.97,1.01))
    truck(18.10/2,2.74)
