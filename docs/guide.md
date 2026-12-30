# Using Trestle

Trestle is a model railway workshop that runs in your browser. Drive a train across a finished line, build your own layout on an empty board and keep it in the browser to reopen later. Play it online at [trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/), or offline from the private package. Either way the game runs entirely in your browser. It loads its own files from the address you opened and contacts no other server. Your layouts stay in that browser and are never uploaded.

![The Alpen Express on the Lichtensee viaduct](gallery/crossing-study.jpg)

## Start

Online, open `https://trestle.christopherbrown.ai/` in Safari or another current browser. Nothing needs to be installed.

To play offline, open the private package and double-click **Start Trestle.command** on a Mac. Safari opens `http://127.0.0.1:4272/`. Keep the Terminal window open while you play and press Control-C in it to stop. On other systems run `node launcher.mjs` in the package folder and open the same address. The launcher needs Node.js 24 or later. [Package](package.md) explains the details and what to do if the port is busy.

Trestle needs WebGL 2. Safari on an Apple silicon Mac is the main target. Automated tests also run Chromium.

## The screen

| Where | Control | Use |
| --- | --- | --- |
| Top left | Trestle and the layout name | Open the layout gallery |
| Top centre | Operate · Build | Drive trains or change the layout |
| Top right | Sun · speaker · eye · menu | Time of day, sound, hide the controls, more |
| Bottom left | Camera | Choose one of five cameras |
| Bottom centre | Controller | Pause, speed dial, throttle, direction, brake, lights, horn or whistle, bell |
| Bottom right | Train name | Choose a train and set the switches |

The menu holds **Save layout**, **Save photograph**, **Hide controls**, **Picture settings**, **Controls** and **About and bug report**. Controls lists every shortcut for the current mode. The foot of the menu and of Controls names the build you are running, such as `Trestle 1.1.0 (ff38ab6)`.

## Drive

The Alpen Express starts moving when the loading screen clears. Press **Space** to pause and look around. Press it again to resume.

Move the **Throttle** to set power. The dial shows the speed in scale km/h. Use the arrows beside it to choose forward or reverse. If the train is moving the other way it brakes to a stop first.

**Brake** slows the train to a stop and holds it there. It sets the throttle to 0%. Releasing the brake leaves power at zero. To move off, raise the throttle. This also releases the brake.

Tap a train in the scene to drive it. Trestle names the train in a notice and at the bottom right. You can also tap the train name at the bottom right to open **Trains and switches** and choose from the list. In Overview and Close-up, tapping the scenery centres the view on that spot.

Use the same list to change a switch between routes A and B. If a train is on the switch, the row explains why it is locked. You can change the route once the last car clears.

Sound starts off. Tap the speaker to turn it on. Sounding the horn also turns sound on and shows a brief message. Every engine has its own voice. On the Northern the horn button reads **Whistle**. The two American engines also carry a bell: **Bell**, or N, starts it ringing and stops it again.

### Cameras

| Key | Camera | What it shows |
| --- | --- | --- |
| 1 | Follow | A chase view that keeps the engine in sight |
| 2 | Driver’s cab | The line ahead through the windscreen |
| 3 | Trackside | The train passing a fixed point |
| 4 | Overview | The whole table from above |
| 5 | Close-up | A short miniature lens that goes along with the train. Pan away or tap the scenery to study a spot instead |

Follow, cab and trackside need a train. Overview and close-up work on an empty board.

### Keys while driving

Close any open dialog and tap the scene to use these shortcuts. When a button has keyboard focus, Space activates it. When the throttle has focus, the arrow keys move the slider.

| Key | Action |
| --- | --- |
| W S · ↑ ↓ | Throttle up or down |
| A D · ← → | Reverse or forward |
| Space | Pause or resume |
| B | Brake |
| Q | Horn or whistle |
| N | Bell on or off, on engines that have one |
| L | Headlights |
| M | Sound on or off |
| C | Next camera |
| P | Save a photograph |
| H | Hide or restore the controls |
| Esc | Close a menu or restore hidden controls |
| ? | Show the controls |

## The three routes

Open the gallery from the layout name at the top left. It starts with the three finished routes and a blank board.

![Lichtensee in the gallery](../public/routes/lichtensee.jpg)

