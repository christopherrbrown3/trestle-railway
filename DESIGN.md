---
name: Trestle
description: A miniature railway you can drive and build, framed by spruce instrument casings with brass scales.
colors:
  spruce: "#152822"
  case: "rgba(16, 33, 30, 0.93)"
  rail: "rgba(9, 18, 17, 0.48)"
  card: "rgba(9, 21, 18, 0.55)"
  engaged: "#486055"
  paper: "#f8f5e9"
  paper-dim: "rgba(248, 245, 233, 0.72)"
  hint: "#c2d0c9"
  edge: "rgba(221, 229, 209, 0.22)"
  rim: "rgba(252, 246, 220, 0.33)"
  brass: "#f6d391"
  light: "#fae0a6"
  ink: "#13271f"
  vermilion: "#ff734f"
  signal: "#b23d29"
  alert: "#ffb7a3"
  lower: "#9fd0e6"
  flatten: "#cfe3b8"
  select: "#fff3cf"
typography:
  display:
    fontFamily: "Fraunces, serif"
    fontSize: "clamp(38px, 7vw, 60px)"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  wordmark:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "24px"
    fontWeight: 610
    lineHeight: 1
    letterSpacing: "-0.045em"
  headline:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "27px"
    fontWeight: 520
    lineHeight: 1.2
    letterSpacing: "-0.032em"
  title:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "19px"
    fontWeight: 560
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
  note:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.55
  label:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.4
  caption:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 650
    lineHeight: 1.2
  readout:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "23px"
    fontWeight: 760
    lineHeight: 1
    letterSpacing: "-0.04em"
    fontFeature: "tnum"
rounded:
  key: "5px"
  button: "8px"
  primary: "9px"
  well: "11px"
  casing: "14px"
  tray: "16px"
  dialog: "18px"
  desk: "21px"
  pill: "99px"
  round: "50%"
spacing:
  space: "clamp(14px, 2vw, 36px)"
  hairline: "3px"
  tight: "6px"
  gap: "8px"
  bar: "14px"
components:
  casing:
    backgroundColor: "{colors.case}"
    textColor: "{colors.paper}"
    rounded: "{rounded.casing}"
    height: "52px"
  button-quiet:
    textColor: "{colors.paper}"
    rounded: "{rounded.button}"
    padding: "0 10px"
    height: "41px"
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.primary}"
    padding: "0 16px"
    height: "41px"
  button-primary-hover:
    backgroundColor: "{colors.light}"
    textColor: "{colors.ink}"
  button-danger:
    backgroundColor: "{colors.signal}"
    textColor: "{colors.paper}"
    rounded: "{rounded.button}"
    padding: "0 16px"
  segment-well:
    backgroundColor: "{colors.rail}"
    rounded: "{rounded.well}"
    padding: "4px"
  segment-selected:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    height: "37px"
  switch-engaged:
    backgroundColor: "{colors.engaged}"
    textColor: "{colors.select}"
    rounded: "{rounded.button}"
    height: "38px"
  chip-pill:
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "0 12px"
    height: "40px"
  dialog:
    backgroundColor: "{colors.case}"
    textColor: "{colors.paper}"
    rounded: "{rounded.dialog}"
    padding: "18px 22px 23px"
    width: "448px"
  layout-frame:
    backgroundColor: "{colors.card}"
    textColor: "{colors.paper}"
    rounded: "{rounded.well}"
  measure-chip:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "5px 11px"
---

# Design System: Trestle

## Overview

**Creative North Star. "The Controller Under the Loupe"**

Trestle is a working model railway seen through a photographer's lens, and the interface is the controller that sits on the table edge. The scene owns the full viewport. The interface is a small set of dark spruce instrument casings with paper lettering and brass scales, pinned to the upper strip for the layout and to the lower edge for the hand. Nothing covers the middle of the frame, and the whole set can be hidden for a photograph.

