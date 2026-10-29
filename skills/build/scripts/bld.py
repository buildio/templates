#!/usr/bin/env python3
"""Run the official Build CLI using a native executable or a cached Docker fallback."""
from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
from pathlib import Path
import platform
import re
import shutil
import ssl
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
import zipfile

RELEASE_API = "https://api.github.com/repos/buildio/cli/releases/"
DOCKER_IMAGE = "alpine:3.22"
MAX_DOWNLOAD = 100 * 1024 * 1024


class BootstrapError(RuntimeError):
    pass


def cache_root() -> Path:
    override = os.environ.get("BUILD_SKILL_CACHE")
    if override:
        return Path(override).expanduser().resolve() / "cli"
    base = Path(os.environ.get("XDG_CACHE_HOME", str(Path.home() / ".cache")))
    return base.expanduser().resolve() / "build-skill" / "cli"


def host_platform() -> tuple[str, str]:
    system = {"Darwin": "darwin", "Linux": "linux", "Windows": "windows"}.get(platform.system())
    arch = {"arm64": "arm64", "aarch64": "arm64", "x86_64": "amd64", "amd64": "amd64"}.get(platform.machine().lower())
    if not system or not arch:
        raise BootstrapError("Unsupported platform. Install the official Build CLI and set BLD_BIN to its executable path.")
    return system, arch


def tls_context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    # Python.org macOS installs can lack their optional certifi setup. Add only
    # existing OS trust bundles, retaining certificate and hostname verification.
    for filename in ["/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt", "/etc/pki/tls/certs/ca-bundle.crt"]:
        if Path(filename).is_file():
            context.load_verify_locations(filename)
    return context


def fetch(url: str, limit: int = MAX_DOWNLOAD) -> bytes:
    if not url.startswith("https://"):
        raise BootstrapError("CLI downloads must use HTTPS.")
    request = urllib.request.Request(url, headers={"User-Agent": "build-skill-bootstrap", "Accept": "application/vnd.github+json"})
    try:
        with urllib.request.urlopen(request, context=tls_context(), timeout=45) as response:
            if not response.url.startswith("https://"):
                raise BootstrapError("CLI download redirected outside HTTPS.")
            data = response.read(limit + 1)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise BootstrapError("Unable to download the official Build CLI over verified HTTPS. Check network access and OS CA certificates, or install bld and set BLD_BIN.") from exc
    if len(data) > limit:
        raise BootstrapError("CLI download exceeds the size limit.")
    return data


def release_metadata() -> dict:
    requested = os.environ.get("BUILD_CLI_VERSION")
    if requested:
        if not re.fullmatch(r"v?[0-9][A-Za-z0-9._-]*", requested):
            raise BootstrapError("BUILD_CLI_VERSION must be a release tag such as v1.1.147.")
        endpoint = "tags/" + (requested if requested.startswith("v") else "v" + requested)
    else:
        endpoint = "latest"
    try:
        value = json.loads(fetch(RELEASE_API + endpoint, 2 * 1024 * 1024))
        if not isinstance(value, dict) or not isinstance(value.get("assets"), list):
            raise ValueError("Missing assets")
        if not re.fullmatch(r"v?[0-9][A-Za-z0-9._-]*", value.get("tag_name", "")):
            raise ValueError("Invalid release tag")
        return value
    except (ValueError, TypeError) as exc:
        raise BootstrapError("The official release metadata is invalid.") from exc


def extract_binary(data: bytes, archive_name: str, executable: str) -> bytes:
    if archive_name.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            for member in archive.infolist():
                basename = Path(member.filename).name
                if basename == ".DS_Store":
                    continue
                if basename == executable and not member.is_dir():
                    mode = member.external_attr >> 16
                    if stat.S_IFMT(mode) == stat.S_IFLNK:
                        continue
                    if member.file_size > MAX_DOWNLOAD:
                        raise BootstrapError("Extracted CLI exceeds the size limit.")
                    return archive.read(member)
    elif archive_name.endswith(".tar.gz"):
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
            for member in archive:
                basename = Path(member.name).name
                if basename == ".DS_Store":
                    continue
                if basename == executable and member.isfile():
                    if member.size > MAX_DOWNLOAD:
                        raise BootstrapError("Extracted CLI exceeds the size limit.")
                    stream = archive.extractfile(member)
                    if stream is not None:
                        return stream.read(MAX_DOWNLOAD + 1)
    raise BootstrapError("The release archive contains no regular Build CLI executable.")


