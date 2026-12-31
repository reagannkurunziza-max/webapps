# AirRoute

AirRoute lets healthcare and logistics teams register, sign in, and submit delivery requests. Each dashboard starts empty and only shows requests belonging to that account. A submitted request is a record, with no flight dispatch integration.

## Run locally

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m flask --app server run --port 8000
```

Open http://127.0.0.1:8000. The SQLite database is created at `instance/accounts.sqlite3` unless `AIRROUTE_DATABASE` is set. Existing accounts remain available after upgrading. Sign in again after upgrading to server-backed sessions.

For a public rollout, use production hosting with HTTPS, a persistent database, and a stable `AIRROUTE_SECRET_KEY`. Set `AIRROUTE_HTTPS=1` behind HTTPS to enable secure session cookies. Configure the deployment to pass the correct client IP for login throttling. Email verification and password recovery require an email provider and are not currently implemented.
