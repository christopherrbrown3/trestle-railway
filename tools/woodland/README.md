# The woods of Laurel Gap

Every tree, shrub and ledge of the Appalachian kit is modelled here in Blender: oak, maple, tulip poplar and eastern hemlock, each grown in a wood and at its edge, mountain laurel, great rhododendron, a young maple, three sandstone ledges and a heap of coal. All geometry and every sheet is original. No photograph or scan goes in.

## How a tree is made

1. **It grows.** `growth.py` fills the outline of a species with boughs and lets limbs reach for them by space colonization, so forks and crooks come from the search for light. Girths follow the pipe model, and the bole widens into four or five roots. `species.py` holds the habits in metres. The form ending in 1 grew among other trees, with a clear trunk and a high crown. The form ending in 2 stood at an edge and kept its branches almost to the ground on the side of the light, +X.
2. **Its leaves are modelled.** `foliage.py` builds sprays of single leaves on twigs, with lobes, folds and veins, and the leafy ends of whole limbs from those. `bark.py` raises plates and furrows for four kinds of bark.
3. **It is photographed.** `sheets.py` renders the models from the front with Cycles into sheets of measurements: how light a leaf is, whether it turns with the first or the second autumn colour of its tree, whether it is bark, how it lies. The colours themselves are chosen at runtime for each tree.
4. **It becomes three models.** `crown.py` hangs a folded card for each spray on the limbs of the near level, and one for each leafy branch on lighter limbs for the middle level. Each card is cut to its picture, and the shader opens it. All levels take the light with one smooth normal that points out of the crown, so a tree keeps its shading from one to the next. `views.py` takes 64 pictures of the complete tree, every leaf in place, from the upper half of the sky. They carry depth and normals, and are all that is drawn far away. A small patch of foliage that repeats gives those pictures single leaves again when the camera comes close enough to miss them.

`stone.py` carves the ledges as distance fields. Each bed has its own length and nose, blocks have moved along the joints or gone, and seams of shale lie back under the hard beds. It colours them by bed and weather, cuts them down to 1,700 and 280 triangles and bakes colour, occlusion and relief onto one sheet. The coal has two overlapping loads with a scoop taken out of the front. A single projection from above keeps the 2,100 baked lumps together. Another 58 loose pieces stand out of the slope and round the foot of the near mesh, within its 900 triangles, and the ten largest stay in the far one.

`pack.mjs` lays the eleven pictures out on three sheets and joins the models of a level into one mesh, because the graphics card pays for every texture and every buffer, large or small. Where each picture and each model lies is written into the files.

The runtime is `src/view/planting.ts` (which form stands where, saplings, colours), `src/view/kit.ts` (reads the files), `src/view/woodland.ts` (levels and budgets), `src/view/foliage.ts` (shaders) and `src/view/stones.ts`. The build gives `foliage.glsl.txt` its own content hash. A board with woods loads this WebGL source alongside the base kit. Each `#pragma chunk` names a section to insert in a three.js shader. Sprays, boughs, trunks and the far pictures share a colour program, and flat and rounded shadows share a depth program. Shadows are drawn from the sun outwards, and `GL_EXT_conservative_depth` lets the graphics card skip the crowns another one already covers.

## Build from the repository root

Use Blender 5.2.1 LTS and the locked npm dependencies. On macOS, substitute `/Applications/Blender.app/Contents/MacOS/Blender` for `blender`.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/woodland/build.py
node tools/woodland/pack.mjs --fresh
```

Run both twice and compare the printed SHA-256 values. To work on one part, name it after `--`: `sprays`, `boughs`, `canopy`, `bark`, `stone` or a plant such as `oak1` for its far views, or `meshes` for the meshes alone. Raw sheets and models stay in `output/woodland/`.
