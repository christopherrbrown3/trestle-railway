"""Wintertal G 412, a riveted closed van with larch siding and a sliding door."""
from math import hypot
from random import Random

from chassis import bogie
from freight import ENAMEL, MANGO, RUST, information_plate, undergear, vents, wagon_ends
from geometry import (
    X, Y, Z, ALLOY, CREAM, GOLD, NICKEL, PAINT, RUBBER, STEEL,
    box, disk, frame, marker, panel, part, pipe, place, plate, revolve, rod,
)
from lettering import crest, word
from roof import barrel

SIDING = ("ba593d", "b2583c", "c26843", "ad5533", "ba6243", "b25e40")
IRON = "494741"
BOLT = "ac9582"


def boards(random, span, z, door=False):
    bottom = 1.217 if door else 1.141
    pitch = 0.141 if door else 0.153
    for i in range(14):
        y = bottom + (i+0.5)*pitch
        tint = random.choice(SIDING if i > 1 else ("84432f", "a45838", "91472f"))
        box((0, y, z-0.037), (span, pitch-0.006, 0.072), tint, "Larch")
        # The upper board lip picks up light. Scuffs follow the grain.
        panel((0, y+pitch/2-0.009, z+0.001), (span, 0.009), "b16d4b", "Larch")
        for _ in range(int(span)):
            x = random.uniform(-span/2+0.204, span/2-0.204)
            h = y+random.uniform(-0.039, 0.042)
            plate([(x-0.116, h, z+0.006), (x+0.156, h-0.004, z+0.006),
                   (x+0.067, h+0.005, z+0.006)], random.choice(("8b4935", "cc9564")))


def stanchion(x, z):
    box((x, 2.192, z+0.034), (0.116, 2.116, 0.079), IRON, "Alloy")
    box((x, 2.192, z+0.078), (0.048, 2.187, 0.033), "605950", "Alloy")
    for i in range(6):
        for s in (-1, 1):
            disk((x+s*0.04, 1.271+i*0.367, z+0.077), 0.013, BOLT, "Alloy", 6)
    for y in (1.202, 3.202):
        box((x, y, z+0.096), (0.163, 0.137, 0.034), STEEL, "Alloy")
        for dx in (-0.051, 0.051):
            disk((x+dx, y, z+0.115), 0.019, BOLT, "Alloy", 6)


def brace(x, y, z, dx, dy):
    length = hypot(dx, dy)
    with place((x, y, z), (dx*X+dy*Y)/length, (dx*Y-dy*X)/length, Z):
        box((0, 0, 0), (length, 0.104, 0.037), "56514a", "Alloy")
        box((0, 0, 0.028), (length, 0.028, 0.036), IRON, "Alloy")
        for pos in (-0.439, 0.439):
            for j in (-1, 1):
                disk((pos*length, j*0.034, 0.023), 0.014, BOLT, "Alloy", 6)


def door(random):
    z = 1.341
    box((0, 2.197, 1.26), (2.375, 2.02, 0.091), RUBBER)
    boards(random, 2.289, z, True)
    frame((0, 2.191, z+0.037), (2.372, 2.027), 0.096, IRON, "Alloy", 0, 1, 0.061)
    for i in (-1, 1):
        for j in range(8):
            disk((1.139*i, 1.282+0.259*j, z+0.039), 0.018, BOLT, "Alloy", 6)
        for j in (-1, 1):
            x, y = 1.084*i, 2.196+0.906*j
            points = [(x, y, z+0.042), (x-0.264*i, y, z+0.042), (x, y-0.264*j, z+0.042)]
            plate(points if i*j > 0 else points[::-1], "72675b", "Alloy")
            disk((x-0.069*i, y-0.069*j, z+0.046), 0.021, BOLT, "Alloy", 6)
        # Roller hangers and a horizontal guard over the runner.
        box((0.812*i, 3.134, z+0.053), (0.145, 0.227, 0.055), IRON, "Alloy")
        revolve((0.812*i, 3.19, z+0.078), [(0, 0.092), (0.042, 0.088)], ALLOY, "Alloy", 10)
        disk((0.812*i, 3.19, z+0.124), 0.038, RUBBER, n=6)
        box((0.819*i, 1.232, z+0.049), (0.197, 0.133, 0.079), STEEL, "Alloy")
    box((-1.209, 3.262, z+0.022), (5.091, 0.089, 0.236), "7d6e5e", "Alloy")
    box((-1.209, 1.174, z-0.003), (5.071, 0.061, 0.114), STEEL, "Alloy")
    box((0, 2.377, z+0.014), (1.612, 0.429, 0.042), PAINT, ENAMEL, 0.032, 1)
    frame((0, 2.377, z+0.038), (1.556, 0.381), 0.017, "cbaf83", "Alloy", 0.024)
    word("TRESTLE", (0, 2.377, z+0.044), 0.221, CREAM, 2.1)
    pipe([(0.79, 1.634, z), (0.79, 1.634, z+0.111),
          (0.79, 2.108, z+0.111), (0.79, 2.108, z)], 0.024, "ceaa73")
    box((1.11, 1.829, z+0.08), (0.451, 0.128, 0.068), "837261", "Alloy", 0.019)
    disk((0.993, 1.829, z+0.119), 0.027, STEEL, "Alloy", 6)
    rod((1.225, 1.711, z+0.12), (1.225, 1.969, z+0.12), 0.023, NICKEL)
    box((1.225, 1.738, z+0.131), (0.117, 0.112, 0.046), GOLD, "Alloy", 0.016, 1)


