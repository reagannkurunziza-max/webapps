import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path

from flask import Flask, abort, redirect, render_template, request, send_from_directory, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
EMAIL_PATTERN = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(32))

app = Flask(__name__, static_folder=None)
app.config.update(
    SECRET_KEY=os.environ.get("AIRROUTE_SECRET_KEY") or secrets.token_hex(32),
    SESSION_COOKIE_NAME="airroute_session",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("AIRROUTE_HTTPS") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    MAX_CONTENT_LENGTH=16_384,
)
if app.config["SESSION_COOKIE_SECURE"] and not os.environ.get("AIRROUTE_SECRET_KEY"):
    raise RuntimeError("Set AIRROUTE_SECRET_KEY before enabling HTTPS cookies.")

DATABASE = Path(os.environ.get("AIRROUTE_DATABASE", ROOT / "instance" / "accounts.sqlite3"))
DATABASE.parent.mkdir(parents=True, exist_ok=True)
with closing(sqlite3.connect(DATABASE)) as database, database:
    database.execute("""
        CREATE TABLE IF NOT EXISTS account (
            id INTEGER PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL
        )
    """)


def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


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
    if request.endpoint in {"login", "register", "portal", "logout"}:
        response.headers["Cache-Control"] = "no-store"
    return response


def account_form(mode, email="", error=None, status=200):
    return render_template(
        "auth.html", mode=mode, email=email, error=error, token=csrf_token(),
    ), status


def start_session(account_id):
    session.clear()
    session.permanent = True
    session["account_id"] = account_id
    return redirect(url_for("portal"), code=303)


@app.get("/")
def home():
    return render_template("home.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if session.get("account_id"):
        return redirect(url_for("portal"))
    if request.method == "GET":
        return account_form("login")

    email = request.form.get("email", "").strip().lower()
    password = request.form.get("password", "")
    if not 0 < len(password) <= 128 or len(email) > 254:
        return account_form("login", error="The email or password is incorrect.", status=401)

    with closing(sqlite3.connect(DATABASE)) as database:
        account = database.execute(
            "SELECT id, password_hash FROM account WHERE email = ?", (email,),
        ).fetchone()

    password_hash = account[1] if account else DUMMY_HASH
    if check_password_hash(password_hash, password) and account:
        return start_session(account[0])
    return account_form("login", email, "The email or password is incorrect.", 401)


@app.route("/register", methods=["GET", "POST"])
def register():
    if session.get("account_id"):
        return redirect(url_for("portal"))
    if request.method == "GET":
        return account_form("register")

    email = request.form.get("email", "").strip().lower()
    password = request.form.get("password", "")
    if not EMAIL_PATTERN.fullmatch(email) or len(email) > 254:
        return account_form("register", error="Enter a valid email address.", status=400)
    if not 12 <= len(password) <= 128:
        return account_form("register", email, "Enter a password with 12 to 128 characters.", 400)

    password_hash = generate_password_hash(password)
    try:
        with closing(sqlite3.connect(DATABASE)) as database, database:
            account_id = database.execute(
                "INSERT INTO account (email, password_hash) VALUES (?, ?)", (email, password_hash),
            ).lastrowid
    except sqlite3.IntegrityError:
        return account_form("register", email, "This account could not be created. Try signing in.", 409)
    return start_session(account_id)


@app.get("/portal")
def portal():
    account_id = session.get("account_id")
    if account_id is None:
        return redirect(url_for("login"))
    with closing(sqlite3.connect(DATABASE)) as database:
        account = database.execute("SELECT email FROM account WHERE id = ?", (account_id,)).fetchone()
    if account is None:
        session.clear()
        return redirect(url_for("login"))
    return render_template("portal.html", email=account[0], token=csrf_token())


@app.post("/logout")
def logout():
    session.clear()
    return redirect(url_for("home"), code=303)


@app.get("/assets/<name>")
def asset(name):
    if name not in {"website.css", "kigali-delivery.jpg"}:
        abort(404)
    return send_from_directory(ROOT, name)


@app.get("/demo/")
def demo():
    return send_from_directory(ROOT, "index.html")


@app.get("/demo/<name>")
def demo_asset(name):
    if name not in {"styles.css", "map.js", "app.js", "kigali-delivery.jpg"}:
        abort(404)
    return send_from_directory(ROOT, name)
