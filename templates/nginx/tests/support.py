"""Start an isolated production container unless BASE_URL selects a live site."""
import os
import email
import tempfile
from pathlib import Path
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def fetch(base, path, method="GET"):
    try:
        with urlopen(Request(base + path, method=method), timeout=5) as response:
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()
    except URLError:
        # macOS system curl can use the OS trust store when Python's CA bundle
        # differs. TLS certificate/hostname verification remains enabled.
        with tempfile.NamedTemporaryFile() as headers_file:
            result = subprocess.run([
                "curl", "--silent", "--show-error", "--max-time", "5",
                "--head" if method == "HEAD" else "--request", *([] if method == "HEAD" else [method]),
                "--dump-header", headers_file.name, "--write-out", "\n%{http_code}", base + path,
            ], capture_output=True, timeout=7)
            if result.returncode:
                raise OSError(result.stderr.decode(errors="replace"))
            body, status = result.stdout.rsplit(b"\n", 1)
            blocks = Path(headers_file.name).read_bytes().strip().split(b"\r\n\r\n")
            header_lines = blocks[-1].split(b"\r\n", 1)[1]
            headers = email.message_from_bytes(header_lines)
            return int(status), headers, b"" if method == "HEAD" else body


class Site:
    def __init__(self):
        self.container = None
        self.url = os.environ.get("BASE_URL", "").rstrip("/")
        self.image = os.environ.get("IMAGE", "example-nginx")
        try:
            if not self.url:
                self.container = subprocess.check_output([
                    "docker", "run", "--detach", "--rm", "--publish", "127.0.0.1::8080",
                    "--env", "PORT=8080", self.image,
                ], text=True).strip()
                port = subprocess.check_output(["docker", "port", self.container, "8080/tcp"], text=True).strip().rsplit(":", 1)[1]
                self.url = "http://127.0.0.1:" + port
            deadline = time.monotonic() + 30
            while True:
                try:
                    if fetch(self.url, "/readyz")[0] == 200:
                        break
                except (URLError, OSError):
                    pass
                if time.monotonic() > deadline:
                    raise RuntimeError("Nginx did not become ready: " + self.url)
                time.sleep(0.1)
        except Exception:
            self.close()
            raise

    def close(self):
        if self.container:
            subprocess.run(["docker", "stop", self.container], capture_output=True, check=True, timeout=15)
            self.container = None