**Lichtensee** is a summer line in the Alps. The red electric No. 614 runs the Alpen Express with three coaches through a mountain village, over two stone viaducts and through a tunnel into the pines. It opens in daylight.

![Wintertal in the gallery](../public/routes/wintertal.jpg)

**Wintertal** is a snowy figure eight at dusk. The Wintertal Local, a diesel with a boxcar, a timber flatbed and a coach, crosses its own line on a five-arch viaduct, passes the chestnut market and runs through Black Fell tunnel. A second train, the Firn Shuttle, waits braked in the Firn yard. To run it, choose it from the train button, set the Yard switch towards the shuttle bay, release the brake and apply power. The [Wintertal notes](wintertal.md) describe the passing road and the timber siding.

![Laurel Gap in the gallery](../public/routes/laurelgap.jpg)

**Laurel Gap** is a valley in the Appalachian coalfield on a late October afternoon, the home of the made-up Ridge & Hollow Railroad. The streamlined Northern No. 917 takes the Laurel Gap Limited, two coaches and a round-ended observation car, over a 220 m steel trestle high above the river, through the Hemlock tunnel and past the brick depot. Hollow Coal, a wide-cab diesel with six loaded hoppers, runs a lower loop beside the water. Each train has its own loop, so both run at once without meeting. To take the coal train up to the tipple, choose it from the train button and set the Tipple switch to its other route before the engine gets there. The train climbs over the timber trestle and stops at the end of the siding with its hoppers under the tipple. Reverse until the last car is clear, set the switch back and drive on.

Look for the fire in the Northern's cab and the lamp on the watchman's porch after dark. The [Laurel Gap notes](laurelgap.md) describe the line, the town and the woods. The layout is the largest of the three. Its trains draw at once, and on a computer their closest detail arrives a few moments later.

While the photographs load, the gallery shows a track plan for each route. You can open a line straight from its plan. Opening a route always gives you a fresh copy. To keep your changes, save them as a layout of your own.

Opening a layout clears Pause and restores that route’s light. Saved trains keep the speed, throttle and brake settings in the file. Sound stays on or off as you set it, and the new layout’s soundscape starts fresh. The opening message always says whether sound is on or off.

## Build a layout

Choose **Blank board** in the gallery. It opens an empty meadow of 320 × 224 m in Build mode. **Track gauge** on its card chooses **Metre**, with overhead wire as in the Alps, or **Standard**, without wire as at Laurel Gap. The gauge stays with the board. Any train runs on either, because its wheels follow the rails. You can also press **Build** on any route to change it.

On an empty board the tray offers two starters, **Oval** and **Passing loop**. Either one lays a complete circuit you can drive at once. Press **Run** to return to the trains.

Build has five tools along the bottom. Press 1 to 5 to switch between them.

1. **Select** inspects and moves what you tap. A track shows its length, gradient and structure. You can straighten or curve it, bend it, change it between ground, bridge and tunnel, or remove it. Drag the diamond to bend a curve, a ring to move a joint, or the line itself to move it. A joint or junction shows its height, and a junction can change route here.
2. **Track** lays new line. Drag from one point to another, or tap both ends. Start on an existing line to make a junction and cross one to make a diamond crossing. Choose straight or curve, the structure, and a height step in metres before you draw. A bridge can be a stone **Arch**, a **Steel** trestle or a **Timber** one, and Select changes the style of a bridge you have built. A live preview shows the result and explains any problem before you let go.
3. **Scenery** has two themes, **Alpine** and **Appalachian**, and opens on the one that suits the layout. You can use both on any board. Alpine places trees (pine, larch, birch, shrub, boulder), buildings (station, platform, chalet, church, inn, goods shed) and details (delivery van, bench, traveller, luggage, lamp, fence). Appalachian adds oak, maple, tulip poplar, laurel and sandstone outcrop, a brick station, coal tipple, company house, company store and clapboard church, and a coal pile, water tank, signal, mail cart and crossing sign. The coal tipple stands over a level, straight track, so trains can run beneath it. When the shelf is wider than the screen, tap **Trees**, **Buildings** or **Details** to jump to that group, or an arrow to move along. Tap the board to place. Placing stays on, so you can plant a row of trees tap by tap, and the tray says what the next tap sets down until you press **Stop** or Esc. Dragging moves the view and never places anything. Tap a piece that is already there to select it, and tap beside it to let it go. Benches, luggage and other details can still be set down on a platform. Stations and platforms turn to face the nearest line. Turn a piece by hand to fix its facing.
4. **Terrain** raises, lowers or flattens the ground with a small, medium or large brush. The ground moves under the brush as you drag. Hold still to keep raising or lowering one spot. While the tool is open the land shows contour lines, one for each half metre of height with a heavier one every 2.5 m, and deeper relief, so a small rise is easy to see from above. Flatten levels the ground to the height where you start the stroke.
5. **Trains** shows two groups. **Next train to place** previews a new train. Drag along a line to choose where it goes. **On the layout** lists the trains you already have. Pick one from the list or tap it on the board to edit, turn, move or remove it. On a blank board, start with **Oval** or **Passing loop** to give your trains a line to run on.

