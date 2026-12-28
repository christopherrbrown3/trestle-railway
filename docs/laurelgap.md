# Laurel Gap

Laurel Gap is the Appalachian layout of the [expansion plan](expansions/appalachian.md#35-laurel-gap-targets-l1): a late October afternoon in the southern West Virginia coalfield, on a 600 × 420 m standard-gauge board with no catenary. `laurelgap()` in `src/world/laurelgap.ts` builds it as plain data, and `laurelgapHeight` is the ground of Appalachian land. It stays hidden in production builds until L2 opens it.

## The railway

Two loops run clockwise round the board. They never share a track, so their trains run together without a conflict.

| Line | Length | What it does |
| --- | ---: | --- |
| Passenger loop | 1,449 m | Runs high round the edge of the board. It crosses the river gorge on the steel trestle viaduct, crosses the river again on a girder at the western edge, runs through the 126 m Hemlock tunnel under the north-western spur and through a 16 m sandstone cut before the depot, then swings out round the eastern ridges on curves of 100, 135, 100 and 350 m back to the viaduct |
| Coal loop | 1,174 m | Runs inside the passenger loop, low beside the river. It crosses the river on a 24 m deck girder at the narrows, 38 m upstream of the viaduct and 18 m below its deck, and again on a girder on its western side, which angles in from the passenger line. Along the eastern side it winds on curves of 65, 130 and 95 m |
| Branch | 225 m | Leaves the coal loop at the Tipple points, crosses the hollow on the 70 m timber trestle and climbs to the level tipple siding, which ends at a bumping post |

The loops run side by side as double track at 5.0 m centres for 110 m past the depot, between x = 4 and 114 m on the back of the board. Each loop is level over the double track and over its bridge, and climbs or falls evenly both ways between them, so the depot sits half way round each loop from its viaduct or narrows.

| Fixed level | Rail height | Where |
| --- | ---: | --- |
| Viaduct deck | 29.0 m | 220 m of level steel trestle over water, mid-span at (−38, 110) |
| Depot double track | 19.7 m | both loops |
| Coal narrows | 11.3 m | 24 m single-span deck girder over the river slot |

The steepest grade on either loop is 1.90 %, against the plan's 2.0 %, and the tightest radius is 60 m. The two loops share no curve and run parallel only beside the double track and the viaduct; elsewhere each follows its own ground. The branch climbs at up to 3.3 % with 50 m curves, against the plan's 3.5 % and 45 m. Every joint, including both ways through the points, carries one position and one bearing. The tracks are surveyed as straights and circular curves from tangent polygons, laid as cubic tracks with arcs at most 45° long, and given their heights from a vertical profile with 60 m parabolic easings. Bridges and the tunnel are each one track, because each track builds its own abutments and portals.

The passenger train (the Northern and tender, two day coaches and the observation car, Tuscan red) opens on the viaduct heading west, with the engine and tender over the towers the gorge camera looks at. The coal train (the wide cab and six loaded hoppers, coal black) opens climbing into the hollow just past the narrows girder, 38 m upstream of the viaduct and 18 m below its deck, which it seems to pass under from the gorge camera. Both are moving, with their lamps lit.

## The land

The ground is laid out round the railway, as a real line is built along a valley. Each loop's signed distance and formation height, on a 5 m grid, set the land near it: outside the passenger loop the ground climbs to ridges of 40–65 m along the back and sides, between the loops it falls from one formation to the other, and inside the coal loop it rises into the town hill and the hills round the hollow. Gaussian design heights, noise and the features below shape the rest. Two cones round every ground track, a fill slope of 34° below and a cut face of 49° above, keep cuts and fills believable without flattening the natural slopes inside them. A planted cut lets the spur from the back ridge stand 16 m over the passenger line.

- **The river** enters at the western edge, passes under both western girders, runs east beside the coal loop below the town, turns south through the narrows and leaves through a gap in the front ridge under the viaduct. The water table is y = 0. Pools run down to 2.3 m below it, the bed shoals between them, and gravel bars slope out of the water where the current slackens.
- **The gorge** under the viaduct keeps a low floor, 2–9 m above the water, and rises steeply to rims 220 m apart at deck height, so all six towers stand 20–27 m tall. Brush and rock, not trees, cover the floor along the whole viaduct, so the towers and their shadows read from the overview. A small bluff on the downstream bank carries the gorge camera. The watchman who walks the viaduct after every train has a company house on the eastern bank below it, at (−14, 127), with a footpath up from the water. After dark its porch lamp is the one light in the gorge.
- **The hollow** runs from the river above the narrows north-east into the hills. The branch crosses its lower ravine on the timber trestle, about 11 m above the creek bed.
- **Approaches to bridges** never fill the ground under a bridge or the river's channel, so every river girder stands over water and the river runs unbroken from the western edge to the gap.

Appalachian land always has this relief, since `elevation()` reads only the land. The plan made `laurelgapHeight` the shape of Laurel Gap. The board centre slopes down toward the hollow, so the kit's unit tests that raise a pad at the origin of a small Appalachian board still hold, and the review script's bench levels its own patch with flatten strokes.

## The town

The yard is cut back into the foot of the back ridge as a level bench 24 m deep, from the west signal to the street, under a wooded bank no steeper than 29°. On it the brick depot faces the double track from the north, its platform coping 1.75 m from the passenger line and its floor at platform height, with the water tank west of it and the houses of the agent and the section foreman east of it, facing the track. Searchlight signals guard both ends of the double track.

Eleven [townspeople](village.md#townspeople) give the place its scale. The agent, a lady, a child who waves and a traveller wait on the platform, trackmen stand by the watchman's house and the crossing, and miners, a lady and a child are out on the hill. `person()` in `laurelgap.ts` names who stands where.

One street serves the town. It leaves the yard, crosses both tracks on the level between a pair of crossbucks, climbs at 11 % through a notch in the rock and comes down at 15 % between the houses to the lowest lane. The hill is cut into three terraces 3.5 m apart. Each row of company houses stands with its yards and its lane on a level bench 18.7 m deep, and a grassed bank climbs to the next. The lowest lane ends at the porch of the company store. A cart track joins the upper two lanes round the west end, and a footpath climbs to the chapel, which stands at the head of the top terrace on the rim of the cut above the double track. `WAYS` in `laurelgap.ts` gives every street, lane and path its own level, and the ground is dug and filled to it, so a cart can climb them all. The rock ledges keep off them.

Below the houses the tipple straddles the level siding at the end of the branch, in a coal yard with two stockpiles along its edge. The siding was cut from the foot of the hill, so a rock face 4 m high stands behind it, with a strip of grass between its brow and the lowest lane. A haul road crosses the yard and leaves the hollow to the east. The yard is black fines round the heaps and under the tipple and packed crust beyond, with rain standing in the hollows, and nothing grows in it. `dust()` in `landscape.ts` lays it round every tipple and coal pile on Appalachian land, so it follows one that a player moves.

Each house, the store and the chapel also has a flatten stroke and its own level pad, so the editor sees the same ground. No building stands in a pit: 6 m out from the walls the ground is never more than 3.6 m above a pad, and round every house it stays within 3.6 m of the pad, about one terrace step. Every piece is placed by its id, so each kit model replaces its stand-in when it lands.

The town and the watchman's house cost 5.45 station equivalents, against the plan's 20.

## The forest

The board carries 1,174 trees and 1,305 shrubs, 2,597 pieces in all. **The trains come first.** For every three metres of line, `skyline` in `laurelgap.ts` draws the lines of sight from the train to where Follow, Trackside and Overview put their cameras, on both sides, in both directions and for wide and upright screens. A crown stays under all of them, so trees step down towards the line, and laurel takes the ground where none fits. A test in `test/camera.test.ts` drives the real cameras round both routes and checks that the woods leave the trains in sight. Beyond that belt trees stand on a jittered 9.3 m grid wherever there is ground for them. They keep 7 m from track (13 m from bridges), clear of the town, its streets and the fascia, and out of the camera sightlines. Each spot gets the species that suits it best, from the ground and from slow noise 46 m across, with one bias per species fitted so the trees that stand hold the plan's mix: 30 % maple, 25 % oak, 20 % poplar, 15 % hemlock (`pine`) and 10 % green holdouts (`birch`, which K1 draws as an unturned maple on Appalachian land). Red maple crowds the water, tulip poplar fills the coves and lower slopes, oak holds the ridges and hemlock takes the wet, north-facing ravines with laurel thickets beneath. Faces steeper than 46° are bare bedrock, and loose outcrops break through the forest floor along the ridges. The benches between the cliffs are planted last, with some 50 young trees of the wood above them and with laurel, so the shape of a cliff moves no tree anywhere else. After them come 366 knee-high huckleberry and laurel, in loose drifts along the edge of the woods and in the gullies, so the woods never stop in a line. They pass the same `skyline` check, and the grassy ridge behind the falls bridge is left open.

The layout only says where a tree stands and what it is. How it grew follows from its neighbours when the board is drawn ([src/view/planting.ts](../src/view/planting.ts)). Among other trees it has a clear trunk and a high crown. At the edge of a clearing it keeps its branches almost to the ground and turns them into the opening, with more room to turn where the gap is wide. An isolated tree keeps its own rotation. Some 1,150 younger trees, mostly of the kind that stands beside them, come up where the sky shows between crowns, and shrubs and saplings line its sunny edges. A small clearing or the strip behind a building grows over, and a meadow stays open. These plants are not pieces of the layout and cannot be picked or saved: they come and go with the trees round them, and keep clear of track, roads, buildings and water. Ledges turn to look out of the bank they stand on and sink until the hill closes over their backs. The models come from Blender ([tools/woodland](../tools/woodland/README.md)), and [section 2.7.7 of the plan](expansions/appalachian.md#277-the-woods) sets what each quality setting may spend on them.

## How the land is dressed

What is an object is a Blender model, loaded as a kit from `public/scenery/` ([how to build them](../tools/scenery/README.md#land-kits)). What has to fit the layout is code. `Dressing` in `src/view/dressing.ts` ties the two together, on Appalachian land only.

| Part | Made in | Where it is |
| --- | --- | --- |
| Sandstone ledges, fallen blocks, rubble, river boulders and cobbles | Blender, `rock.glb` | `bedrock.ts` works out where each bed of the painted strata comes to the surface and lays a ledge on it, split at its joints. `riverbed.ts` stands boulders in the shallows and paves the bars |
| Tunnel portals | Blender, `portal.glb` | `dressing.ts` sets one on each frame that `engineering.ts` cuts |
| Broomsedge, grass, seedheads, ferns, brambles, fallen leaves, dead wood and loose ballast | Blender, `undergrowth.glb` | `undergrowth.ts` sows them by litter, damp, slope and distance from the rails |
| Sandstone bridge abutments with wing walls, and the footings of trestle bents | Blender, `abutment.glb` | `bridges/steel.ts` puts one under each end of a steel bridge, with as many 3 m lifts below it as the bank is deep. `bridges/timber.ts` stacks courses under each sill. The ground is cut square to their plan (`src/world/abutment.ts`), and ledges stop beside it. Their stone has a small shader of its own, in the portals' tones, that costs a fraction of the ground's |
| Trestle posts, caps, braces, girts, bolts, fence posts and water barrels, and the bumping post | Blender, `trestle.glb` | `bridges/timber.ts` lays out the bents and draws each timber out to its length. `engineering.ts` stands a bumping post at every open end of track |
| Ground, river, ballast bed, bridge spans and lanes | Code | They follow the terrain and the track plan |
| Lamplight | Code | `lamplight.ts` finds every bulb, lit window and headlamp on the board, the water tank's lamp among them, and lays its light over the finished picture, so no light is added to the scene. The pools that the village paints under its lamps then give way to it |
| Sky, ridges, haze and the gallery | Code | `sky.ts`. The cabinet and floor follow the size of the board |

- **One buffer for each kit.** `scatter.ts` packs a kit into one vertex buffer and what is in the picture into one instance buffer. It works out cells of 16 m as the camera comes near, picks one of three levels by distance, and lets each model sink into the ground at the end of its reach, so nothing pops. Phones on Auto and all Economy views draw smaller circles.
- **Clear of trains.** `ways.ts` knows the height of every rail, so rock and plants under a viaduct or on the hill over a tunnel are in nobody's way, and nothing stands inside the clearance beside the track.
- **Train shadows.** `silhouettes.ts` merges the parts of each car into one mesh for the shadow map, where every vertex knows the pivot it rides on. The shadow is the same, for one draw a car instead of up to fifty.
- **Steep hills climb in steps.** A hard bed stands as a cliff, and the softer rock over it has weathered back into a bench with young trees and laurel (`stepped` in `laurelgap.ts`). The face beside the line, the planned cuts, the town and the river banks keep the shape they were given.
- **Open ground is an old field, not a lawn.** The soil shader in `landscape.ts` lays olive, straw and russet over it in ragged patches tens of metres wide, scatters leaves out from the woods and hangs turf on the shelves of the rock faces. Grass is only modelled near the camera, so the ground carries its tone at every distance, or the far slopes would look like sand.
- **The ground is drawn last.** Its soil costs more than anything that stands on it, so the woods, trains and buildings go first and the soil is worked out only where it shows. A camera far enough back to see the whole board gets the ground in two fifths of its triangles from `distant.ts`: blocks of up to 4 m where the land is smooth, and every metre along the tracks, ways, buildings, waterline and cliffs.
- **Distant ground is thinned in tiles.** Wherever a triangle's edge crosses a pixel, the graphics card works the soil out again. For a camera among the hills, `distant.ts` pieces the ground together from tiles of 40 m, each with every metre within 60 m of the camera and wider blocks beyond. Tiles keep every point on their edges, so they meet without a tear.
- **The soil is no finer than the eye can see.** Its small noise, the grain of the rock and the lie of the blades fade to their averages as they shrink under a pixel, or under the disc that the lens will spread them into. What has faded is no longer read. The lookups name their mip level: on an M2, handing `textureGrad` the steps between pixels cost as much as skipping reads saved.
- **Auto quality** (`AutoResolution` in `camera-film.ts`) lowers the picture for a slow mean, as far as it takes. Frames that keep missing the screen's beat under a mean that looks fine lower it by the first step only, which keeps multisampling, and a page that this does not help gets its detail back. The picture climbs again though the odd frame is still late. A finer picture that does not last is tried again after twice the wait, up to a minute. A new layout starts with a clean record and ten seconds to warm up.
- **Bridges show from anywhere.** Their parts have no reach at which they go, so they stand on a phone and from the far overview too. They cast one still shadow, merged from the farthest level.
- **Should a kit fail to load,** the land stands without it, the tunnels keep the masonry that `engineering.ts` builds and steel bridges their concrete abutments. A timber trestle cannot stand without its parts, so a layout that has one reports the failure instead.
- **The river** leaves out of its reflection what cannot show in it: running gear, loads, track, and low buildings far from the banks.
- **Distance** takes the colour from the woods before it takes their light, and by day only. From the overview the board stands on a panelled cabinet over a dark oak floor, lit from the sun's side.
- **The lens** gathers whatever lies out of focus into a picture half the size (`camera-film.ts`), so a soft tree melts into the ridge behind it, a far lamp becomes an even disc, and nothing leaks out of the subject. A star is a point on any lens: the sky leaves the star's brightness out of its alpha, so the blur can leave it out and the print put it back. Other lands and Economy keep the plain print.
- **The follow view** starts on the side of the train that the low sun lights.

## Review cameras

These are the exact positions of the ten fixed cameras in [look section 4](expansions/laurelgap-look.md#layout-cameras), eye → target in metres with a vertical field of view. `scripts/review-shots.mjs` holds the same numbers.

| Camera | Eye | Target | FOV | How the rule places it |
| --- | --- | --- | ---: | --- |
| `overview` | the game's Overview view | the board's middle | 46° | from the south-east, 22° above the board, as close as the whole board fits a wide screen (`VISTA` in `cameras.ts`). The sun is on the viaduct's face and the ridges stand behind. An upright phone looks down from the east |
| `gorge` | (−37.9, 12, 180) | (−37.9, 23, 110) | 38° | on the downstream bluff, square to mid-span 70 m from the deck, 12 m above the water, aimed 6 m below the rail |
| `underdeck` | (−27, 4.9, 124) | (−60, 25, 106) | 46° | on the east bank 15 m from the tower east of the river, 1.7 m above the ground, looking up along the towers |
| `tunnel` | (−256.5, 26.9, −48) | (−255, 31.2, −69.3) | 42° | 22 m out from the south portal face, 1.5 m off the centre line, 1.7 m above the rail, aimed at the crown |
| `cut` | (−99.5, 22.3, −153.2) | (−125.5, 23.8, −138.2) | 40° | in the ditch of the deepest cut (16 m, north side of the passenger line), 3 m from the face, looking west along the cut at 30° to the face, with the tunnel's east portal beyond |
| `town` | (195.9, 36.7, −16.9) | (149.5, 22.7, −89.5) | 40° | across the hollow, 62 m from the tipple and 20 m above its siding, framing the tipple, its coal yard, the terraces and the chapel |
| `depot` | (41, 21.4, −141) | (41, 21.3, −157) | 42° | across the double track, 1.7 m above the rail, 16 m from the depot wall, aimed at the main door |
| `cab` | the game's Driver's cab view of the Northern at its opening position | | | |
| `trackside` | (−192.5, 29.1, 111.8) | (−120, 29.2, 110) | 38° | 12 m into the south-western curve, 2.8 m outside the centre line and 0.45 m above the rail head, looking along the rails to the viaduct and the oncoming Northern |
| `night` | as `gorge`, at time 1.85 | | | |

The forest generator keeps trees out of the gorge, underdeck and town sightlines and from under the viaduct, and grows laurel and rhododendron thickets on those banks instead: dark masses that close over the steep ground and crowd in from the sides, with open broomsedge between them. It also keeps the pasture between the rails and the depot open, so the late sun reaches the front of the depot. The town sightline is narrower than the frame, so the knoll's trees frame both edges of the town shot. The cameras follow from the layout's own viaduct, portal, deepest cut, tipple and depot, so they should be derived again from the same rules if the layout moves.

## Tests

`test/laurelgap.test.ts` checks that both loops lap in either direction at the same time without stalling or conflict, that the coal train climbs the branch over the trestle to the buffer with a hopper under the tipple and returns to the loop, the radius and grade limits on every track, continuous joints through the points, the viaduct, girders, trestle and tunnel against the plan, water under every river bridge, tunnel cover, the double track along all 110 m and both trains abreast beside the depot, level pads for every house, the store and the chapel, the ground round every house within 4 m of its pad and no building sunk more than 5 m below the ground beside it, that a cart can climb every street and lane and crosses the line on the level, the editor's clearance for every building and detail, the plan budget, and the forest's count, mix, drifts and clearances. It also checks that the engine and tender stand in the gorge camera's frame at the opening. `test/kits.test.ts`, `scatter`, `bedrock`, `riverbed`, `undergrowth`, `ballast`, `lamplight`, `silhouettes` and `distant` cover how the land is dressed and lit. `test/every-train.test.ts` runs every locomotive with every car kind on Laurel Gap too.