The casings are physical objects rather than flat panels. They carry a faint top light, a darker foot, a thin bright rim and a soft drop onto the model. Brass is the one lit material. It marks the selected mode, the confirming action, scale ticks and the live value. Vermilion is reserved for the throttle grip and the speed dial's red line. Fraunces gives the railway its names and titles. Manrope carries every control, number and note.

Density is low at rest and grows only where the hand works. Operate shows a single controller desk. Build swaps it for a tool bar, a tray above it and a drawn plan over the scene in the same brass, paper and vermilion.

**Key Characteristics.**
- Full-bleed live scene with controls on the upper and lower edges only
- Translucent spruce casings with a rim, a top light and a blurred backdrop
- Brass for selection and confirmation, paper for text, sage for secondary text
- Fraunces for names and titles, Manrope for controls and numbers
- Tactile instruments, including a bezel dial, an ivory transport knob and a knurled vermilion throttle
- Sentence case everywhere, with tabular figures for every value

## Colors

A dark spruce and brass instrument palette with paper lettering, one vermilion control and a signal red for stopping and removal.

### Primary
- **Brass** (`brass`) is the lit metal of the controller. It fills the selected mode, the selected choice, the primary action, the Run button and the measuring chip. It also draws scale ticks, the throttle fill, focus rings and section labels inside dialogs.
- **Lamp Brass** (`light`) is brass under a lamp. It appears only as the hover state of brass surfaces.

### Secondary
- **Vermilion** (`vermilion`) belongs to the throttle grip, the dial's red line and refused track previews. It never fills a panel.
- **Signal Red** (`signal`) fills an applied brake and a destructive confirmation such as removing a saved layout.

### Tertiary
- **Terrain Blue** (`lower`) and **Meadow Green** (`flatten`) mark the lower and flatten terrain brushes on the drawn plan. Raise uses brass.

### Neutral
- **Spruce** (`spruce`) is the page, the loading sheet and the browser theme colour.
- **Spruce Casing** (`case`) is every floating casing and dialog. Dialogs raise its opacity to 0.978.
- **Recessed Rail** (`rail`) is the sunken well behind segmented choices, the reverser and steppers.
- **Card Well** (`card`) sits behind gallery photographs while they load.
- **Engaged Spruce** (`engaged`) fills a held switch such as the reverser direction or a scenery palette choice, with **Signal Cream** (`select`) lettering.
- **Paper** (`paper`) is primary lettering and the selected plan outline. **Faded Paper** (`paper-dim`) is for quieter lettering on photographs.
- **Sage** (`hint`) carries notes, readouts beside labels, shortcut keys and secondary values.
- **Edge** (`edge`) draws dividers, hairline rules and the borders of quiet buttons. **Rim** (`rim`) is the brighter outline of every casing.
- **Ink** (`ink`) is the dark lettering on brass.
- **Alert Coral** (`alert`) is error text and the hover colour of a remove button.

### Named Rules
**The One Lit Metal Rule.** Brass is the only filled accent in the interface chrome. A screen shows at most a few brass fills at once, and each one means selected, confirm or live value.

**The Vermilion Grip Rule.** Vermilion is for the hand on the throttle and for a refused move. It is never a background or a button colour.

## Typography

**Display Font.** Fraunces variable, with Georgia and serif as fallbacks.
**Body Font.** Manrope variable, with system-ui and sans-serif as fallbacks.

**Character.** A soft, slightly old-style serif names the railway, its layouts and its dialogs, like enamel signs and timetable covers. A compact grotesque at heavy weights keeps every control legible at small sizes over a moving scene.

