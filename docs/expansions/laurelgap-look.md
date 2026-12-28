# Laurel Gap look

This is the art direction for Laurel Gap ([#65](https://github.com/christopherrbrown3/trestle-railway/issues/65)). It makes section 4 of the [expansion plan](appalachian.md#4-look-and-sound-brief) concrete. The palette in section 4.1 of the plan stays the source of colour values. This page sets the visual direction, the reference library, the acceptance bar for each asset class, the fixed review cameras, the verdict on how each kit piece is built and the visual review that gates a merge.

It applies to every pull request that changes how Laurel Gap or its kit looks: T3, T5–T8, T11, K1–K5, B2–B5, L1, L2 and any Q2 fix with a visible change. Visual quality is judged on rendered frames from the cameras in section 4, never on code. Change this page only with the producer's approval.

## 1. Visual direction

### The picture

Laurel Gap is a late October afternoon in the southern West Virginia coalfield, built as a museum layout and photographed up close. A tall steel viaduct crosses a dark river gorge in raking gold light. Hardwood forest covers every slope in drifts of red, orange, yellow and bronze, with dark hemlock in the ravines and laurel on the steep banks. A coal town steps up a hollow under a tipple black with dust. The two trains are the sharpest and brightest things on the table. Someone who opens it should first feel the stillness of an autumn evening, then start finding the craft: the end grain of a tie, a laurel thicket in a cut, a mail cart by the depot door.

### Composition

- **Three planes in every view.** A dark, textured foreground (laurel, rock, ties), a lit middle ground where the subject sits (viaduct, train, depot) and hazy ridges behind. Put the horizon in the upper or lower third, never across the middle.
- **The viaduct is the hero.** The overview frames it with the sun raking across its face, as section 3.5 of the plan asks. Nothing taller than the deck stands between the overview camera and the viaduct.
- **Lead lines.** The river and the rails lead into the frame. The coal loop runs low beside the water and the passenger loop runs high along the ridge, so the eye climbs the gorge.
- **The train in sight.** The owner's call of 27 December 2026: no tree may hide the train from the game's own cameras, so the woods stand back from the line and step down to it. This comes before the closed canopy.
- **Closed canopy.** Away from the line, on a slope the forest is continuous and no grass shows between the trees. Open ground exists only where people cleared it: town terraces, the right of way, yards, river bars and the lips of cuts. Lichtensee's scattered Alpine planting does not carry over (see `retint-overview.jpg` in section 5).
- **Interrupt the forest.** Every 60–100 m along the line something made by people breaks the trees: a cut, a portal, a house, a signal, a crossing.
- **Reserve strong colour** for the Tuscan red train and for sunlit red maples. Buildings stay muted: a white chapel, dull red brick and faded paint on the company houses.

### Colour and value

- **Value first.** Darkest: river, hemlock, tunnel mouths and coal. Middle: the canopy. Lightest: sunlit sandstone faces, the white chapel and the lit edges of the trestle. Look at every capture in greyscale. The viaduct and the train must separate from the forest by value, not only by hue.
- **Colour follows ecology, not chance.** Species come in low-frequency drifts 30–80 m across, each holding 20–30 % of other trees. Red maple grows along water and in wet coves. Tulip poplar stands tall and yellow on the lower slopes and in coves. Oaks turn russet and bronze on ridges and dry upper slopes. Hemlock and white pine stay dark along streams and in ravines, with rhododendron and laurel thickets beneath them and on steep banks. Laid out like this the forest looks grown. Laid out at random it looks like confetti.
- **Colour varies inside each crown.** Sunlit outer leaves carry the full autumn colour. Inner and lower leaves fall back toward green-brown and darker values, and a few branches turn earlier than the rest. A crown in one flat colour fails.
- **Section 4.1 values are perceived colours.** Measure them on a sunlit part of a rendered crown, not as tint multipliers. Leaf maps must be neutral in hue so a tint lands where it is meant to. In the retint experiment (section 5), the 4.1 hemlock colour multiplied by today's green leaf map rendered almost black.
- **Distance cools and greys.** Saturation falls with distance and hue drifts toward the ridge blues. Nothing beyond 300 m is more saturated than the foreground.
- **No pure primaries.** Peak chroma belongs to sunlit red maple and the train's red. Everything else is a little greyed, as paint on a model is.

### Golden hour

- The sun sits 8–12° high (plan 4.3). The key light is warm, about `#ffb86b`, and shadows are cool and blue-violet. That warm and cool split is the cue. Turning the whole frame orange is not.
- Shadows are long, and soft at their far ends. Every object has contact darkening where it meets the ground.
- **Backlit leaves glow.** Canopy seen against the sun lights up at its edges, because leaves are translucent. That glow and the long shadows say autumn more than saturation does, so K1 gives foliage a back-light term.
- Haze stacks the four ridges in the 4.1 colours. It is warm toward the sun and blue away from it.
- Specular highlights belong to rail heads, wet stones, the boiler jacket, glass and polished rods. Everything else is matt, as painted plaster and flocked scenery are.

### Miniature photography

- **A photograph of an excellent model.** It should look like the best layout photography, not like a game scene and not like a real-world photograph.
- **Depth of field by distance.** Close views (kit close-ups, trackside, the macro view) keep the subject sharp and soften the background within two or three subject distances, as a macro lens does on HO scale. Mid views keep the whole subject plane sharp. The overview is almost entirely sharp, with only the nearest board edge softened. Never blur the subject. Trestle's film already blurs by focus distance. The cameras in section 4 fix the focus for each view.
- **Scale cues.** Keep the board edge, fascia and room in the overview. Use 1.7 m figures, 2.1 m doors and ties every 0.5 m. Put a mail cart by the depot door. Set 2–4 m laurel against 25–30 m poplars.
- **Deliberate small imperfections**, the kind a modeller adds by hand. Ties are not identical. Ballast spills onto the tie ends. Grass tufts line the right of way. Streaks run down from rivets and roof edges. Coal dust darkens the ground toward the tipple. One fence rail sags and one porch light is on. No two neighbouring instances are identical, and no texture repeat shows at 10 m.

### Night

Take night from O. Winston Link's N&W photographs. Pools of warm light sit in deep shadow, steam and smoke are lit from the firebox and the lamps, and house windows glow. There is no blue moonlight flood and no bright ambient fill. As the plan says, the firebox, lamps and windows carry the scene without extra lights.

### Avoid

- **The Three.js tutorial look:** uniform Lambert shading, hard black shadows, a default grey fog and untextured boxes. Today's viaduct coping blocks, catenary masts and colour-light signal show what an unfinished procedural part looks like (`viaduct-below.jpg`, `track-low.jpg`).
- **Low-poly facets:** polygon silhouettes on rocks, trunks, boilers and domes.
- **Lollipop and cauliflower trees:** crowns built from identical card clusters, shrubs floating above the ground, and one flat colour per crown.
- **Confetti autumn:** a random colour for each tree.
- **Alpine leftovers:** snow peaks, a turquoise lake, chalets, flower boxes, granite and the Alps panorama in sky or reflections.
- **Mechanical repetition:** tiled textures, grids of trees, rows of identical houses with the same paint.
- **Procedural tech demo:** noise terrain with no geology, and colour stripes that pretend to be strata.
- **Real railroad marks:** no N&W or Norfolk Southern names, heralds or numbers (plan section 6).

## 2. Reference library

These are links only. No photograph or artwork from these pages is downloaded, copied into the repository or shipped, which is the rule in [references](../references.md) and [assets](../assets.md). Each row says what to take from the source. The photographers keep all rights to their pictures.

### The museum layout

| Reference | What to take |
| --- | --- |
| [Virginia Museum of Transportation, O gauge model train exhibit](https://www.vmt.org/attractions/modeltrain) | The subject and the sense of place: the region's rail sites (Roanoke, Salem, Lynchburg) compressed onto one table. Take its ambition, not its finish. It is a three-rail O gauge club layout, and Laurel Gap aims at fine-scale realism |
| [WVTF: model railroaders build worlds beneath the museum](https://www.wvtf.org/news/2025-07-02/model-railroaders-build-worlds-beneath-the-virginia-museum-of-transportation) | The clubs that build and run the museum's layouts in HO, N, On30 and O, and the craft and patience behind them |
| [Virginia Museum of Transportation (Wikipedia)](https://en.wikipedia.org/wiki/Virginia_Museum_of_Transportation) | Context: Roanoke's railway museum and home of N&W 611 |

### Exceptional Appalachian and American layouts

| Reference | What to take |
| --- | --- |
| [Virginian & Ohio, Allen McClelland](https://en.wikipedia.org/wiki/Virginian_and_Ohio) | A freelanced railroad that is prototypical in every detail, set in Appalachian coal country. RHRR should feel as real as the V&O |
| [Tony Koester and the Allegheny Midland](https://en.wikipedia.org/wiki/Tony_Koester) | A West Virginia coal hauler set in the late 1950s: hollows, tipples, coal trains, and towns tucked into narrow valleys |
| [George Sellios, Franklin & South Manchester](https://en.wikipedia.org/wiki/George_Sellios) | The benchmark for dense, heavily weathered structures: grime, clutter and sagging rooflines. Use that intensity for the coal town and tipple, and less of it elsewhere |
| [Mike Confalone's Allagash Railway (Railroad Model Craftsman)](https://rrmodelcraftsman.com/?p=5360) | The realism benchmark for colour and weathering: restrained colour, muted grime, convincing ground cover, and photographs that read as real |
| [Miniatur Wunderland](https://www.miniatur-wunderland.com/discover-wunderland/worlds/switzerland) and [Pendon](https://pendonmuseum.com/3d-photograph-collection) | Already in [references](../references.md). Exposed faces broken by ledges, dull roof variation, deep reveals, dirty verges |

### Locomotives and trains

| Reference | What to take |
| --- | --- |
| [N&W 611 (Wikipedia)](https://en.wikipedia.org/wiki/Norfolk_and_Western_611), [VMT: 611](https://www.vmt.org/attractions/611), [Fire Up 611](https://fireup611.org/) | The J in service today: bullet nose, black with a Tuscan red stripe, polished rods, a clean excursion finish with soot around the stack and grime on the running gear. Shapes and colours only, never its marks |
| [N&W class J (1941)](https://en.wikipedia.org/wiki/Norfolk_and_Western_Class_J_(1941)) | Proportions and dimensions, already used in plan 2.1 |
| [O. Winston Link](https://en.wikipedia.org/wiki/O._Winston_Link) | The night camera: steam in small mountain towns lit in pools by flash, deep blacks and glowing windows |
| [GE Dash 9-40CW (Wikipedia)](https://en.wikipedia.org/wiki/GE_Dash_9-40CW), [loaded coal at Wharncliffe, WV](https://www.railpictures.net/photo/453529), [loaded coal at Roderfield, WV](https://www.railpictures.net/photo/434693) | The wide cab in coal service: road grime along the long hood, coal dust, heaped loads in the hoppers, and how tight the valley is around the train |
| [Powhatan Arrow](https://en.wikipedia.org/wiki/Powhatan_Arrow), [a preserved 1949 Pullman-Standard coach](https://wataugavalleynrhs.org/powhatan.php) | The N&W's lightweight coaches and observation car: window rhythm, Tuscan red with gold lettering, dark roofs, the round-end observation |

### Coal country structures and towns

| Reference | What to take |
| --- | --- |
| [Kaymoor mining methods (NPS)](https://www.nps.gov/neri/learn/historyculture/kaymoor-coal-mining-methods-at-kaymoor.htm) | How a mine plant steps down a gorge wall to a tipple and coke ovens at the river: headhouse, haulage incline and the tipple over the tracks |
| [Nuttallburg (NPS)](https://www.nps.gov/neri/learn/historyculture/nuttallburg.htm) | A conveyor and tipple surviving in the New River Gorge: rusted steel, timber, and the scale of the conveyor against the slope |
| [Tipple (Wikipedia)](https://en.wikipedia.org/wiki/Tipple) | What a tipple does, which explains its parts: screens, bins, chutes and loading tracks |
| [Thurmond (NPS)](https://www.nps.gov/neri/learn/historyculture/thurmond.htm), [Thurmond depot](https://www.nps.gov/places/thurmond-passenger-depot.htm), [Thurmond (Wikipedia)](https://en.wikipedia.org/wiki/Thurmond,_West_Virginia) | The real place closest to Laurel Gap: a railroad town on a narrow bench in a gorge, buildings shoulder to shoulder facing the tracks, the depot between the rails and the river |
| [Lynch Historic District](https://en.wikipedia.org/wiki/Lynch_Historic_District) | A planned coal company town: near-identical houses in rows on terraces, varied only in small ways, and a brick commissary |
| [Farm Security Administration photographs (Library of Congress)](https://www.loc.gov/pictures/collection/fsa/) | Search "coal camp". Porches, paint, fences, privies, coal heaps by the houses and dirt lanes in the 1930s and 1940s |
| [Hinton C&O passenger depot (SAH Archipedia)](https://sah-archipedia.org/node/22759) | A brick depot with deep timber canopies on heavy brackets. The model for the depot's canopy and brick |

### Bridges

| Reference | What to take |
| --- | --- |
| [Copper Creek Viaduct](https://www.american-rails.com/copper-creek-viaduct.html) | The regional steel trestle viaduct (1908, eight towers, 70 ft spans over a river): towers of battered legs and the rhythm of tower spans and deck spans |
| [Kinzua Bridge](https://en.wikipedia.org/wiki/Kinzua_Bridge) | Tall steel towers: the panel bracing pattern, struts at each level, footings, and how the legs batter |
| [Trestle bridge (Wikipedia)](https://en.wikipedia.org/wiki/Trestle_bridge) | Pile bents and framed bents, and when each was used |
| [Foster, *A treatise on wooden trestle bridges* (Internet Archive)](https://archive.org/details/treatisewooden00fostrich) | Construction detail for T6: caps, sills, posts, sway braces, longitudinal bracing, bolts and mud sills |

### River gorges and rock

| Reference | What to take |
| --- | --- |
| [New River Gorge National Park](https://www.nps.gov/neri/index.htm), [New River Gorge (Wikipedia)](https://en.wikipedia.org/wiki/New_River_Gorge_National_Park_and_Preserve) | The gorge itself: steep wooded walls, sandstone cliffs at the rim, a dark river with rapids, and the railroad along the water |
| [New River Gorge geologic formations (NPS)](https://www.nps.gov/neri/learn/nature/geologicformations.htm) | Bedded sandstone cliffs and the shale and coal between them |
| [Breaks Interstate Park](https://en.wikipedia.org/wiki/Breaks_Interstate_Park) | A railroad and a river sharing a deep gorge, with a tunnel through the wall. The model for the coal loop low along the water |
| [Sideling Hill road cut (Maryland Geological Survey)](https://mgs.md.gov/geology/geology_tour/sideling_hill_detail.html) | Layered sandstone and shale exposed in a cut: varied bed thickness, buff, grey and rust colours, ledges over recessed shale. T11's strata model, although Laurel Gap's beds dip no more than 4° rather than folding |

### Appalachian autumn forest

| Reference | What to take |
| --- | --- |
| [Fall colours in the Great Smoky Mountains (NPS)](https://www.nps.gov/grsm/planyourvisit/fallcolor.htm) | How colour moves downslope with elevation, and which species turn which colours |
| [Red maple](https://en.wikipedia.org/wiki/Acer_rubrum), [sugar maple](https://en.wikipedia.org/wiki/Acer_saccharum) | Palmate leaves, dense oval crowns, scarlet red maple in wet ground and orange to yellow sugar maple |
| [Yellow-poplar (Virginia Tech dendrology)](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=54) | The tall, straight, clear bole with a narrow crown high up, tulip-shaped leaves and clear yellow autumn colour |
| [Chestnut oak](https://en.wikipedia.org/wiki/Quercus_montana), [northern red oak](https://en.wikipedia.org/wiki/Quercus_rubra) | The ridge oaks: rugged limbs, broad crowns, russet and bronze leaves that hold late, deeply ridged bark |
| [Eastern hemlock](https://en.wikipedia.org/wiki/Tsuga_canadensis) | Dark, drooping, tiered evergreen in ravines and along streams. Not an Alpine spruce |
| [Mountain laurel](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=52), [great rhododendron](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=81) | Gnarled multi-stem thickets with leathery evergreen leaves in whorls at the branch tips. Rhododendron leaves are longer, with pale undersides |

### Miniature photography

| Reference | What to take |
| --- | --- |
| [Miniature faking](https://en.wikipedia.org/wiki/Miniature_faking) | Why a high angle and a narrow band of focus make a scene read as small. Use the effect lightly, since Laurel Gap really is a miniature |
| [Focus stacking](https://en.wikipedia.org/wiki/Focus_stacking) | Why the best layout photographs are sharp from front to back: photographers stack frames to beat the shallow depth of field of close range. Hence an almost fully sharp overview and shallow focus only in close views |

## 3. Acceptance bar per asset class

Hero distance means the subject fills most of the frame height at about 40° field of view. Close means a 1.5–4 m camera distance at scale. The camera names are in section 4. A reviewer checks every listed camera for the class and compares each one with `main` at the same camera.

### Trees and undergrowth

- **Convincing in close-up.** The tree has structure: a trunk with a root flare entering the ground, limbs splitting from the trunk, and a crown in clumps with sky holes. Leaves read as many small leaves, not paint dabs. Each species shows in its silhouette: poplar a straight clear bole with a narrow high crown, oak broad and limby, maple a dense oval, hemlock drooping in tiers, laurel and rhododendron gnarled multi-stem thickets. At least three distinct tones in each crown, laid out as in section 1. Shrubs and thickets touch the ground, and their lowest leaves meet the litter. Backlit crowns glow at the edges at golden hour. From the overview, the forest reads as one closed, textured canopy in drifts.
- **Reject.** Floating crowns or shrubs: today's broadleaf shrubs hover about 0.6 m above the ground with no stem (`shrub-ground.jpg`, `retint-hillside.jpg`). Card planes seen edge-on as streaks or slabs. Cauliflower crowns made of repeated card clusters (`birch-close.jpg`). One flat colour per crown, or confetti colour across the forest (`retint-birch.jpg`, `retint-overview.jpg`). Near-black evergreens or cartoon greens. Identical neighbours. Untextured trunk cylinders. Alpine larch, birch or spruce forms on Appalachian land.
- **Cameras.** Kit bench close, hero and stand. Overview, gorge, cut and trackside.

### Rock and cuts

- **Convincing in close-up.** Sandstone reads as bedded rock: beds 0.4–1.6 m thick (plan 4.2), ledges lit on top and shadowed beneath, recessed shale partings, blocky fracture along joints at right angles to the bedding, rust and dark seep stains running down from the partings, moss and leaf litter on the ledges and along the top of the cut, and fallen blocks at the foot. A drilled cut has near-vertical walls with benches. A natural outcrop is rounded at the top and seated into the slope, with soil and litter lapping onto its base. No stretched or smeared texture on a steep face at 3 m.
- **Reject.** Faceted, noise-displaced boulders with polygon silhouettes (`boulder-close.jpg`). Triplanar smears with no relief (`rock-bank.jpg`). Uniform grey Alpine rock instead of buff, tan and rust sandstone. Strata that are colour stripes with no relief at 3 m, or perfectly level and evenly spaced. Rock sitting on top of the ground. The coal seam showing everywhere instead of once near the tipple.
- **Cameras.** Cut, tunnel and gorge. Kit bench close for `outcrop` and `coalpile`.

### Ground and ballast

- **Convincing in close-up.** The ground is layered. Leaf litter thickens under trees in reds and browns. Grass is dry and tawny in clearings. Paths are clay. Coal dust darkens the ground around the tipple. Edges between materials are irregular. Ballast has the standard-gauge shoulder profile (plan 3.1), and its stones read as individual stones at 1 m. It is cleaner on top, darker and oil-stained between the rails, and spills a little at the toe. Weeds grow at the toe and never in the four-foot of a running line.
- **Reject.** A uniform green carpet. A texture repeat visible at 10 m. Straight, sharp edges between materials. Ballast drawn as a flat texture with no shoulder relief from the trackside camera.
- **Cameras.** Trackside, depot, town and cut.

### Water

- **Convincing in close-up.** A mountain river: dark olive-brown in the pools (plan 4.1), lighter and clearer over stones in the shallows, white riffles where it runs over rock bars and around piers and boulders, canopy reflections broken by ripples, and a dark wet band at the waterline on banks, rocks and piers. Gravel bars and river stones line the edges.
- **Reject.** Turquoise lake colour (`lake-bridge.jpg`, `overview.jpg`). Mirror-flat water in a running river. Piers that stop at the surface with no foam, scour or wet band, as today's do. Visible mesh edges. Alpine peaks in the reflection.
- **Cameras.** Gorge, underdeck, overview and night.

### Buildings

- **Convincing in close-up.** Proportion and period are right for a coalfield between 1900 and 1950. Company houses are one and a half or two storeys of clapboard or board and batten, with hipped or gabled roofs in rolled roofing or standing seam, a front porch on posts and a brick chimney. They stand on stone or timber piers that show on the downhill side, and share one plan with varied paint and porches chosen by seed. The depot is dark red brick with visible coursing, segmental arched openings in deep reveals, stone sills, and a wide canopy on heavy brackets like Hinton's. Boards and bricks read at 4 m. Windows have frames, glazing bars and painted reflections. Weathering shows as soot on chimney tops, streaks below sills and eaves, faded paint and coal dust near the tipple. Each building has a sign of life: a lit window at night, a figure, a bench or a cart.
- **Reject.** Untextured boxes or flat-colour panels in a hero view. Walls with no reveal. Identical houses side by side. Gaps under foundations on a slope. Alpine details: flower boxes, carved shutters, chalet roofs, German signage. Lit windows in daylight. Real railroad names.
- **Cameras.** Town, depot and night. Kit bench close and hero for every building.

### Bridges

- **Convincing in close-up.** The steel trestle stands on towers of four battered legs made of built-up members (channels with lacing or batten plates), with struts and X bracing at every panel. Deck girders have stiffeners, and rivet rows read as texture at 3 m. Footings are stained concrete, and rust streaks run down from the joints. The timber trestle has bents of four to six posts with bolted sway braces (bolt heads and washers visible at 2 m), caps, sills, stringers, guard timbers, a walkway and water barrels. Its timber is dark with creosote, weathering paler and greyer on top surfaces, and it stands on mud sills or footings. Both decks sit exactly at rail level. Members meet without gaps, and legs land on footings seated in the ground or the rock.
- **Reject.** Members as plain single-colour boxes. Lattice that reads as solid planes or as noise. Legs hanging in the air or piercing the terrain without a footing. Flicker where members overlap. Perfectly clean steel. Arch-viaduct stone on a steel or timber bridge.
- **Cameras.** Gorge, underdeck, overview, cab and night.

### Track details

- **Convincing in close-up.** Timber ties vary in tone (plan 4.1), with a small jitter in spacing and angle (about ±1 cm and ±0.5°), and end checks and grain show at 1 m. Tie plates and spike heads show at the trackside camera. Rail heads are bright and webs and bases are rust brown. Ties sit down in the ballast, whose top is just below the top of the tie. Switches have headblock ties and a switch stand. Road crossings have planks or asphalt. There is no catenary on standard gauge.
- **Reject.** Identical ties in one colour, as today's are (`track-low.jpg`). Ties floating on the ballast. Rails with no base flange. Catenary or metre-gauge proportions on Laurel Gap.
- **Cameras.** Trackside, cab, depot and tunnel.

### Trains

- **Convincing in close-up.** Today's Blender stock is the floor, not the ceiling (`macro.jpg`, `train-close.jpg`). Proportions follow the contract in plan 2. Bevelled edges catch the golden-hour light. Lettering is crisp at the trackside camera. Running gear is complete and moves. Glass reflects. Weathering suits each vehicle: the Northern is excursion clean but not toy-like, with soot at the stack and grime on the running gear. The hoppers carry heavy rust and coal dust, and the diesel carries road grime. Figures show at the coach windows, and the lamps work at night.
- **Reject.** Polygon facets on boilers, domes or wheels in a close view. Floating or interpenetrating wheels. Uniform plastic black. N&W or Norfolk Southern marks. Smoke or steam as opaque balls or visible sprite squares.
- **Cameras.** Trackside, gorge, cab, depot and night.

### Lighting and atmosphere

- **Convincing in close-up.** The light follows section 1. Shadows are soft, with contact darkening under every object. The sun direction agrees across sky, shadows and reflections. Haze grows with distance. Exposure keeps detail in both the sunlit sandstone and the shaded forest. Night follows O. Winston Link.
- **Reject.** The Alps panorama in the sky or in reflections. Hard black shadows. Flat midday light at opening. Blown highlights on sandstone or the chapel. Everything tinted orange. Shadow acne, or shadows detached from their objects. Fog as a flat grey wall.
- **Cameras.** All of them, above all overview, gorge and night.

## 4. Fixed review cameras

Every visual pull request captures the same views at the same settings, before and after, so a reviewer compares shot for shot.

### Worlds

| World | What it is | Used by |
| --- | --- | --- |
| `lichtensee` | Lichtensee as shipped, with its seeded forest. The baseline for every camera | all, as `main` |
| `twin` | Built only by the capture script and never shipped or saved. Lichtensee's terrain, track and trains with `land: 'appalachian'`, `gauge: 'standard'`, and every piece mapped to its Appalachian counterpart by a fixed table: broadleaf trees to the K1 mix by a drift noise, pine to `pine` standing in for hemlock, shrub to `laurel`, boulder to `outcrop`, chalet to `camphouse`, inn to `store`, church to `chapel`, station to `depot`, and the lake viaduct given `style: 'steel'` or `'timber'` when a bridge PR asks. Overlaps from different footprints are accepted here | T3, T5, T6, T11, K1–K4 until L1 merges |
| `laurelgap` | The real layout from L1 | L1, L2, Q2 and every visual PR after L1 |
| `bench` | T1's flat `laurelgap()` stub with one kit piece at a time at the origin, door to +Z, at seeds 1–4, plus a 30 × 30 m stand of 40 trees in the section 4.1 mix | K1–K4 |

### Settings

- Playwright WebKit on the M2, 1600 × 1000 CSS pixels at device pixel ratio 1, Studio quality, JPEG quality 0.9. Optional Chrome with Metal as a second engine, labelled as such. Record the browser version, hardware, commit and world in `shots.json`.
- The simulation is paused in the layout's opening state, so trains stand where they open.
- Time is the world's opening hour unless the camera says otherwise: 0.15 on Lichtensee, and the Appalachian opening hour from T11 (about 0.8) on `twin`, `laurelgap` and `bench`. Set the target time and the eased hour together, or the sky stays at the previous hour on a zero-length frame.
- Focus is the distance from eye to target with the film's default aperture, so the subject is always sharp. Keep the eye at least 0.4 m above the terrain.

### Layout cameras

Positions are eye → target in metres, with a vertical field of view in degrees. Lichtensee positions are exact and also apply to `twin`. They were checked in the renders listed in section 5. Laurel Gap positions are rules that L1 turns into exact numbers in the capture script and in `docs/laurelgap.md`.

| Camera | Shows | Lichtensee and `twin` | Laurel Gap rule |
| --- | --- | --- | --- |
| `overview` | the whole board, the cover | the game's Overview view | the game's Overview view. The viaduct face lit, nothing taller than its deck in front of it. L2's cover comes from this camera |
| `gorge` | the hero bridge from the side at golden hour | (−30, 32, 125) → (0, 20, 76), 38° | downstream bank, square to the viaduct's mid-span, 70 m from the deck, 12 m above the water, aimed 6 m below the rail at mid-span, 38°, sun on the face |
| `underdeck` | the bridge from below, through the bents | (8, 7.3, 98) → (0, 20, 79), 46° | river bank 15 m from the nearest tower or bent, 1.7 m above the ground, looking up through the bents to the deck, 46° |
| `tunnel` | a portal and its approach | (−58, 27.6, 57) → (−76, 27.5, 51), 42° | 22 m out from the main portal face, 1.5 m off the centre line, 1.7 m above the rail, aimed at the crown of the portal, 42°, track in frame |
| `cut` | strata and the cut face | (176, 53.7, −76) → (166, 52.7, −90), 40°. Lichtensee has no rock cut, so this is a steep natural face | standing in the ditch of the deepest sandstone cut, 3 m from the face, looking along the cut at 30° to the face, 40°, both the face and the track in frame |
| `town` | the coal town and tipple | (176, 42, 42) → (126, 33, 14), 40° | hillside across the hollow, 50–70 m from the tipple, 20 m above the siding, framing the tipple, coal piles, at least four terraced houses and the chapel, 40° |
| `depot` | the depot and its platform | (111, 28.2, 67) → (121, 30, 53), 42° | across the double track from the depot, 1.7 m above the rail, 14–18 m from the depot wall, aimed at the main door under the canopy, 42° |
| `cab` | the driver's view | the game's Driver's cab view of the opening train | the game's Driver's cab view of the Northern at its opening position |
| `trackside` | worm's eye view of track and train | (172, 26.45, 66.6) → (150, 26.1, 64), 38° | on a curve, 2.8 m from the centre line, 0.45 m above the rail head, looking along the rails, 38° |
| `night` | Link-style night | `gorge` at time 1.85 | `gorge` at time 1.85. The passenger train is in frame with its lamps and windows lit if it opens on the viaduct, which this page asks the plan to require |

### Bench cameras

For each kit piece on `bench`, at the Appalachian opening hour.

| Camera | Rule |
| --- | --- |
| `close` | 1.7 m eye height, 4 m from the nearest surface of the piece, aimed at its most telling detail (trunk base and lowest limbs, door and porch, bent joint, spout, signal head), 40° |
| `hero` | 30° to the right of the front, eye 1.7 m above the ground, at the distance where the piece fills 80 % of the frame height (at least 4 m), aimed at 45 % of its height, 40° |
| `seeds` | seeds 1–4 side by side, 8 m apart, from 40 m out and 10 m up, 34° |
| `stand` | for trees only: the 40-tree stand from 60 m out and 15 m up, 34°, to judge canopy closure and drifts |
| `dusk` | `close` at time 1.85, only for pieces with lamps or windows |

### Capture script and where shots live

- **A3** builds `scripts/review-shots.mjs`, a dev-only script: it is not part of the app, never runs in CI, and the worlds it builds are never shipped or saved. It owns only that script and the camera table in it. It builds the `lichtensee`, `twin` and `bench` worlds and renders their fixed cameras; the `laurelgap` world's placed cameras are recorded as pending in `shots.json` until L1 writes the exact numbers into this script and `docs/laurelgap.md`.
- Run it as `node scripts/review-shots.mjs webkit --world twin --label <pr>`. The engine (`webkit` or `chrome`) is optional and defaults to webkit; `--bridge <arch|steel|timber>` styles the twin world's viaduct for a bridge pull request and needs `--world twin`. It reuses `scripts/renderer.mjs`, which serves Vite on a free port and closes it afterwards.
- Shots go to `output/review/<label>/<sha>/<world>/<camera>.jpg` with a `shots.json`. The bench builds one world per kit piece, so its shots are named `<kind>-<camera>.jpg` and the tree stand is `stand.jpg`. They stay private under the ignored `output/` and are never committed. The single exception is the gallery cover `public/routes/laurelgap.jpg`, which L2 renders from `overview` with `scripts/route-covers.mjs`. Review images go to the reviewer and the producer privately, never into public pull request or issue comments.
- `shots.json` records the browser, version, hardware, commit, world, bridge style, quality, viewport and every shot's camera, kind, file, time, eye, look, field of view, draw calls, triangles and distance, with a `skipped` reason for any camera not captured. Each shot's `partial` lists the car kinds still on their middle level because a detail file failed or timed out; it is empty when every car shows its full level, and the script also warns.
- The `twin` world keeps Lichtensee's track, trains and piece mapping, but the current code computes the terrain from the layout's land, so an Appalachian layout gets the flat stand-in terrain rather than Lichtensee's relief. The fixed cameras still render comparable views on it; giving the twin world Lichtensee's relief needs a change outside this script's scope.

## 5. Pipeline verdict

### What today's renders show

Renders made for this verdict, December 18, 2026: Playwright WebKit 27.2, headless, on an Apple M2 (Metal 4) running macOS 27.0, Studio quality, 1600 × 1000, Lichtensee from `main` at `f0eab2e`. They are kept privately in the A2 worktree under `output/a2/renders/` and are not committed. Each name says what it shows.

| Render | What it shows |
| --- | --- |
| `macro.jpg`, `train-close.jpg`, `cab.jpg` | The Blender stock holds up in close-up: crisp lettering, bevelled bodies, complete bogies, readable gauges. This is the quality to match |
| `station-close.jpg`, `chalet-close.jpg`, `church-close.jpg`, `town.jpg` | The procedural village holds up at 8–15 m. Generated surface maps, deep window frames, figures and clocks make it convincing. Up close, edges are razor sharp and figures are blocky, but proportion and surface detail carry it |
| `viaduct-golden.jpg`, `viaduct-below.jpg`, `portal.jpg` | The procedural structures hold up at mid range: individual voussoirs, coursed ashlar, piers and portal masonry. They fail in detail: flat untextured coping blocks, a visible brick tile on the portal, and piers with no interaction with the water |
| `pine-close.jpg`, `forest-edge.jpg` | Today's conifers read as model trees from 15 m. At hero range their boughs are flat cards and trunks are dark cylinders |
| `birch-close.jpg`, `shrub-ground.jpg` | The broadleaf card clusters fail in close-up: cauliflower crowns, visible card planes, no limbs or sky holes, and shrubs floating about 0.6 m above the ground with no stem |
| `retint-birch.jpg`, `retint-hillside.jpg`, `retint-town.jpg`, `retint-overview.jpg` | A scratch experiment that tinted today's foliage instances with the section 4.1 mix. Per-tree tints alone give flat single-colour crowns up close and confetti from above, and the hemlock colour goes almost black over the green leaf map. Autumn needs new crowns, not new tints |
| `boulder-close.jpg`, `rock-bank.jpg` | Boulders are noise-displaced icosahedra with faceted silhouettes and stretched texture. Steep terrain is a triplanar rock texture on a smooth 1 m height field, with no ledges or beds. Fine at a distance, it fails close up |
| `track-low.jpg` | Identical ties in one colour, a flat ballast texture, and a colour-light signal made of a box and a disc |
| `lake-bridge.jpg`, `overview.jpg`, `overview-golden.jpg` | Water reflects well and the board, fascia and room give the miniature cue. The lake is Alpine turquoise |
| `station-night.jpg`, `viaduct-night.jpg` | Night works: warm windows and lit coaches without extra lights. It is somewhat flat and purple |

Today's forest is 220 triangles for each broadleaf crown, 304 for each conifer and 28 for each trunk. The Lichtensee overview draws about 4.1 million triangles in 437 calls at Studio quality, shadow pass included.

### Verdict

Procedural TypeScript can reach the bar for fourteen of the fifteen kit pieces and for both trestles, provided the rules below are followed. For the trees, outcrops, laurel and signal, the existing generators fail the bar, and the K PR must write a new generator rather than retint or rescale today's. The coal tipple should be built in Blender.

K1 wrote that generator, and on Laurel Gap the owner turned its trees down. On 22 December 2026 the owner decided that whatever is an object is modelled in Blender, so K1b replaced K1's trees, laurel, outcrops and coal pile. Their rows below say what is there now.

"Procedural" costs are on top of work the plan already schedules. Bytes are download size. Triangles are per placed instance, before the shadow pass. A1's detail budgets take precedence where they differ.

| Piece | Build | Why | Cost |
| --- | --- | --- | --- |
| `oak` | **Blender (K1b)** | K1's generator met its triangle count and failed the bar: flat clumps on bare poles. A grown skeleton with every leaf modelled, photographed for the levels further off, gives crowns volume, sky holes and leaves that hold up at a metre | 4.7 MiB for the whole kit. Triangles by quality setting, in section 2.7.7 of the plan |
| `maple` | **Blender (K1b)** | As oak. Dense oval crown, palmate leaves, red or orange outside and greener within | As oak |
| `poplar` | **Blender (K1b)** | As oak. Tall clear bole with a narrow high crown and notched tulip leaves | As oak |
| `laurel` | **Blender (K1b)** | Multi-stem thickets with whorls of leathery leaves at the tips, down to the ground. The seed picks mountain laurel or rhododendron | As oak |
| `outcrop` | **Blender (K1b)** | K1's stacked slabs read as beige boxes. Three ledges are carved as solid sandstone with beds, open joints, missing blocks and recessed shale, then baked. Every bed has its own length and turns back into the bank at both ends, so no ledge has a straight side. The board's own rock lends them its grain. They turn to face out of the bank and sink into it | 1,700 triangles near, 280 further off |
| `coalpile` | **Blender (K1b)** | A heap of 3,400 modelled lumps, baked, with a dust skirt on the ground | As the outcrop |
| `camphouse` | **Blender (K6b)** | The procedural house met its vertex count and read as a flat box at 4 m. One plan in three modelled versions, with lapped boards, sagging tin and porches of their own. Neighbours never share a paint or a roof | Under 0.22 station equivalents. The four buildings share one sheet and 2.6 MiB |
| `store` | **Blender (K6b)** | Two storeys of coursed brick over a timber shop front with stocked shelves behind the glass, a plank porch and the company's name on the parapet | Under 0.45 station equivalents. Shares the town sheet |
| `chapel` | **Blender (K6b)** | A clapboard nave with pointed windows, a louvred bell tower and a slate broach spire | Under 0.50 station equivalents. Shares the town sheet |
| `depot` | **Blender (K6b)** | The depot camera stands 14 m away and the procedural brackets, reveals and lettering did not hold up. Hinton-style brackets, arches in deep reveals, a glazed dispatcher's bay and lamps that light the platform | Under 1.0 station equivalents. Shares the town sheet |
| `tipple` | **Blender (Astra)** | It straddles a siding, so the cab and trackside cameras pass within 1–3 m of its legs, bins and chutes, closer than any building. At that range it needs bevelled edges, baked occlusion, and rust and coal-dust grime over a dense lattice, conveyor and chutes. Blender's bevel modifier, weighted normals and a baked map give that, and it is a single placeable model. Today's procedural kit is convincing at 8–15 m but shows sharp box edges and no occlusion closer in | See "The tipple in Blender" below |
| `tank` | Procedural (K4) | A lathe of staves with hoops, a conical roof, a timber tower and a spout: simple solids that generated geometry handles well | No new maps beyond K2's timber. Under 0.15 station equivalents |
| `signal` | Procedural, new model (K4) | An American searchlight or semaphore mast with ladder, platform, hooded head and relay box, at the level of today's lamp and luggage cart. Today's colour-light signal is a box and a disc and fails the bar (`track-low.jpg`) | Under 0.03 station equivalents |
| `crossbuck` | Procedural (K4) | Crossed boards with generic lettering in the prints atlas on a post | Under 0.011 station equivalents |
| `mailcart` | Procedural (K4) | Today's luggage cart with spoked wheels already reaches the bar at 4 m (`station-close.jpg`) | Under 0.015 station equivalents |
| steel trestle | Procedural (T5) | It must fit any alignment, length and height in Build mode, so it has to be generated. The arch viaduct shows generated structures reach the bar at mid range. Built-up legs with lacing on alpha-tested strips, rivets and rust in a map, and stained footings close the gap in detail | Measured by T5 as a `BRIDGE_COST` weight. One lacing and rivet map of at most 256 KiB if T5 needs it |
| timber trestle | Laid out in code (T6) from Blender parts (A2) | As steel. Bents, braces and bolts are repetitive by nature and suit instancing | Measured by T6. Timber can reuse K2's map |

### Rules for the procedural kit

Today's renders show what separates the convincing procedural parts from the ones that fail. Every K, T5 and T6 PR follows these rules.

1. **No untextured box in a hero view.** Every surface carries a map or generated detail: wood grain, brick coursing, corrugation, rivets.
2. **Chamfer what catches light.** Bevel the edges of trim, caps, coping, posts and beams that face the sun at golden hour, with at least one 2–5 cm chamfer at scale.
3. **Bake occlusion.** Darken creases, undersides and ground contact in vertex colours, as the terrain already does.
4. **Grime follows gravity.** Streaks run down from joints, sills and rivets, and dirt collects at the bottom of walls and legs.
5. **Ground contact.** Every piece is seated in the ground: buried footings, piers, root flares, litter lapping onto the base. Nothing floats and nothing is cut off by the terrain.
6. **Variation by seed.** Colour, wear and small parts vary between instances of a kind, so neighbours are never identical.
7. **Neutral maps, tinted results.** Generated maps are neutral in hue, and tints produce the perceived colours in section 4.1.

### The tipple in Blender

- **Who and when.** Astra builds it as **B6** in a sibling `tools/scenery` program that reuses `tools/stock`'s `geometry.py`, `finish.py` and the export path. It goes in the single Blender lane after B5, or between B4 and B5 if the producer wants the town finished sooner. Until it lands, K3 ships a procedural stand-in tipple with the same footprint, so L1 is never blocked.
- **Astra time.** About one B-sized session, comparable to B5 (the hopper): blockout, finish, two matching builds and a review sheet. It delays nothing in B1–B5 if it goes last.
- **Download size.** At most 0.7 MiB: at most 14,000 triangles at today's 45–60 bytes a vertex, plus one embedded map of at most 512² for rust, coal dust and occlusion. The plan's target is 26 MiB, leaving 2 MiB under the 28 MiB cap, so this uses about a third of that margin. The producer either accepts a 26.7 MiB target or takes the bytes from the B budgets.
- **Frame budget.** At most 14,000 triangles and 8 draw calls, one for each material, doubled in the shadow pass. It is one model in each layout, against a cost cap of 0.85 station equivalents (about 46,000 vertices). Its share of the 20 station equivalents in plan 3.5 is about 0.3.
- **Runtime.** K3 adds a cached GLB loader for village pieces, about 40 lines reusing the GLTFLoader already bundled for the stock, so it adds no dependency and a few hundred bytes of gzipped JavaScript. The contract follows plan 2.3: prototype metres, origin at rail top on the siding's centre line, legs outside the 2.6 m clear half-width, a `Glow` material for its lamps at night, and no external URIs.

## 6. Review protocol

### Which pull requests

| Pull request | Review | Worlds and cameras |
| --- | --- | --- |
| T3 | track look | `twin`: trackside, cab, depot, tunnel |
| T5, T6 | full | `twin` with the lake viaduct set to the style: gorge, underdeck, overview, cab, night. Arch, steel and timber over the same gap |
| T7, T8 | running gear, smoke, firebox and cab | `twin`: trackside, cab, night, plus the rod phases in plan 5.1 |
| T11 | full | `twin`: all ten cameras, against `lichtensee` |
| K1–K4 | full | `bench`: every camera for each piece, then `twin`: overview, gorge, cut, town, trackside |
| K5 | light | the scenery strip at full size |
| B2–B5, B6 | full | the B review sheet plus `twin`: trackside, gorge, cab, depot, night |
| L1 | full | `laurelgap`: all ten cameras, against `twin` |
| L2 | full | the cover, then `laurelgap`: overview and depot in a Safari 27 run |
| Q2 fixes | as needed | the cameras where the fix shows |

B1 is a blockout and gets only a proportion check.

### Who reviews

A strong multimodal model reviews, never the worker that made the change. It receives this page, section 4 of the plan, the reference library (it may open the links), and the before and after shots for every camera listed for the pull request, from the same browser, machine and settings. It judges only rendered images. Code, test results and descriptions are not evidence of how something looks. The producer runs the review and keeps the images private.

### What a review returns

A short private report saved beside the shots as `output/review/<label>/<sha>/review.md`, with these parts:

1. One verdict for the pull request: **pass**, **fix** or **block**.
2. A verdict for each camera, comparing it with the same camera on `main`.
3. Findings. Each says where in which shot, which line of section 3 it fails, which reference shows the target, and whether it blocks.
4. The best thing and the worst thing in the change, one sentence each.

The worker puts the verdict and the findings as text, without images, into the pull request handoff.

### What blocks a merge

- Any finding marked block. These are: an item from a reject list in section 3 visible in a layout camera or a bench `hero` or `close` shot; a regression against `main` at the same camera; a floating, sunk or gapped object; flicker or z-fighting; an Alpine leftover on Appalachian land; a real railroad mark.
- Missing shots, shots that are not from the fixed cameras, or shots from emulation or another machine without saying so.
- A frame or size budget exceeded in the plan or in A1.

A **fix** verdict may merge only if the producer agrees, the finding is outside the `overview`, `gorge`, `depot` and `town` cameras, and a follow-up issue records it. After two review rounds without a pass, the producer decides. The owner sees the L1 and L2 shots privately before L2 merges.
