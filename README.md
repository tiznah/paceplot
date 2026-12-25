# Paceplot

Paceplot is a static route planner. Serve the dist directory with any static web server. For local development, run `python3 -m http.server 4873 --bind 127.0.0.1 --directory dist` and open http://127.0.0.1:4873/.

Draw a course on the map, import a GPX, or generate a running, walking or cycling loop from a chosen start. The distance target is approximate. Review the geometry before heading out. My routes stores bookmarks in this browser's local storage. The GPX export contains a planned track without timestamps or workout data.

## Marathon presets

Open Marathons to select any of the [eight World Marathon Majors](https://www.worldmarathonmajors.com/about). The picker is also available at `?marathons`. Open a specific course with `?marathon=london`, replacing london with tokyo, boston, capetown, sydney, berlin, chicago or newyork as needed.

Choose the event, then select a GPX course file you have permission to use. The project includes links to the organizers and reference sources, without redistributing their tracks. A selection checks for a distance within 500 m of a marathon and loads the route in Run mode. Race splits shows even-pace estimates over 42.195 km, including the halfway and finish times. The route’s progress along the line places approximate checkpoints. The app recalculates distance from the map when you change the geometry. The original preset stays available. Importing an exported GPX also uses the file’s measured distance.

Course references and organizer links are stored in dist/area/majors.js and shown in Race splits. The map year identifies the reference file. Cape Town uses the SCTM24 stadium start track. Sydney uses the organizer’s 2026 download, whose internal track title still says 2025. Races can have multiple starts or change their routes. Check each organizer's current instructions.

## Activity export

Set Pace for runs and walks, or Speed for rides. Each setting stays in this browser, separately for each sport. For a completed workout, open Upload to Strava and choose Activity. Check the distance, enter the actual average pace or speed and supply the local start date and time. Paceplot computes elapsed time and exports a manually reported TCX v2 activity with start and finish totals. It contains no GPS positions, synthetic splits, or sensor readings. Walks use the schema’s Other category. Choose Walk when saving in Strava.

Select the TCX on [Strava’s activity uploader](https://www.strava.com/upload/select) to finish the upload. [Free accounts support file uploads](https://support.strava.com/en-us/articles/15402173-how-do-i-bulk-upload-activities-to-strava). A [manual entry](https://support.strava.com/en-us/articles/15402188-how-do-i-upload-a-manual-activity-to-strava) is also available. Paceplot does not post directly or request account credentials.

Strava's [GPX route import](https://support.strava.com/en-us/articles/15402061-how-do-i-create-a-route-from-a-gpx-file) is handled by the signed-in visitor on the Strava website. Paceplot has no Strava account access.

## Services and data

* Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under the ODbL. Tiles from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/). The London example is a planned Hyde Park loop. This source version requests map and terrain tiles from the providers without shipping a tile cache.
* [FOSSGIS / OSRM](https://routing.openstreetmap.de/about.html) processes waypoint coordinates. Requests are spaced at least 1.1 seconds apart. [Photon](https://github.com/komoot/photon) receives searches on submission. These community services are intended for light use. Review provider policies and configure dedicated endpoints before scaling to many visitors.
* [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) from AWS provide elevation estimates. See [attribution and source licenses](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Starter terrain data was accessed on 2026-12-23.
* Leaflet, vector-tile, Pbf, Inter and Lucide license notices are under dist/lib.

Run the geometry, pace and activity tests with `node --test tests/*.test.cjs`. They use synthetic geometry and require no network.
