"""Standalone Flask task API with one process-local, thread-safe task store."""
import copy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
from threading import Lock
from urllib.parse import urlsplit
from uuid import uuid4

from flask import Flask, jsonify, request, send_file
from werkzeug.exceptions import HTTPException

MAX_BODY_BYTES = 65_536
UUID_PATTERN = re.compile(r"[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}", re.IGNORECASE)
PUBLIC = Path(__file__).resolve().parent / "public"


class InputError(ValueError):
    pass


class TaskHttpError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class TaskStore:
    def __init__(self):
        self._lock = Lock()
        now = timestamp()
        self._tasks = [
            {"id": "76135c37-6071-4a23-a467-62efa9acd201", "title": "Run the Python example", "completed": False, "tags": ["python"], "checklist": [], "createdAt": now, "updatedAt": now},
            {"id": "76135c37-6071-4a23-a467-62efa9acd202", "title": "Inspect the task API", "completed": True, "tags": [], "checklist": [], "createdAt": now, "updatedAt": now},
        ]

    def list(self):
        with self._lock:
            return copy.deepcopy(self._tasks)

    def create(self, value):
        with self._lock:
            now = timestamp()
            task = {"id": str(uuid4()), "completed": False, "tags": [], "checklist": [], "createdAt": now, "updatedAt": now, **copy.deepcopy(value)}
            self._tasks.insert(0, task)
            return copy.deepcopy(task)

    def update(self, task_id, value):
        with self._lock:
            for task in self._tasks:
                if task["id"] == task_id:
                    task.update(copy.deepcopy(value))
                    task["updatedAt"] = timestamp()
                    return copy.deepcopy(task)
            return None

    def remove(self, task_id):
        with self._lock:
            for index, task in enumerate(self._tasks):
                if task["id"] == task_id:
                    del self._tasks[index]
                    return True
            return False