### Hierarchy
- **Display** (600, clamp(38px, 7vw, 60px), 1.2) appears once, on the loading sheet.
- **Wordmark** (610, 24px, 1) sets Trestle in the top left casing.
- **Headline** (520, 27px, 1.2) titles dialogs. Popovers use 21px and phones use 24px.
- **Title** (560, 19px, 1.15) names layout cards and the item in the builder tray. Gallery cards place it on the photograph with a soft shadow.
- **Body** (600, 14px, 1.4) is the control text inside the app. Buttons step up to 650. The page default is 15px.
- **Note** (600, 13px, 1.55) is sage explanation text in dialogs and trays, at most 38em wide.
- **Label** (700, 14px) in brass heads groups inside dialogs, such as Start from and Saved in this browser.
- **Caption** (650, 11px to 12.5px) labels pedals, tool buttons and the measuring chip.
- **Readout** (760, 23px, tabular figures) is the speed on the dial. Every changing number uses tabular figures.

### Named Rules
**The Two Voices Rule.** Fraunces names things and Manrope operates them. A control, a number or a note is never set in Fraunces.

**The Sentence Case Rule.** All labels, headings and buttons use sentence case with no added tracking. Nothing is set in capitals for emphasis.

## Layout

The canvas fills the viewport and the interface floats above it in two bands. The top band is a three-column grid with the layout casing at the start, the Operate and Build switch in the centre and the utilities at the end, each 52px high. The bottom band uses the same grid with the camera casing, the desk or workbench in the centre and the train casing at the end. Both bands pass pointer events through to the scene between casings.

Insets come from `space` (clamp(14px, 2vw, 36px)) combined with the safe-area insets on every side. Gaps inside casings step through 3px, 6px and 8px, and casings in a band sit 14px apart. Dialogs are 448px wide, or 720px for the gallery, and never taller than the space between the bands.

The controller compresses in steps at 1130px, 955px, 740px, 610px, 395px and 354px wide, and at 550px high. At 955px the desk drops to its own row. At 610px the mode labels become icons and the desk becomes a two-row grid with the knob, dial and throttle on the left and the reverser over the pedals. On a coarse pointer every control the hand reaches grows to at least 44px where the layout allows.

## Elevation & Depth

Depth comes from layered translucent casings over the live scene. Each casing blurs what is behind it by 17px and carries a short ambient drop, a softer spread, a bright inner top line and a dark inner foot, so it reads as a moulded case rather than a sheet of glass. Wells such as the reverser and segmented choices are sunk with an inner shadow. Selected brass keys sit slightly proud with their own inner highlight and a warm inner foot. Dialogs sit higher with a 35px spread and a dimmed, 6px-blurred backdrop.

### Shadow Vocabulary
- **Casing** (`0 1px 2px rgba(0,0,0,0.26), 0 7px 18px rgba(10,15,11,0.24), inset 0 1px rgba(253,255,238,0.115), inset 0 -1px rgba(1,4,3,0.32)`) for every floating casing.
- **Desk** (`0 2px 0 #09181399, 0 10px 30px #0a110b54, inset 0 1px 1px #eeffdd22, inset 0 -3px 5px #050b0938`) for the controller desk, whose 2px lip makes it the heaviest object on the table.
- **Brass key** (`0 1px 5px #06161280, inset 0 1px rgba(255,255,255,0.53), inset 0 -2px rgba(128,70,25,0.22)`) for selected and primary brass.
- **Well** (`inset 0 2px 4px #0003`) for recessed rails.
- **Dialog** (`0 12px 35px #0b0d0a4f, inset 0 1px #fffae416`) for dialogs, popovers and the notice.

### Named Rules
**The Moulded Case Rule.** A floating surface always carries a rim, a top light and a foot. A flat borderless panel over the scene is out of place.

## Shapes

Corners are soft and physical. Small keys use 8px, primary keys 9px, wells and gallery frames 11px, casings 14px, trays 16px, dialogs and tool bars 18px and the desk 21px. Larger objects get larger radii, so the desk reads as the largest moulding. Pills (99px) are for chips that add something, such as car types, scenery choices and the custom colour. Circles are for the transport knob, the dial and livery swatches.

