"""The trees of Laurel Gap, measured in metres.

Every tree comes in two forms. The `wood` form grew among others: a clear trunk, a high crown
with a few small limbs below it. The `edge` form had light on one side, +X, and keeps its
branches there almost to the ground. The runtime chooses between them from a tree's neighbours.
"""

from growth import Habit

DOME = [(0, 0.3), (0.07, 0.62), (0.18, 0.88), (0.34, 1), (0.5, 0.98), (0.66, 0.86), (0.82, 0.62), (0.93, 0.36), (1, 0.12)]
EGG = [(0, 0.34), (0.08, 0.68), (0.2, 0.93), (0.34, 1), (0.52, 0.9), (0.7, 0.68), (0.86, 0.4), (1, 0.1)]
# A crown with light at its foot spreads almost from the ground.
SKIRT = [(0, 0.56), (0.08, 0.8), (0.2, 0.95), (0.36, 1), (0.52, 0.96), (0.68, 0.82), (0.83, 0.58), (0.94, 0.32), (1, 0.1)]
SPIRE = [(0, 0.66), (0.06, 0.9), (0.14, 1), (0.36, 0.82), (0.6, 0.56), (0.8, 0.31), (0.93, 0.13), (1, 0.03)]
MOUND = [(0, 0.8), (0.2, 1), (0.45, 0.97), (0.7, 0.8), (0.88, 0.5), (1, 0.16)]
COLUMN = [(0, 0.34), (0.08, 0.66), (0.2, 0.9), (0.38, 1), (0.58, 0.97), (0.76, 0.82), (0.9, 0.54), (1, 0.16)]

HABITS = {
    "oak": [
        Habit("oak", 18, 6.0, 6.0, DOME, 1.62, 0.4, leader=0.42, rise=(0.35, 1.0), lean=0.045, lobes=0.18, low=4, snags=4, seed=101),
        Habit("oak", 16.5, 6.3, 2.6, SKIRT, 1.7, 0.45, leader=0.36, rise=(0.12, 1.0), lean=0.05, lobes=0.18, front=0.16, snags=2, seed=117),
    ],
    "maple": [
        Habit("maple", 15, 4.7, 4.6, EGG, 1.36, 0.29, leader=0.6, rise=(0.6, 1.4), lean=0.03, lobes=0.15, low=4, snags=3, seed=211),
        Habit("maple", 14, 5.0, 1.9, SKIRT, 1.42, 0.32, leader=0.52, rise=(0.3, 1.4), lean=0.035, lobes=0.15, front=0.14, snags=1, seed=223),
    ],
    "poplar": [
        Habit("poplar", 24, 3.9, 8.8, COLUMN, 1.26, 0.36, leader=0.8, rise=(0.25, 1.1), lean=0.018, lobes=0.2, uneven=0.28, flat=0.78, low=5, snags=6, seed=307),
        Habit("poplar", 22, 4.2, 4.4, COLUMN, 1.3, 0.38, leader=0.8, rise=(0.0, 1.1), lean=0.018, lobes=0.2, uneven=0.28, flat=0.78, front=0.16, low=2, snags=3, seed=311),
    ],
    "hemlock": [
        Habit("hemlock", 17, 3.1, 3.4, SPIRE, 0.86, 0.27, leader=0.985, rise=(-0.12, 0.5), lean=0.012, lobes=0.13, uneven=0.12, flat=0.34, spacing=0.88, inner=26, under=0.9, sprays=1.9, spray=1.12, hang=0.42, level=0.82, turning=0.15, finest=0.019, low=6, snags=7, seed=401),
        Habit("hemlock", 15.5, 3.3, 0.9, SPIRE, 0.9, 0.29, leader=0.985, rise=(-0.18, 0.5), lean=0.012, lobes=0.14, uneven=0.12, flat=0.34, spacing=0.88, inner=24, under=0.9, sprays=1.9, spray=1.12, hang=0.42, level=0.82, turning=0.15, finest=0.019, front=0.05, snags=2, seed=409),
    ],
    "laurel": [
        Habit("laurel", 2.15, 1.3, 0.35, MOUND, 0.42, 0.045, leader=0.3, rise=(0.3, 1.2), lobes=0.24, flat=0.8, spacing=0.86, inner=3, under=1.0, sprays=2.3, spray=0.66, hang=0.05, level=0.36, grain=0.3, stems=6, twig=0.006, seed=503),
    ],
    "rhododendron": [
        Habit("rhododendron", 2.2, 1.35, 0.3, MOUND, 0.46, 0.05, leader=0.3, rise=(0.3, 1.2), lobes=0.26, flat=0.8, spacing=0.88, inner=3, under=1.0, sprays=2.2, spray=0.7, hang=0.12, level=0.36, grain=0.3, stems=6, twig=0.007, seed=521),
    ],
    # Young maples and dogwoods in the shade of the others.
    "sapling": [
        Habit("maple", 5.4, 1.75, 1.2, EGG, 0.66, 0.05, leader=0.8, rise=(0.5, 1.4), lean=0.05, lobes=0.24, flat=0.5, spacing=1.0, inner=2, under=1.0, sprays=1.5, spray=1.0, hang=0.12, level=0.62, grain=0.5, twig=0.007, seed=601),
    ],
}
