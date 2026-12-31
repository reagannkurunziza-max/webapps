import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import timedelta
from hashlib import sha256
from time import time
from pathlib import Path

from flask import Flask, abort, g, redirect, render_template, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
EMAIL_PATTERN = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
SESSION_SECONDS = 8 * 60 * 60
AUTH_WINDOW = 10 * 60
AUTH_LIMIT = 12
DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(32))

app = Flask(__name__, static_folder=None)
app.config.update(
    SECRET_KEY=os.environ.get("AIRROUTE_SECRET_KEY") or secrets.token_hex(32),
    SESSION_COOKIE_NAME="airroute_session",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("AIRROUTE_HTTPS") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(seconds=SESSION_SECONDS),
    SESSION_REFRESH_EACH_REQUEST=False,
    MAX_CONTENT_LENGTH=16_384,
)
if app.config["SESSION_COOKIE_SECURE"] and not os.environ.get("AIRROUTE_SECRET_KEY"):
    raise RuntimeError("Set AIRROUTE_SECRET_KEY before enabling HTTPS cookies.")

DATABASE = Path(os.environ.get("AIRROUTE_DATABASE", ROOT / "instance" / "accounts.sqlite3"))
DATABASE.parent.mkdir(parents=True, exist_ok=True)


def connect():
    database = sqlite3.connect(DATABASE)
    database.row_factory = sqlite3.Row
    database.execute("PRAGMA foreign_keys = ON")
    return database


with closing(connect()) as database, database:
    database.executescript("""
        CREATE TABLE IF NOT EXISTS account (
            id INTEGER PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS account_session (
            key_hash TEXT PRIMARY KEY,
            account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_limit (
            client TEXT PRIMARY KEY,
            expires_at INTEGER NOT NULL,
            attempts INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS delivery_request (
            id INTEGER PRIMARY KEY,
            account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
            destination TEXT NOT NULL,
            contents TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_DATE
        );
        CREATE INDEX IF NOT EXISTS delivery_request_account ON delivery_request(account_id, id);
    """)


def session_digest(key):
    return sha256(key.encode()).hexdigest()


@app.before_request
def load_account():
    g.account = None
    if request.endpoint == "asset":
        return
    key = session.get("account_session")
    if key:
        with closing(connect()) as database:
            g.account = database.execute(
                """SELECT account.id, account.email
                   FROM account_session JOIN account ON account.id = account_session.account_id
                   WHERE key_hash = ? AND expires_at > ?""",
                (session_digest(key), int(time())),
            ).fetchone()
    if g.account is None and ("account_session" in session or "account_id" in session):
        session.clear()


def allow_auth_attempt():
    now = int(time())
    with closing(connect()) as database, database:
        database.execute("DELETE FROM auth_limit WHERE expires_at <= ?", (now,))
        attempt = database.execute(
            """INSERT INTO auth_limit (client, expires_at, attempts) VALUES (?, ?, 1)
               ON CONFLICT(client) DO UPDATE SET attempts = attempts + 1
               WHERE attempts < ?
               RETURNING attempts""",
            (request.remote_addr or "unknown", now + AUTH_WINDOW, AUTH_LIMIT),
        ).fetchone()
    return attempt is not None


def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


app.jinja_env.globals["signout_token"] = csrf_token


@app.before_request
def protect_forms():
    if request.method == "POST":
        expected = session.get("csrf_token")
        submitted = request.form.get("csrf_token", "")
        if not expected or not secrets.compare_digest(expected.encode(), submitted.encode()):
            abort(400, "This form expired. Return to the previous page and refresh it before retrying.")


