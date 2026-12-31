# AirRoute

AirRoute is a drone delivery operations demo set in the Kigali region. It uses fictional requests, aircraft, and map coordinates.

## Run locally

From the directory containing this README, run:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000 in a browser. The app uses HTML, CSS, and JavaScript and requires no additional packages.

## Try a delivery

1. Select **New delivery**, choose a destination, and enter the cargo and priority.
2. Open the queued request from **Deliveries** and select **Dispatch**. AirRoute assigns an available simulated aircraft.
3. Select **Mark delivered** when the simulated flight is complete. The aircraft becomes available again.

The overview shows delivery counts and a schematic of active routes. The fleet and facility pages show which aircraft are assigned and which destinations receive requests. Changes persist in the current browser's local storage. Clear the site's browser data to restore the demo records.
