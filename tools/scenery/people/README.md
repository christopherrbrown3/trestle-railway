# The people of Laurel Gap

Seven townspeople in the dress of the 1940s, modelled in Blender by the scripts in this folder. Every shape, face and cloth is original, and nobody real is portrayed.

| Person | Dress |
| --- | --- |
| Agent | Peaked cap with a brass plate, navy waistcoat, sleeve garters and red tie, reading a pocket watch on its chain |
| Miner | Hard cap with a lamp, canvas jacket, denim and rubber boots, a round lunch pail in one hand |
| Collier | His mate at the end of the shift: tan cap, blue canvas jacket, brown trousers, one hand raised |
| Lady | Wine coat with a belt, spotted scarf, felt hat with a feather, gloves and a handbag |
| Child | Plaid dress with puffed sleeves, plaits with ribbons, a toy bear, waving |
| Trackman | Hickory-striped overalls over a red shirt, slouch hat, resting on a shovel |
| Traveller | Camel overcoat, striped tie, fedora and a leather suitcase |

## How a person is made

[figures.py](figures.py) describes every garment, head and hand as a solid: a distance field built from the shapes in [clay.py](clay.py), with folds where a sleeve or trouser leg bends. [build.py](build.py) does the rest in Blender:

1. OpenVDB turns each solid into a mesh, and what lies hidden under other clothes is removed.
2. Blender's decimation makes the Full, Mid and Far levels. The Crowd level is the figure cut across at eight heights and joined by 58 flat faces, each in the colour of what it covers. The Dot level is three-sided, with legs, body and a pointed head in 15 faces, for the largest crowds a layout may hold. Normals come from the solid itself, so folds stay smooth on few triangles.
3. The pieces are cut at their fronts, backs, sides, tops and undersides, unwrapped, and packed on one 1024 px sheet. Faces get the most room.
4. The sheet is painted from the solids: cloth, skin, wear and dust, with the shade of each fold, arm and hat brim.

[pack.mjs](pack.mjs) writes `public/village/people.glb` with meshopt geometry, one set of vertices for all levels of a person, and one KTX2 sheet, and refuses a file over its limit.

Units are prototype metres. Y is up, the feet stand on the origin and the person looks along +Z.

## In the game

[folk.ts](../../../src/village/appalachian/folk.ts) names the seven, and a placement's `seed` picks one. [people.ts](../../../src/village/appalachian/people.ts) draws them in place of the `traveler` kind on Appalachian land. All share one material, and everyone drawn as the same person at the same level is one draw. The level follows the size of a person on screen and a [budget](../../../docs/village.md#townspeople) that everybody shares, and Full is drawn only where the device and quality setting allow close detail. The plain figures of the Alpine layouts stand in until the file arrives.

## Build from the repository root

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python-exit-code 1 --python tools/scenery/people/build.py -- --view
node tools/scenery/people/pack.mjs
```

`--draft` carves coarser and `--view` also renders the figures in a row. Name one or more people to build only those. Do not pack such a build. Everything goes to ignored `output/scenery/people/`.
