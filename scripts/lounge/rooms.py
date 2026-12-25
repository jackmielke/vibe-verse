"""What differs between the photoreal rooms, for the steps they share (light, prep, bake, encode, view).

ROOM=undersea in the environment picks one; the Owner's Lounge if left out.
"""
import os, math
LOUNGE = dict(
    sun=(math.pi-math.radians(16), math.radians(6)), sunE=(31.0, 18.2, 8.0), soft=0.53, portals=[(9, 2.7, (-6.12, 0, 1.38), (math.pi/2, 0, -math.pi/2))], lamp=0.06,
    probes={"seat": (0.1, -0.75, 1.30), "bar": (-0.3, 1.75, 1.45), "piano": (-2.6, -1.2, 1.45)},
    air=((30, 6, 22), (-5.75, .08, -4.25), (5.75, 2.28, 4.25)), sees_through=("sheer", "drape", "glass", "window", "leaf"))
UNDERSEA = dict(
    sun=(math.radians(55), math.radians(58)), sunE=(12.4, 11.8, 9.8), soft=5.0, portals=[], lamp=0.075,   # daylight nine metres down: waves have softened it; still warm next to the blue outside, as a camera set for the room would have it
    probes={"seat": (-2.6, .3, 1.45), "bar": (3.2, .2, 1.5), "gate": (-5.6, -.3, 1.5)},
    air=((36, 6, 16), (-6.7, .08, -2.9), (6.7, 2.5, 2.9)), sees_through=("window", "glass", "jar"))
ATTIC = dict(   # the lounge's sun, low over the sea, coming in by one round window
    sun=(math.pi-math.radians(16), math.radians(6)), sunE=(31.0, 18.2, 8.0), soft=0.53, portals=[(1.15, 1.15, (-3.70, 0, 1.55), (math.pi/2, 0, -math.pi/2))], lamp=0.06,
    probes={"middle": (0.2, 0.0, 1.45), "window": (-2.6, 0.0, 1.35), "door": (2.6, 0.0, 1.45)},
    air=((24, 6, 16), (-3.4, .08, -2.2), (3.4, 2.5, 2.2)), sees_through=("window", "glass", "led", "rubber"))
R = {"lounge": LOUNGE, "undersea": UNDERSEA, "attic": ATTIC}[os.environ.get("ROOM", "lounge")]; NAME = os.environ.get("ROOM", "lounge")