def text(value, label, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise InputError(f"{label} must contain 1–{limit} characters.")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise InputError(f"{label} must contain valid Unicode text.") from None
    return value.strip()


def parse_input(value, *, create=False):
    if not isinstance(value, dict):
        raise InputError("Expected a JSON object.")
    if set(value) - {"title", "completed", "tags", "checklist"}:
        raise InputError("Unknown task field.")
    if not value:
        raise InputError("Provide at least one task field.")
    if create and "title" not in value:
        raise InputError("Title is required.")
    result = {}
    if "title" in value:
        result["title"] = text(value["title"], "Title", 160)
    if "completed" in value:
        if type(value["completed"]) is not bool:
            raise InputError("Completed must be a boolean.")
        result["completed"] = value["completed"]
    if "tags" in value:
        tags = value["tags"]
        if not isinstance(tags, list) or len(tags) > 10:
            raise InputError("Provide at most 10 tags.")
        result["tags"] = list(dict.fromkeys(text(tag, "Tag", 32) for tag in tags))
    if "checklist" in value:
        items = value["checklist"]
        if not isinstance(items, list) or len(items) > 20:
            raise InputError("Provide at most 20 checklist items.")
        checked = []
        for item in items:
            if not isinstance(item, dict) or set(item) - {"id", "text", "completed"}:
                raise InputError("Invalid checklist item.")
            if type(item.get("completed")) is not bool:
                raise InputError("Checklist completion must be a boolean.")
            checked.append({"id": text(item.get("id"), "Checklist ID", 80), "text": text(item.get("text"), "Checklist text", 160), "completed": item["completed"]})
        if len({item["id"] for item in checked}) != len(checked):
            raise InputError("Checklist IDs must be unique.")
        result["checklist"] = checked
    return result


def origin_of(value):
    uri = urlsplit(value)
    if uri.scheme not in {"http", "https"} or not uri.hostname or uri.username is not None or uri.password is not None or uri.path not in {"", "/"} or uri.query or uri.fragment:
        raise ValueError("Invalid origin")
    port = uri.port
    host = uri.hostname.lower()
    if ":" in host:
        host = f"[{host}]"
    default = 443 if uri.scheme == "https" else 80
    return f"{uri.scheme}://{host}" + (f":{port}" if port is not None and port != default else "")


def create_app(*, store=None, public_origin=None):
    app = Flask(__name__, static_folder=None)
    # The extra byte detects an oversized streamed body without unbounded reads.
    app.config.update(MAX_CONTENT_LENGTH=MAX_BODY_BYTES + 1, PROPAGATE_EXCEPTIONS=False, PROVIDE_AUTOMATIC_OPTIONS=False)
    app.json.ensure_ascii = False
    repository = store if store is not None else TaskStore()
    expected_origin = public_origin if public_origin is not None else os.environ.get("PUBLIC_ORIGIN")

    @app.after_request
    def response_headers(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def assert_origin():
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            raise TaskHttpError(403, "Cross-origin writes are not allowed.")
        origin = request.headers.get("Origin")
        if origin is None:
            return
        try:
            expected = origin_of(expected_origin or request.host_url)
        except (ValueError, TypeError):
            raise TaskHttpError(503, "Check the PUBLIC_ORIGIN server configuration.") from None
        try:
            if origin_of(origin) != expected:
                raise ValueError("Origin mismatch")
        except (ValueError, TypeError):
            raise TaskHttpError(403, "Cross-origin writes are not allowed.") from None

    def read_json():
        if not request.is_json:
            raise TaskHttpError(415, "Send an application/json request body.")
        raw = request.stream.read(MAX_BODY_BYTES + 1)
        if len(raw) > MAX_BODY_BYTES:
            raise TaskHttpError(413, "Request body exceeds 64 KiB.")
        def reject_constant(_value):
            raise ValueError("Invalid JSON constant")
        try:
            return json.loads(raw.decode("utf-8"), parse_constant=reject_constant)
        except (ValueError, UnicodeError, RecursionError):
            raise InputError("The body must contain valid UTF-8 JSON.") from None

    def valid_id(value):
        if not UUID_PATTERN.fullmatch(value):
            raise InputError("Invalid task ID.")
        return value

    @app.get("/healthz")
    def health():
        return jsonify(status="ok", example="python", mode="server-memory")

    @app.get("/readyz")
    def ready():
        return jsonify(status="ready", example="python", mode="server-memory")

    public_files = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"), "/style.css": ("style.css", "text/css")}
    for path, (filename, mime) in public_files.items():
        def serve(filename=filename, mime=mime):
            return send_file(PUBLIC / filename, mimetype=mime)
        app.add_url_rule(path, filename, serve, methods=["GET"], provide_automatic_options=False)

    @app.get("/api/tasks")
    def list_tasks():
        return jsonify(tasks=repository.list())

    @app.post("/api/tasks")
    def create_task():
        assert_origin()
        return jsonify(task=repository.create(parse_input(read_json(), create=True))), 201

    @app.patch("/api/tasks/<task_id>")
    def update_task(task_id):
        assert_origin()
        task = repository.update(valid_id(task_id), parse_input(read_json()))
        if task is None:
            raise TaskHttpError(404, "Task not found.")
        return jsonify(task=task)

    @app.delete("/api/tasks/<task_id>")
    def delete_task(task_id):
        assert_origin()
        if not repository.remove(valid_id(task_id)):
            raise TaskHttpError(404, "Task not found.")
        return "", 204

    @app.errorhandler(InputError)
    def input_error(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(TaskHttpError)
    def task_error(error):
        return jsonify(error=str(error)), error.status

    @app.errorhandler(HTTPException)
    def http_error(error):
        response = error.get_response()
        messages = {404: "Route not found.", 405: "Method not allowed.", 413: "Request body exceeds 64 KiB."}
        response.data = app.json.dumps({"error": messages.get(error.code, "Invalid HTTP request.")})
        response.content_type = "application/json"
        return response

    @app.errorhandler(Exception)
    def unexpected_error(_error):
        return jsonify(error="Service unavailable. Check the server configuration."), 503

    return app


app = create_app()
