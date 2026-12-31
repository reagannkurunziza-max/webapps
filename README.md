# AirRoute

AirRoute is a drone delivery concept set in the Kigali region. The public website leads to a customer account area. The operations demo uses fictional delivery requests, aircraft, and map coordinates.

## Run the website locally

From the directory containing this README, run:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m flask --app server run --port 8000
```

Open http://127.0.0.1:8000. Choose **Create an account** to register or **Sign in** to return to your account. For local testing, use a fictional email and a password you do not use elsewhere.

Accounts are stored in the local SQLite database at `instance/accounts.sqlite3`. The `AIRROUTE_DATABASE` environment variable can set another path. Local sessions reset when the server restarts unless `AIRROUTE_SECRET_KEY` is set.

The included server is for local development. A public rollout needs production hosting with HTTPS, a persistent secret and database, login rate limiting, and account verification and recovery. Set `AIRROUTE_HTTPS=1` to require HTTPS for session cookies after configuring HTTPS.

## Try the operations demo

Open http://127.0.0.1:8000/demo/ or select **Operations demo** from the public website. You can also open `index.html` directly to run the standalone simulator.

1. Select **New delivery**, choose a destination, and enter the cargo and priority.
2. Open the queued request from **Deliveries** and select **Dispatch**. AirRoute assigns an available simulated aircraft.
3. Select **Mark delivered** when the simulated flight is complete. The aircraft becomes available again.

The demo saves updates in your browser. Clear the site's browser data to restore the starting records.