@app.after_request
def protect_account_pages(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
    if g.account or request.endpoint in {"login", "register", "portal", "new_delivery", "logout"}:
        response.headers["Cache-Control"] = "no-store"
    return response


def account_form(mode, email="", error=None, status=200):
    return render_template(
        "auth.html", mode=mode, email=email, error=error, token=csrf_token(),
    ), status


def start_session(account_id):
    key = secrets.token_urlsafe(32)
    now = int(time())
    with closing(connect()) as database, database:
        database.execute("DELETE FROM account_session WHERE expires_at <= ?", (now,))
        database.execute(
            "INSERT INTO account_session (key_hash, account_id, expires_at) VALUES (?, ?, ?)",
            (session_digest(key), account_id, now + SESSION_SECONDS),
        )
    session.clear()
    session.permanent = True
    session["account_session"] = key
    return redirect(url_for("portal"), code=303)


@app.get("/")
def home():
    return render_template("home.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if g.account:
        return redirect(url_for("portal"))
    if request.method == "GET":
        return account_form("login")
    if not allow_auth_attempt():
        return account_form("login", error="Too many attempts. Try again in a few minutes.", status=429)

    email = request.form.get("email", "").strip().lower()
    password = request.form.get("password", "")
    if not 0 < len(password) <= 128 or len(email) > 254:
        return account_form("login", error="The email or password is incorrect.", status=401)

    with closing(connect()) as database:
        account = database.execute(
            "SELECT id, password_hash FROM account WHERE email = ?", (email,),
        ).fetchone()

    password_hash = account[1] if account else DUMMY_HASH
    if check_password_hash(password_hash, password) and account:
        return start_session(account[0])
    return account_form("login", email, "The email or password is incorrect.", 401)


@app.route("/register", methods=["GET", "POST"])
def register():
    if g.account:
        return redirect(url_for("portal"))
    if request.method == "GET":
        return account_form("register")
    if not allow_auth_attempt():
        return account_form("register", error="Too many attempts. Try again in a few minutes.", status=429)

    email = request.form.get("email", "").strip().lower()
    password = request.form.get("password", "")
    if not EMAIL_PATTERN.fullmatch(email) or len(email) > 254:
        return account_form("register", error="Enter a valid email address.", status=400)
    if not 12 <= len(password) <= 128:
        return account_form("register", email, "Enter a password with 12 to 128 characters.", 400)

    password_hash = generate_password_hash(password)
    try:
        with closing(connect()) as database, database:
            account_id = database.execute(
                "INSERT INTO account (email, password_hash) VALUES (?, ?)", (email, password_hash),
            ).lastrowid
    except sqlite3.IntegrityError:
        return account_form("register", email, "This account could not be created. Try signing in.", 409)
    return start_session(account_id)


@app.get("/portal")
def portal():
    if g.account is None:
        return redirect(url_for("login"))
    with closing(connect()) as database:
        deliveries = database.execute(
            """SELECT id, destination, contents, created_at FROM delivery_request
               WHERE account_id = ? ORDER BY id DESC""",
            (g.account["id"],),
        ).fetchall()
    return render_template("portal.html", deliveries=deliveries, token=csrf_token())


@app.route("/portal/deliveries/new", methods=["GET", "POST"])
def new_delivery():
    if g.account is None:
        return redirect(url_for("login"))

    destination = ""
    contents = ""
    error = None
    if request.method == "POST":
        destination = request.form.get("destination", "").strip()
        contents = request.form.get("contents", "").strip()
        if 0 < len(destination) <= 160 and 0 < len(contents) <= 240:
            with closing(connect()) as database, database:
                database.execute(
                    "INSERT INTO delivery_request (account_id, destination, contents) VALUES (?, ?, ?)",
                    (g.account["id"], destination, contents),
                )
            return redirect(url_for("portal"), code=303)
        error = "Enter a destination and a brief description of the supplies."

    return render_template(
        "delivery.html", destination=destination, contents=contents, error=error, token=csrf_token(),
    ), 400 if error else 200


@app.post("/logout")
def logout():
    key = session.get("account_session")
    if key:
        with closing(connect()) as database, database:
            database.execute("DELETE FROM account_session WHERE key_hash = ?", (session_digest(key),))
    session.clear()
    return redirect(url_for("home"), code=303)


@app.get("/assets/<name>")
def asset(name):
    if name not in {"website.css", "kigali-delivery.jpg"}:
        abort(404)
    return send_from_directory(ROOT, name)

