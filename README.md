[![Paceplot — a 6.42 km route around Hyde Park and Kensington Gardens](docs/preview.png)](https://tiznah.gwei.limo/paceplot/index.html)

**[Open Paceplot ↗](https://tiznah.gwei.limo/paceplot/index.html)** · [Sample GPX](docs/hyde-park.gpx) · [Marathon presets](docs/guide.md#marathon-presets) · [Map credits](docs/guide.md#services-and-data)

## Try the Hyde Park loop

The starter route covers **6.42 km**. At **6:00/km**, the estimated run takes **38:32**.

1. Open the [planner](https://tiznah.gwei.limo/paceplot/index.html) and select **Run**, **Ride**, or **Walk**.
2. Move a waypoint or change your pace to see the estimate update.
3. Choose **Export GPX** and import the file into Strava’s route builder.

For a completed workout, [export a TCX summary](docs/guide.md#activity-export) with your actual pace and start time. Paceplot never signs in to Strava.

## Run locally

```sh
python3 -m http.server 4873 --bind 127.0.0.1 --directory dist
```

Open [localhost:4873](http://127.0.0.1:4873/). Maps and routing use online services. Run the offline tests with `node --test tests/*.test.cjs`.
