# Paceplot for Mac

Plan a run, ride or walk with SwiftUI and MapKit on Apple silicon. Open the Hyde Park example or choose **New route**. Click the map to draw. Choose a waypoint to name, move or remove it.

- Click distance to switch between kilometres and miles. Click pace to change your estimate.
- Use **Marathons** with a GPX course you have permission to load. Race splits use 42.195 km. Export preserves the supplied track with added checkpoint coordinates.
- Import GPX with ⌘O. Use one continuous route or track up to 8 MiB and 50,000 points. Elevation, time and private metadata from the file are omitted.
- Save to My routes with ⌘S. Export a planned GPX with ⌘E. The **Strava** panel creates a manual TCX summary for a completed workout and links to the upload page. No automatic upload or fabricated GPS activity.

## Local data and online services

Saved routes are unencrypted in `~/Library/Application Support/Paceplot/routes.json`. The app keeps no automatic draft. Export anything you need before quitting.

MapKit provides Apple maps and search. Location is requested when you choose Locate. **Snap to roads** and **Generate loop** send the relevant waypoints to [FOSSGIS / OSRM](https://routing.openstreetmap.de/about.html), using [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) data. Straight lines work without the routing service. The optional elevation graph requests [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) for the route area from AWS. See [terrain attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Online features require connectivity. Check local access and conditions before using a suggested route.

## Build the Mac app

On an Apple silicon Mac with macOS 14 or later, Xcode Command Line Tools and Python 3, run the following from the repo root.

```sh
python3 macOS/build.py
```

Open the ZIP in `macOS/build/` and drag the app into Applications. The build applies an ad hoc signature. It does not use a Developer ID or Apple notarization.

## Tests

Run the offline GPX, TCX, pace and race checks from the repo root.

```sh
cd macOS
dir=$(mktemp -d)
swiftc -target arm64-apple-macosx14.0 -parse-as-library Route.swift Files.swift Routing.swift Tests/CoreTests.swift -o "$dir/check"
"$dir/check"
```