def walls(random):
    boards(random, 8.836, 1.218)
    for s in (-1, 1):
        for x in (1.323, 2.832, 4.382):
            stanchion(s*x, 1.215)
        brace(3.607*s, 2.194, 1.238, s*1.403, -1.937)
        pipe([(4.125*s, 1.293, 1.215), (4.125*s, 1.293, 1.391),
              (4.125*s, 2.067, 1.391), (4.125*s, 2.067, 1.215)], 0.022, MANGO)
        box((s*2.078, 2.817, 1.236), (0.993, 0.419, 0.061), IRON, "Alloy", 0.025)
        vents(s*2.078, 2.817, 1.271, 0.892, 0.339, 5, "9a6a4d")
        box((s*2.078, 3.043, 1.284), (1.058, 0.066, 0.197), ALLOY, "Alloy")
        panel((4.229*s, 2.937, 1.223), (0.081, 0.469), CREAM)
    for y in (1.18, 3.235):
        box((0, y, 1.227), (8.791, 0.083, 0.077), "514942", "Alloy")
    word("G412", (-2.069, 2.241, 1.225), 0.215, "f4ddb3", 2.6)
    information_plate(-2.126, 1.557, 1.229)
    information_plate(-2.568, 1.557, 1.229)
    crest((2.072, 2.064, 1.229), 0.626)
    frame((2.074, 1.467, 1.225), (0.602, 0.228), 0.014, CREAM, r=0)
    word("12", (2.071, 1.466, 1.229), 0.137, CREAM, 3.1)
    door(random)


def end(random):
    boards(random, 2.428, 0)
    for x in (-1.137, -0.386, 0.386, 1.137):
        stanchion(x, -0.014)
    for y in (1.171, 3.219):
        box((0, y, 0.023), (2.443, 0.104, 0.059), IRON, "Alloy")
    brace(0, 2.209, 0.035, 0.623, 1.876)
    for x in (0.569, 0.993):
        rod((x, 1.086, 0.194), (x, 3.272, 0.194), 0.026, ALLOY)
        for h in (1.249, 2.218, 3.161):
            rod((x, h, 0), (x, h, 0.197), 0.024, RUST)
    for i in range(7):
        h = 1.294+i*0.298
        rod((0.548, h, 0.194), (1.017, h, 0.194), 0.021, "9d927c")
    word("G412", (-0.743, 2.646, 0.011), 0.133, CREAM)
    information_plate(-0.733, 2.343, 0.015)


def build():
    random = Random(412)
    with part("Body"):
        marker("Eye", (3.892, 2.821, 0))
        undergear(5)
        wagon_ends(5)
        box((0, 2.189, 0), (8.712, 2.133, 2.322), "473225")
        for s in (-1, 1):
            with place((0, 0, 0), s*X, Y, s*Z):
                walls(random)
            with place((4.419*s, 0, 0), -s*Z, Y, s*X):
                end(random)
        box((0, 3.305, 0), (8.988, 0.105, 2.601), "454846", "Alloy")
        barrel(4.519, 1.307, 3.352, 0.287)
    bogie(2.8, 1.689, 0.387, True)