Borders are 1px hairlines in `edge` or `rim`, with dashed edges only for an empty drop area. Gallery frames clip photographs to a 2∶1 window with a dark gradient at the foot for the title.

## Components

### Buttons
Quiet and tactile. Most buttons are text and a Lucide line icon at 1.85 stroke on the casing, with no fill until hover.
- **Quiet** buttons are 41px high with an 8px radius. Hover adds a faint paper wash and pressing moves them down 1px.
- **Primary** buttons fill with brass and ink lettering at weight 770, with a 9px radius and 16px side padding. Hover moves to lamp brass.
- **Danger** buttons fill with signal red and cream lettering and hover slightly brighter.
- **Plain** builder buttons are quiet buttons with an `edge` hairline and a 10px radius.
- **Focus** is a 2px brass outline offset by 2px on every control.

### Chips
- **Add chips** are pills with an `edge` hairline, an icon and a short noun.
- **Selected** palette chips fill with engaged spruce and signal cream lettering. Selected choices in a well fill with brass.
- **Swatches** are 40px circles with an inner shade. The selected one gains a paper border and a brass ring.

### Cards / Containers
- **Casing** surfaces use the spruce casing colour with the rim, blur and casing shadow described above.
- **Gallery frames** are 2∶1 photographs or drawn plans in an 11px frame, titled in Fraunces on a dark foot. The open layout gains a brass outline. A brass pill badge sits at the top left when needed.
- **Dialogs** are spruce casings with an 18px radius and 18px 22px 23px padding, opening with a 0.18s rise of 6px.

### Inputs / Fields
- **Segmented choices** sit in a recessed rail well with a 12px radius and an edge hairline. The selected key is brass.
- **Steppers** pair two small keys around a tabular value with a sage unit beneath.
- **Sliders** use the browser range input with a brass accent.
- **Errors** are set in alert coral.

### Navigation
- **Mode switch** sits in a centred casing with two keys. The active mode is brass. Below 610px the keys keep only their icons.
- **Layout casing** at the top left shows the wordmark, a rule and the open layout's name, and opens the gallery.
- **Utilities** at the top right are icon keys 42px wide separated by a rule. A pressed utility turns its icon brass.

### Controller Desk
The signature object. From left to right it holds an ivory transport knob with a pause or play glyph, a metal bezel speed dial with paper ticks and a vermilion red line, the throttle with brass detents and a knurled vermilion grip, a recessed reverser and three pedals for brake, lights and horn. An applied brake fills with signal red. The dial reads Paused in brass when the railway is paused.

### Builder Workbench
The builder's replacement for the desk. A row of undo and redo keys, a tool bar of five labelled keys with the active tool in brass, and a brass Run key. A tray casing rises above it for the active tool. A brass measuring chip follows the pointer, turns coral on a refused move and turns spruce for a hint. The drawn plan uses brass for a valid move, vermilion for a refused one, signal cream for the selection and translucent paper for ghosts, all with a soft dark drop.

## Do's and Don'ts

### Do:
- **Do** keep the centre of the frame clear and place new controls in the upper strip, the lower band or a dialog.
- **Do** build every floating surface from the casing colour, the rim, the 17px backdrop blur and the casing shadow.
- **Do** use brass to mean selected, confirm or live value, with ink lettering on it.
- **Do** use Lucide line icons at 1.85 stroke beside short sentence case labels.
- **Do** set every changing number in tabular figures.
- **Do** give touch users at least 44px targets on coarse pointers and remove motion under reduced motion.
- **Do** let the controls hide completely so the scene can be photographed.

### Don't:
- **Don't** fill a panel or a button with vermilion. It belongs to the throttle grip, the red line and refused moves.
- **Don't** set controls, notes or numbers in Fraunces.
- **Don't** use capitals or letter spacing for labels.
- **Don't** put interface panels on light surfaces. Ivory belongs only to the transport knob and paper only to lettering.
- **Don't** introduce a second filled accent beside brass for selection.
