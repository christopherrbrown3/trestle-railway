"""Steel deck, headstocks and train brake equipment for the Wintertal line."""
from math import cos, sin, tau

from chassis import coupling
from geometry import (
    X, Y, Z, ALLOY, CREAM, GOLD, NICKEL, PAINT, RUBBER, STEEL,
    box, disk, panel, pipe, place, plate, revolve, rod,
)

ENAMEL = "Enamel"
MANGO = "e99b38"
RUST = "835e44"


def brake_wheel(x, y, z, radius=0.174):
    with place((x, y, z)):
        rod((0, 0, -0.152), (0, 0, 0.027), 0.027, ALLOY)
        revolve((0, 0, 0), [(-0.017, radius * 0.91), (-0.008, radius),
                            (0.008, radius), (0.015, radius * 0.91),
                            (-0.017, radius * 0.91)], MANGO, "Satin", 12, False)
        for i in range(4):
            a = tau * (i + 0.38) / 4
            rod((0, 0, 0), (radius * cos(a), radius * sin(a), 0),
                0.012, MANGO, "Satin", 5, False)
        disk((0, 0, 0.032), 0.029, STEEL, "Alloy", 6)


def vents(x, y, z, width, height, rows, color, finish="Alloy"):
    """Stamped sheet-metal slats stand proud of a recessed dark casing."""
    panel((x, y, z), (width, height), "1a2226", r=0.022, n=1)
    pitch = height / rows
    for i in range(rows):
        h = y + (i + 0.5) * pitch - height / 2
        a, b = x - width / 2 + 0.009, x + width / 2 - 0.009
        plate([(a, h - pitch * 0.301, z + 0.029), (b, h - pitch * 0.301, z + 0.029),
               (b, h + pitch * 0.334, z + 0.004), (a, h + pitch * 0.334, z + 0.004)],
              color, finish)


def information_plate(x, y, z):
    panel((x, y, z), (0.364, 0.194), "2e302c", r=0.012, n=1)
    for j, length in enumerate((0.176, 0.294, 0.234, 0.271)):
        panel((x - 0.144 + length / 2, y - 0.053 + j * 0.037, z + 0.003),
              (length, 0.009), CREAM)


def headstock(half, powered):
    nose = half - 0.493
    coupling(nose, half, powered)
    with place((nose, 0, 0), -Z, Y, X):
        box((0, 1.008, 0.028), (2.564, 0.238, 0.101), "383735", "Alloy", r=0.03, n=1)
        for sign in (-1, 1):
            if powered:
                panel((sign * 0.646, 1.008, 0.081), (1.247, 0.217), "29292a")
                for i in range(4):
                    x = sign * (0.051 + 0.303 * i)
                    points = [(x, 1.116, 0.084), (x + sign * 0.143, 0.9, 0.084),
                              (x + sign * 0.285, 0.9, 0.084), (x + sign * 0.142, 1.116, 0.084)]
                    plate(points if sign > 0 else points[::-1], MANGO)
            else:
                panel((sign * 1.096, 1.021, 0.083), (0.247, 0.103), CREAM)
            for x in (0.303, 1.198):
                disk((sign * x, 1.014, 0.088), 0.023, ALLOY, "Alloy", 6)


def undergear(half, powered=False):
    """half measures from the body origin to the outer face of each buffer."""
    span = 2 * (half - 0.498)
    with place((0, 0, 0), X, -Z, Y):
        box((0, 0, 1.051), (span, 2.541, 0.167), "4d4a43", "Alloy", r=0.081)
    for sign in (-1, 1):
        with place((0, 0, 0), X * sign, Y, Z * sign):
            headstock(half, powered)
            box((0, 0.897, 0.693), (span - 0.155, 0.203, 0.139), STEEL)
            box((0, 0.997, 1.239), (span - 0.087, 0.203, 0.097), "393a36")
            for y in (0.919, 1.099):
                box((0, y, 1.267), (span - 0.082, 0.028, 0.092), "6d5e4e", "Alloy")
            for i in range(12):
                x = (i - 5.5) * (span - 0.391) / 11
                for dx in (-0.06, 0.06):
                    disk((x + dx, 1.015, 1.293), 0.019, "857263", "Alloy", 6)
            pipe([(-1.014, 0.824, 0.906), (-0.858, 0.702, 1.08),
                  (0.869, 0.702, 1.08), (1.026, 0.866, 0.938)], 0.023, RUST)
            if powered:
                box((0, 0.552, 0.488), (2.027, 0.602, 0.957), "3c4140",
                    "Alloy", r=0.092, n=2, bevel=0.018)
                for x in (-0.63, 0.63):
                    box((x, 0.581, 0.947), (0.095, 0.598, 0.071), ALLOY, "Alloy")
                revolve((0.317, 0.568, 0.937), [(0, 0.109), (0.091, 0.091)], STEEL, "Alloy", 8)
                disk((0.317, 0.568, 1.033), 0.06, GOLD, "Alloy", 8)
                information_plate(-0.214, 0.58, 0.977)
            else:
                rod((-0.972, 0.582, 0.597), (0.927, 0.582, 0.597), 0.193, "52524b", n=9)
                for x in (-0.619, 0.628):
                    rod((x, 0.582, 0.597), (x + 0.068, 0.582, 0.597), 0.204, ALLOY, n=9, cap=False)
                for x in (-0.437, 0.437):
                    rod((1.34 if x > 0 else -1.34, 0.895, 1.007),
                        (x, 0.451, 1.007), 0.022, "8a7861")
                rod((-0.451, 0.45, 1.008), (0.451, 0.45, 1.008), 0.025, ALLOY)
                box((0, 0.583, 1.074), (0.527, 0.337, 0.132), STEEL, r=0.031, n=1)
                information_plate(0, 0.574, 1.149)


def wagon_ends(half):
    """A handbrake and luminous train-end markers carried by the wagon frame."""
    for sign, label in ((1, "Front"), (-1, "Rear")):
        with place(((half - 0.476) * sign, 0, 0), -Z * sign, Y, X * sign):
            for side in (-1, 1):
                x = side * 1.132
                box((x, 1.237, 0.038), (0.204, 0.216, 0.128), STEEL, "Alloy", r=0.027, n=1)
                revolve((x, 1.239, 0.101), [(0, 0.079), (0.024, 0.076)], NICKEL, "Alloy", 9)
                disk((x, 1.239, 0.127), 0.061, "9d3028", label + "Lights", 9)
                pipe([(x, 0.933, 0.066), (x, 0.57, 0.143), (x * 0.84, 0.57, 0.143),
                      (x * 0.84, 0.935, 0.062)], 0.023, ALLOY)
            if sign == -1:
                rod((-0.744, 0.976, 0.062), (-0.744, 1.622, 0.062), 0.031, RUBBER)
                brake_wheel(-0.744, 1.509, 0.161)
