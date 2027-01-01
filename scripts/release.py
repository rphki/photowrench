"""Release and Pages checks for GitHub-hosted Ubuntu runners (Python 3.11+)."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tomllib
from urllib.parse import quote

ENV = os.environ
VERSION = r"\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?"
PACKAGES = {"Linux": [".deb"], "macOS": [".dmg"], "Windows": [".exe"]}
# Same installers under names without the version, for links to releases/latest/download/<name>.
FIXED_NAMES = {".deb": "PhotoWrench-linux.deb", ".dmg": "PhotoWrench-mac.dmg",
               ".exe": "PhotoWrench-windows-setup.exe"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def api(path, method="GET", data=None):
    cmd = ["gh", "api", "repos/" + ENV["GITHUB_REPOSITORY"] + "/" + path, "--method", method]
    if data is not None:
        cmd.extend(["--input", "-"])
    out = subprocess.check_output(cmd, input=json.dumps(data).encode() if data is not None else None)
    return json.loads(out) if out else None


def output(key, value):
    print(f"{key}={value}")
    with open(ENV["GITHUB_OUTPUT"], "a") as out:
        print(f"{key}={value}", file=out)


def validate_version(root, tag=None):
    version = tomllib.loads((root / "Cargo.toml").read_text())["workspace"]["package"]["version"]
    require(re.fullmatch(VERSION, version), "Expected a release version")
    for path in ["package.json", "src-tauri/tauri.conf.json"]:
        require(json.loads((root / path).read_text())["version"] == version, f"Version mismatch in {path}")
    require(tag is None or tag == "v" + version, "Version tag differs from workspace version")
    return "v" + version


def tag_commit(tag):
    require(re.fullmatch("v" + VERSION, tag), "Invalid release tag")
    refs = api("git/matching-refs/tags/" + tag)
    obj = next((r["object"] for r in refs if r["ref"] == "refs/tags/" + tag), None)
    if not obj:
        return None
    while obj["type"] == "tag":
        obj = api("git/tags/" + obj["sha"])["object"]
    require(obj["type"] == "commit", "Tag must resolve to a commit")
    return obj["sha"]


def preflight():
    sha = ENV["GITHUB_SHA"]
    require(subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() == sha,
            "Checkout differs from requested commit")
    tagged = ENV["GITHUB_REF_TYPE"] == "tag"
    tag = validate_version(Path("."), ENV["GITHUB_REF_NAME"] if tagged else None)
    current = tag_commit(tag)
    require(current == sha or (not tagged and current is None), "Missing or conflicting tag")
    # Repeat with write access in the final job, where unpublished drafts are visible.
    page = 1
    while True:
        releases = api(f"releases?per_page=100&page={page}")
        require(all(r["tag_name"] != tag for r in releases), f"Inspect the existing release or draft for {tag}")
        if len(releases) < 100:
            break
        page += 1
    print(f"Release {tag} at {sha}")
    return tag


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def site_digest(root):
    require((root / "index.html").stat().st_size and any(p.stat().st_size for p in root.rglob("*.wasm")),
            "Missing web entry point or WASM")
    files = {p.relative_to(root).as_posix(): digest(p) for p in sorted(root.rglob("*")) if p.is_file()}
    return hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()


def collect(root, tag, sha):
    prefix = "release-" + sha + "-"
    assets = []
    for system, suffixes in PACKAGES.items():
        for suffix in suffixes:
            files = list((root / (prefix + system)).rglob("*" + suffix))
            require(len(files) == 1, f"Expected exactly one {system} {suffix}")
            path = files[0]
            require(path.stat().st_size and re.search(r"_" + re.escape(tag[1:]) + r"_", path.name) and
                    re.fullmatch(r"[a-zA-Z0-9._-]+", path.name), f"Invalid package {path}")
            assets.append(path)
    return assets, site_digest(root / (prefix + "web"))


def with_fixed_names(packages):
    fixed = Path("fixed")
    fixed.mkdir(exist_ok=True)
    return packages + [Path(shutil.copyfile(p, fixed / FIXED_NAMES[p.suffix])) for p in packages]


def upload(release_id, path):
    url = (f"https://uploads.github.com/repos/{ENV['GITHUB_REPOSITORY']}/releases/"
           f"{release_id}/assets?name={quote(path.name)}")
    # Send the token via stdin rather than exposing it in the command line.
    subprocess.run(["curl", "--fail-with-body", "--silent", "--show-error", "--header", "@-",
                    "--header", "Content-Type: application/octet-stream", "--data-binary",
                    "@" + str(path), url], input=f"Authorization: Bearer {ENV['GH_TOKEN']}\n",
                   text=True, check=True, stdout=subprocess.DEVNULL)


def gate():
    results = json.loads(ENV["RESULTS"])
    require(results.get("frontend") == ENV["GITHUB_SHA"], "Missing frontend build for this revision")
    ids = [results.get(name) for name in ("linux", "macos", "windows", "web")]
    require(all(i and i.isdecimal() for i in ids) and len(set(ids)) == 4,
            "Expected four distinct successful artifact uploads")


def draft():
    tag = preflight()
    sha = ENV["GITHUB_SHA"]
    packages, web_hash = collect(Path("dist"), tag, sha)
    packages = with_fixed_names(packages)
    expected = {p.name: (p.stat().st_size, "sha256:" + digest(p)) for p in packages}
    run = ENV["GITHUB_RUN_ID"]
    release = api("releases", "POST", {
        "tag_name": tag, "target_commitish": sha, "draft": True,
        "name": f"INCOMPLETE {tag} (run {run})", "body": "Uploads in progress. Do not publish.",
    })
    endpoint = "releases/" + str(release["id"])
    print("Draft under construction", release["html_url"], flush=True)
    try:
        for path in packages:
            upload(release["id"], path)
        current = api(endpoint)
        require(current["draft"] and current["tag_name"] == tag, "Draft changed during upload")
        actual = {a["name"]: (a["size"], a["digest"]) for a in current["assets"] if a["state"] == "uploaded"}
        require(len(current["assets"]) == len(expected) and actual == expected, "Uploaded assets differ")
        latest = tag_commit(tag)
        require(latest == sha or (ENV["GITHUB_REF_TYPE"] != "tag" and latest is None),
                "Tag changed during upload")
        proof = f"<!-- photowrench {tag} {sha} {run} {web_hash} -->"
        print("Release verification record:", proof, flush=True)
        # Always send the tag: without it GitHub replaces the tag of a draft with "untagged-...".
        api(endpoint, "PATCH", {
            "tag_name": tag, "target_commitish": sha,
            # scripts/sign-windows.sh removes the first word.
            "name": "UNSIGNED PhotoWrench " + tag[1:],
            "body": "macOS universal DMG, Windows installer (NSIS), Linux deb.\n"
                    "See README for installation.\n\n" + proof,
        })
        require(api(endpoint)["tag_name"] == tag, "Draft lost its version tag")
    except Exception:
        print("Upload failed. Inspect draft", release["html_url"], file=sys.stderr)
        current = api(endpoint)
        if current["draft"] and current["name"] == release["name"] and current["tag_name"] == tag:
            api(endpoint, "DELETE")
            print("Removed incomplete draft", release["id"])
        raise
    print("Ready for review", release["html_url"])


def release_source(tag, published_sha):
    sha = tag_commit(tag)
    require(sha and (not published_sha or published_sha == sha), "Missing or moved release tag")
    release = api("releases/tags/" + tag)
    require(not release["draft"] and release["published_at"], "Expected a published release")
    if published_sha:
        validate_order(release["published_at"])
    matches = re.findall(r"<!-- photowrench (\S+) ([a-f0-9]{40}) (\d+) ([a-f0-9]{64}) -->",
                         release["body"] or "")
    require(len(matches) == 1 and matches[0][:2] == (tag, sha), "Missing or conflicting release evidence")
    _, _, run_id, web_hash = matches[0]
    run = api("actions/runs/" + run_id)
    require(run["path"] == ".github/workflows/release.yml" and run["head_sha"] == sha
            and run["conclusion"] == "success" and run["event"] in ("push", "workflow_dispatch"),
            "Missing successful release run for this revision")
    if not published_sha:
        return sha, False
    name = "release-" + sha + "-web"
    artifacts = api(f"actions/runs/{run_id}/artifacts?name={name}")["artifacts"]
    available = [a for a in artifacts if not a["expired"] and a["name"] == name]
    require(len(available) <= 1, "Ambiguous web artifact")
    if available:
        subprocess.run(["gh", "run", "download", run_id, "--name", name, "--dir", "build-web"], check=True)
        require(site_digest(Path("build-web")) == web_hash, "Release site content mismatch")
    return sha, bool(available)


def validate_order(published_at=None):
    # A delayed publication or a retry of an old workflow must not undo a later
    # successful deployment. An intentional rollback uses a fresh manual request.
    history = api("actions/workflows/web.yml/runs?event=workflow_dispatch&status=success&per_page=1")
    for previous in history["workflow_runs"]:
        require(previous["run_number"] < int(ENV["GITHUB_RUN_NUMBER"]) and
                (not published_at or previous["created_at"] <= published_at),
                "A newer deployment succeeded. Start a fresh manual rollback if intended.")


def pages():
    require(ENV["GITHUB_REF"] == "refs/heads/main", "Run Deploy web on main")
    tag = ENV.get("RELEASE_TAG")
    published_sha = ENV.get("PUBLISHED_SHA")
    if not published_sha:
        validate_order()
    if tag:
        sha, restored = release_source(tag, published_sha)
    else:
        require(not published_sha, "Publication requires a release tag")
        sha, restored = ENV["GITHUB_SHA"], False
    output("sha", sha)
    output("restored", str(restored).lower())


if __name__ == "__main__":
    {"preflight": preflight, "gate": gate, "draft": draft, "pages": pages}[sys.argv[1]]()
