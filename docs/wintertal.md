# Wintertal

`wintertal()` creates a fresh 492 × 340 m winter board. The landscape, routes, settlement and tree stands are original procedural and hand-authored data. The preset includes editable woodland, so skip the Alpine forest pass. Render without catenary.

## A lap

The blue Wintertal Local departs east from (−122, 8.51, 84) at 5 m/s. It crosses the mill race, passes under the middle arch and climbs past the ice inlet to Firn. The five-arch viaduct carries the train back across its own line. Black Fell tunnel leads back to the market. The regular circuit is 1,324.69 m and takes about 4 minutes 25 seconds at the initial speed.

The two independent lines cross at (0, 0) in plan view. The lower rail is at 8.51 m and the bridge is at 25.51 m. The terrain holds the lower track on an 8 m shelf beneath the central arch. The Wintertal station and Firn island platform sit on level aprons at 8 and 25 m respectively.

## Operating the yard

- For the passing road, set `firn-home` to `loop-in` and `firn-starter` to `loop-out`. The default through roads are `firn-east` and `firn-west`.
- To run the local into the timber siding from the east, keep `firn-home` on the main line. Select `yard-lead` at `firn-goods` and `mill-lead` at `yard`. The locomotive stops at the buffer.
- The Firn Shuttle starts braked on `shuttle-bay`, facing the yard throat. Once the points are clear, select `shuttle-bay` at `yard`, release the brake and apply power to depart towards the east.

The route tests run both Firn roads in both directions, then check the shunting moves. Terrain tests sample the lower shelf, water beneath both lake bridges, tunnel cover and the planted clearances.

## Light and weather

![The Wintertal Local at the lit market, captured in WebKit](gallery/winter.jpg)

The gallery opens this route near blue hour. Snow falls in world space and fades at the edges of a moving volume around the lens. It recedes in a covered cab and at table scale. Build mode and the system preference for reduced motion suppress it. Each diesel emits exhaust from its own stack. The engine's speed and throttle change the plume, and the particles drift away after it has passed.

This 1366 × 850 view was captured from the development renderer in Playwright WebKit on an Apple M2. It shows the station at departure with the controls out of frame.
