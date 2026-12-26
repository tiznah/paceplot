[![Paceplot · The Hyde Park route](docs/preview.png)](https://github.com/tiznah/paceplot/releases/tag/mac-v0.1.0)

**[Download Paceplot for Mac ↓](https://github.com/tiznah/paceplot/releases/download/mac-v0.1.0/Paceplot-0.1.0-macOS.zip)** · [Mac guide](macOS/README.md) · [Sample GPX](docs/hyde-park.gpx)

Apple silicon · macOS 14+ · [Preview 0.1.0 and checksum](https://github.com/tiznah/paceplot/releases/tag/mac-v0.1.0)

Unzip and drag **Paceplot** into Applications. This build is signed locally and has no Apple notarization. macOS may block it.

Plan a run, walk or ride on your Mac. Export GPX routes or a TCX summary for Strava.

## Try the Hyde Park loop

1. Open **Paceplot** with the built-in **6.42 km** loop.
2. Change the pace or move a waypoint to update the time estimate.
3. Press **⌘S** to save on this Mac or **⌘E** to export GPX.

Saved routes stay on your Mac. Maps and search use Apple services. Road routing sends waypoints to OSRM. Elevation uses online terrain tiles.

<details>
<summary>Build from source</summary>

With Xcode Command Line Tools and Python 3 installed, run this from the repo root.

```sh
python3 macOS/build.py
```

The app ZIP appears in `macOS/build/`.

</details>