Every change can be undone and redone, up to the last 100 steps. Press **Run** or **Operate** to drive. The trains wait where you left them.

### Assemble a train

Each time you open a layout, the next design starts as **Valley local**, an electric locomotive and two coaches. If a train already has that name, the preview adds a number and shortens the name as needed to fit.

**Change** in the Trains tool opens **New train** with the next design loaded. **Edit** on a selected train opens **Edit train** with that train loaded. Opening either one places nothing and leaves the trains on the layout as they are. The picture at the top redraws the whole train as you work.

- **Name** the train. Every train needs a name of up to 120 characters.
- Choose the **Locomotive**. The red electric No. 614, the blue diesel No. 241, the steam Northern No. 917 and the wide-cab diesel No. 515 can lead any train. The Northern always brings its tender.
- Add **Cars behind the locomotive**. The choices are a further locomotive, coach B 214, covered wagon G 412, timber flatbed R 126, the American day coach and observation car, and coal hoppers, loaded or empty. Long American cars overhang on tight curves, and the dialog says so. They still run. A train holds up to 40 vehicles including the locomotive.
- Reorder the cars with the up and down arrows beside each one, or press Alt with ↑ or ↓ on a focused car. The bin removes a car. The locomotive always stays at the front.
- Pick a **Livery**. Signal red, lake blue, pine green, chestnut, ochre, slate, Tuscan red and coal black are ready, and **Custom** opens the system colour picker. The colour paints the bodywork of every vehicle in the train.

**Add train** keeps the design as the next train to place. Tap a line to set it down. **Save train** applies the changes to the selected train. **Cancel** leaves everything as it was, and saving a train without a change leaves the undo history alone. An edited train stays on the line and slides along to make room if it grew. If there is no room, Trestle explains why and leaves the train unchanged. Editing a train is one step in the undo history.

A layout can run up to 64 trains with a total of 64 vehicles across all trains. Trains can only be assembled and edited in Build. In Operate, the train button switches between the trains that are already placed.

### Keys while building

| Key | Action |
| --- | --- |
| 1 – 5 | Select, track, scenery, terrain, trains |
| Enter | Show the crosshair, then use the tool there |
| Arrows | Nudge the selection or move the view |
| R · [ ] | Rotate, lower or raise the selection |
| C | Curved or straight track |
| D · Delete | Duplicate or remove the selection |
| Right-drag · , . | Turn the view |
| ⌘Z · ⇧⌘Z | Undo and redo |
| Esc | Cancel, clear the selection or stop placing |

## Save and reopen

Choose **Save layout** from the menu, or **Save current** in the gallery. Give the layout a name and press **Save**. Trestle keeps a photograph of the current view as its cover. Saving again under the open layout's name updates that layout in place. If another saved layout already has the name, Trestle asks before replacing it. Once a layout is saved you can also **Save as copy**. Keep the name as it is to let Trestle append “copy”, then “copy 2” and so on. It shortens a long title to fit the number and leaves the original alone.

Saved layouts appear in the gallery under **Saved in this browser**. Tap one to open it. The bin button removes one after you confirm. If the browser runs out of space, Trestle clears the cover photographs and tries the save once more. Your layouts stay in place. If the save still fails, export a copy before closing the tab.