def install_binary(release: dict, system: str, arch: str, cache: Path) -> Path:
    executable = "bld.exe" if system == "windows" else "bld"
    target = cache / release["tag_name"] / f"{system}-{arch}" / executable
    if target.is_file():
        return target
    names = [f"bld-{system}-{arch}.zip", f"bld-{system}-{arch}.tar.gz"]
    asset = next((asset for name in names for asset in release["assets"] if isinstance(asset, dict) and asset.get("name") == name), None)
    if not asset:
        raise BootstrapError(f"No official CLI archive is available for {system}-{arch}; install bld and set BLD_BIN.")
    url = asset.get("browser_download_url", "")
    if not url.startswith("https://github.com/buildio/cli/releases/download/"):
        raise BootstrapError("Release asset is outside the official Build CLI repository.")
    data = fetch(url)
    digest = asset.get("digest")
    if digest:
        if not isinstance(digest, str) or not digest.startswith("sha256:"):
            raise BootstrapError("Unsupported release digest algorithm.")
        if not hmac.compare_digest(hashlib.sha256(data).hexdigest(), digest.removeprefix("sha256:")):
            raise BootstrapError("Official CLI archive checksum verification failed.")
    try:
        binary = extract_binary(data, asset["name"], executable)
    except (zipfile.BadZipFile, tarfile.TarError, EOFError) as exc:
        raise BootstrapError("The official CLI archive could not be opened.") from exc
    if not binary or len(binary) > MAX_DOWNLOAD:
        raise BootstrapError("The extracted CLI executable is invalid.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="install-", dir=target.parent) as staging:
        staged = Path(staging) / executable
        staged.write_bytes(binary)
        staged.chmod(0o755)
        staged.replace(target)
    return target


def docker_command(binary: Path, cwd: Path | None = None) -> list[str]:
    docker = shutil.which("docker")
    if not docker:
        raise BootstrapError("Native bld could not run. Start/install Docker Desktop for the Linux CLI fallback, or set BLD_BIN to a working native CLI.")
    cwd = (cwd or Path.cwd()).resolve()
    if any("," in str(p) for p in [binary, cwd, Path.home()]):
        raise BootstrapError("Docker CLI fallback needs cache, home, and working paths without commas.")
    command = [docker, "run", "--rm", "-i", "--mount", f"type=bind,source={binary},target=/usr/local/bin/bld,readonly"]
    for filename in [".netrc", "_netrc"]:
        credential_file = Path.home() / filename
        if credential_file.is_file():
            command += ["--mount", f"type=bind,source={credential_file},target=/root/.netrc,readonly"]
            break
    command += ["--mount", f"type=bind,source={cwd},target=/workspace", "--workdir", "/workspace", DOCKER_IMAGE, "bld"]
    return command


def command_for(selection: dict, cwd: Path | None = None) -> list[str]:
    binary = Path(selection["binary"])
    return docker_command(binary, cwd) if selection["runtime"] == "docker" else [str(binary)]


def probe(command: list[str]) -> str | None:
    try:
        result = subprocess.run(command + ["--version"], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=30)
        output = result.stdout.strip()
        return output if result.returncode == 0 and "Build" in output and "CLI" in output else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def select_runtime(cwd: Path | None = None) -> tuple[list[str], dict]:
    explicit = os.environ.get("BLD_BIN")
    if explicit:
        path = Path(explicit).expanduser().resolve()
        version = probe([str(path)])
        if not version:
            raise BootstrapError("BLD_BIN does not identify a working Build CLI executable.")
        selection = {"runtime": "native", "binary": str(path), "version": version}
        return [str(path)], selection
    requested = os.environ.get("BUILD_CLI_VERSION", "").removeprefix("v")
    found = shutil.which("bld")
    if found and Path(found).resolve() != Path(__file__).resolve():
        version = probe([found])
        if version and (not requested or requested in version.split()):
            selection = {"runtime": "native", "binary": str(Path(found).resolve()), "version": version}
            return [found], selection
    cache = cache_root()
    manifest = cache / "runtime.json"
    try:
        selection = json.loads(manifest.read_text())
        pin_matches = not requested or requested in selection.get("version", "").split()
        if pin_matches and selection["runtime"] in ["native", "docker"] and Path(selection["binary"]).is_file():
            command = command_for(selection, cwd)
            version = probe(command)
            if version:
                selection["version"] = version
                return command, selection
    except (OSError, ValueError, KeyError, TypeError, AttributeError, BootstrapError):
        pass
    system, arch = host_platform()
    release = release_metadata()
    native = install_binary(release, system, arch, cache)
    selection = {"runtime": "native", "binary": str(native)}
    command = [str(native)]
    version = probe(command)
    if not version:
        linux = install_binary(release, "linux", arch, cache)
        selection = {"runtime": "docker", "binary": str(linux)}
        command = docker_command(linux, cwd)
        version = probe(command)
        if not version:
            raise BootstrapError("Neither the native nor Docker Build CLI started. Check the Docker daemon, or install a working CLI and set BLD_BIN.")
    selection["version"] = version
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", prefix="runtime-", dir=cache, delete=False) as stream:
        temporary = Path(stream.name)
        json.dump(selection, stream, indent=2)
        stream.write("\n")
    temporary.replace(manifest)
    return command, selection


def cli_command(cwd: Path | None = None) -> list[str]:
    """Return executable argv for the CLI, with Docker's workspace set to cwd."""
    return select_runtime(cwd)[0]


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args == ["--help-wrapper"]:
        print("Usage: python3 bld.py [--bootstrap | --command-json | BUILD_CLI_ARGUMENTS...]\n"
              "Overrides: BLD_BIN executable, BUILD_CLI_VERSION release tag, BUILD_SKILL_CACHE cache root.\n"
              "Other arguments, including --help, pass to the official CLI. Docker mounts existing login read-only.")
        return 0
    try:
        command, selection = select_runtime()
        if args == ["--bootstrap"]:
            print(json.dumps({"runtime": selection["runtime"], "version": selection["version"]}))
            return 0
        if args == ["--command-json"]:
            print(json.dumps(command))
            return 0
        if selection["runtime"] == "docker" and args and args[0] in ["login", "logout", "oidc-login"] and not any(arg in ["--help", "-h"] for arg in args):
            raise BootstrapError("The Docker fallback mounts existing login read-only. Authenticate with a working native bld login first, then retry whoami through this helper; Docker login would not persist credentials safely.")
        return subprocess.run(command + args).returncode
    except BootstrapError as exc:
        print("Build CLI setup: " + str(exc), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
    except OSError as exc:
        print("Build CLI could not start: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