If a card says **Cannot be opened**, the saved copy is damaged. Trestle leaves it in your browser. If you have a backup, import it and check the recovered layout before removing the damaged copy. If you edit one layout in several tabs, the last save wins.

If you try to open another layout or start a blank board with unsaved changes, Trestle asks whether to save first, discard the changes or keep editing. The browser also warns before you close the tab.

**Export file** downloads the open layout as a `.json` file. **Import file** reads one back, or you can drop the file on the gallery. Export is the way to back up a layout or move it to another computer or browser. It is also the only way to move a layout between the website and the package. Export it from one, then import it in the other.

## Photographs and picture settings

**Save photograph** or P downloads a PNG of the current view without the controls. **Hide controls** clears the screen for your own screenshot. Tap the scene, press H or Esc, or use the **Show controls** button at the top right to bring them back. That button fades after a few seconds without input and returns when you move the mouse, press a key or touch the screen. This works the same in Build: while the controls are hidden, a tap or click on the scene brings them back rather than using the tool, and Esc brings them back before it clears a selection. Picture settings also sets the controls aside beside the live picture; Done, Close, Esc, H or a tap on the scene closes it and brings them back.

Open **Picture settings** from the menu to change the graphics quality. You can see the result while you adjust it. Close the panel with the cross or tap outside it.

| Setting | Use |
| --- | --- |
| Auto | Adapts to the current frame rate |
| Economy | Lower resolution without lens effects, for slower computers |
| Fine | Full lens effects at up to 2.9 megapixels |
| Studio | Sharper shadows at up to 5.1 megapixels, best for photographs |

Fine and Studio can show the train and the valley reflected in the lake while you drive. Auto, Economy and the Build view use simpler reflections to keep movement smooth. The same panel adjusts depth of field and moves the light anywhere between day and night. The sun button at the top gives quick daylight, golden hour and night.

## Gestures

| Gesture | Driving | Building |
| --- | --- | --- |
| Drag | Orbit, or look around in the cab | Use the active tool |
| Pinch or scroll | Zoom | Zoom |
| Two fingers or Shift + drag | Pan in overview or close-up | Move the view |
| Tap | Centre the view, or restore hidden controls | Use the active tool, or restore hidden controls |

A second finger during a stroke cancels it, so you can move the view without leaving a mark.

## Report a problem

Open **Menu → About and bug report** and choose **Copy details for a bug report**. It copies the version and commit, the browser and its version, the system, the screen and window size with the pixel ratio, the picture quality, the graphics card WebGL reports and the open layout. It copies nothing else and sends nothing. Paste it at the top of a [defect report](https://github.com/christopherrbrown3/trestle-railway/issues/new?template=defect.yml). If the browser refuses to copy, the dialog says so and the details stay selectable in the box.

A version such as `1.1.0` is a published build. A version ending in `-dev` is a local or test build, and `modified` after the commit means it was built from uncommitted changes.

## Good to know

- Saved layouts belong to one browser and the exact address. The website at `https://trestle.christopherbrown.ai/` and the package at `http://127.0.0.1:4272/` keep separate shelves, even in the same browser. A private window, a different port or clearing website data starts with an empty shelf. Export anything you want to keep.
- Browsers limit local storage. If it is full, Trestle says so and keeps the previous copy of every layout. Remove or export old layouts to make room.
- Each layout can have up to 4,000 track pieces and 20,000 scenery pieces. Trestle also limits the total length of track and the number of detailed buildings. Bridges and tunnels cost more to draw than ordinary track. See [layout limits](library.md#render-budget) for the exact weights.
- Falling snow stops while you build and when the system asks for reduced motion.
- Safari 27 on an Apple M2 Mac, Chrome and Playwright WebKit have been tested. Phone and iPad testing used emulated screens and touch input. A physical phone or tablet may behave differently.
- On Auto, following a train at Laurel Gap draws a slightly softer picture to keep the movement smooth. Choose Fine for full sharpness, or Economy if the picture still stutters.
- A layout that uses anything new in version 2.0, such as American trains, standard gauge or steel bridges, cannot be opened by an older copy of Trestle. Everything saved by earlier versions opens in 2.0.
- Fine overhead wires and foliage can shimmer at lower quality. Studio gives the cleanest result.
- The website and source are public. Keep the portable package and test builds within the project.
