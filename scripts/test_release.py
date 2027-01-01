"""Offline release fixtures. Never dispatch jobs or contact GitHub."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import release as r

SHA = "a" * 40
OTHER = "b" * 40
TAG = "v1.2.3"
ROOT = Path(__file__).resolve().parents[1]


class DeclarationTest(unittest.TestCase):
    def test_stale_wasm_declarations(self):
        # Exercise the exact final commands from the composite action without compiling WASM.
        action = (ROOT / ".github/actions/build-web/action.yml").read_text()
        commands = [line.strip() for line in action.splitlines()
                    if "src/lib/wasm/photowrench_wasm.d.ts" in line]
        self.assertEqual(len(commands), 3)
        with tempfile.TemporaryDirectory() as work:
            env = {"PATH": os.environ["PATH"], "HOME": work, "GIT_CONFIG_NOSYSTEM": "1"}

            def run(*cmd):
                return subprocess.run(cmd, env=env, cwd=work, capture_output=True).returncode

            path = Path(work) / "src/lib/wasm/photowrench_wasm.d.ts"
            path.parent.mkdir(parents=True)
            path.write_text("export const value: number;")
            self.assertEqual(run("git", "init"), 0)
            self.assertEqual(run("git", "add", "."), 0)
            self.assertEqual(run("git", "-c", "user.name=Test", "-c", "user.email=test@example.org",
                                 "commit", "-m", "Declarations"), 0)
            self.assertEqual(run("bash", "-ec", "\n".join(commands)), 0)
            path.write_text("export const value: string;")
            self.assertNotEqual(run("bash", "-ec", "\n".join(commands)), 0)


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(work.name)
        env = dict(GITHUB_SHA=SHA, GITHUB_REF_TYPE="branch", GITHUB_REF_NAME="main",
                   GITHUB_REF="refs/heads/main", GITHUB_RUN_ID="17", GITHUB_RUN_NUMBER="20",
                   GITHUB_OUTPUT="out")
        self.enterContext(patch.dict(r.ENV, env, clear=True))
        self.enterContext(patch.object(r.subprocess, "check_output", return_value=SHA + "\n"))
        self.download = self.enterContext(patch.object(r.subprocess, "run"))
        self.enterContext(patch.object(r, "api", side_effect=self.api))
        self.enterContext(patch.object(r, "upload", side_effect=self.upload))
        self.ref = None
        self.record = None
        self.history = []
        self.new = 0
        self.expired = False
        self.run_sha = SHA
        self.prefix = "dist/release-" + SHA + "-"
        for file in ("package.json", "src-tauri/tauri.conf.json"):
            self.write(file, '{"version":"1.2.3"}')
        self.write("Cargo.toml", '[workspace.package]\nversion = "1.2.3"')
        for os_name, types in r.PACKAGES.items():
            for ext in types:
                self.write(self.prefix + os_name + "/PhotoWrench_1.2.3_x64" + ext, "data" + ext)
        self.site = self.prefix + "web"
        self.write(self.site + "/index.html")
        self.write(self.site + "/assets/core.wasm")

    def write(self, name, text="data"):
        path = Path(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def upload(self, release_id, path):
        self.assertEqual(release_id, 42)
        self.record["assets"].append(dict(name=path.name, size=path.stat().st_size,
                                           state="uploaded", digest="sha256:" + r.digest(path)))

    def api(self, path, method="GET", data=None):
        if path.startswith("git/matching-refs/"):
            return [dict(ref="refs/tags/" + TAG, object=dict(type="commit", sha=self.ref))] if self.ref else []
        if path.startswith("releases?"):
            return [self.record] if self.record else []
        if path == "releases" and method == "POST":
            self.assertTrue(data["draft"])
            self.assertEqual(data["target_commitish"], SHA)
            self.new += 1
            self.record = dict(data, id=42, html_url="fixture", assets=[])
            return self.record.copy()
        if path in ("releases/42", "releases/tags/" + TAG):
            if method == "DELETE":
                self.record = None
            if method == "PATCH":
                # GitHub drops the tag of a draft when an update leaves it out.
                self.record.update({"tag_name": "untagged-fixture", **data})
            return self.record
        if path == "actions/runs/17":
            return dict(path=".github/workflows/release.yml", conclusion="success",
                        event="push", head_sha=self.run_sha)
        if path.startswith("actions/runs/17/artifacts?"):
            return dict(artifacts=[dict(name="release-" + SHA + "-web", expired=self.expired)])
        if path.startswith("actions/workflows/web.yml/runs?"):
            return dict(workflow_runs=self.history)
        self.fail((path, method))

    def publish(self):
        r.draft()
        self.ref = SHA
        self.record.update(draft=False, published_at="2026-01-01T10:00:00Z")
        r.ENV.update(GITHUB_SHA=OTHER, RELEASE_TAG=TAG, PUBLISHED_SHA=SHA)

    def test_manual_and_tag_conflicts(self):
        self.assertEqual(r.preflight(), TAG)
        self.ref = OTHER
        with self.assertRaises(ValueError):
            r.preflight()
        self.ref = SHA
        r.ENV.update(GITHUB_REF_TYPE="tag", GITHUB_REF_NAME=TAG)
        self.assertEqual(r.preflight(), TAG)
        r.ENV["GITHUB_REF_NAME"] = "v1.2.4"
        with self.assertRaises(ValueError):
            r.preflight()
        r.ENV["GITHUB_REF_NAME"] = TAG
        self.write("package.json", '{"version":"2.0.0"}')
        with self.assertRaises(ValueError):
            r.draft()
        self.assertEqual(self.new, 0)

    def test_finished_draft_keeps_tag_and_target(self):
        r.draft()
        self.assertEqual((self.record["tag_name"], self.record["target_commitish"]), (TAG, SHA))

    def test_gate_requires_all_receipts(self):
        receipts = dict(frontend=SHA, linux="1", macos="2", windows="3", web="4")
        r.ENV["RESULTS"] = json.dumps(receipts)
        r.gate()
        for key in receipts:
            for failure in ("", "skipped", "failure", "cancelled", OTHER):
                with self.subTest(key=key, failure=failure), self.assertRaises(ValueError):
                    r.ENV["RESULTS"] = json.dumps({**receipts, key: failure})
                    r.gate()

    def test_stale_or_missing_packages(self):
        for system in (*r.PACKAGES, "web"):
            path = Path(self.prefix + system)
            path.rename("stale")
            with self.assertRaises((ValueError, FileNotFoundError)):
                r.draft()
            Path("stale").rename(path)
        self.assertEqual(self.new, 0)

    def test_wrong_package_version(self):
        old = next(Path(self.prefix + "Linux").glob("*.deb"))
        old.rename(old.with_name("PhotoWrench_1.2.30_amd64.deb"))
        with self.assertRaisesRegex(ValueError, "Invalid package"):
            r.draft()
        self.assertEqual(self.new, 0)

    def test_incomplete_upload_does_not_remove_another_draft(self):
        def changed(*args):
            self.record["name"] = "Under review"
            raise OSError("interrupted")

        with patch.object(r, "upload", side_effect=changed), self.assertRaises(OSError):
            r.draft()
        self.assertEqual(self.record["name"], "Under review")

    def test_complete_draft_and_duplicate(self):
        r.draft()
        digests = {a["name"]: a["digest"] for a in self.record["assets"]}
        self.assertEqual(len(digests), 6)
        for suffix, name in r.FIXED_NAMES.items():
            self.assertEqual(digests[name], digests["PhotoWrench_1.2.3_x64" + suffix])
        self.assertEqual(self.record["name"], "UNSIGNED PhotoWrench 1.2.3")
        with self.assertRaises(ValueError):
            r.draft()
        self.assertEqual(self.new, 1)
        self.download.assert_not_called()

    def test_interrupted_and_incomplete_upload(self):
        for error in (OSError("interrupted"), None):
            with patch.object(r, "upload", side_effect=error):
                with self.assertRaises((ValueError, OSError)):
                    r.draft()
                self.assertIsNone(self.record)

    def test_publication_restores_exact_site_even_after_main_advances(self):
        self.publish()
        self.download.side_effect = lambda *a, **k: shutil.copytree(self.site, "build-web")
        r.pages()
        self.assertIn("sha=" + SHA + "\nrestored=true", Path("out").read_text())

    def test_expired_site_rebuild_and_bad_evidence(self):
        self.publish()
        self.expired = True
        self.assertEqual(r.release_source(TAG, SHA), (SHA, False))
        self.download.assert_not_called()
        self.run_sha = OTHER
        with self.assertRaises(ValueError):
            r.pages()
        self.run_sha = SHA
        self.record["body"] = ""
        with self.assertRaises(ValueError):
            r.pages()

    def test_corrupt_site_and_moved_tag(self):
        self.publish()
        self.write(self.site + "/index.html", "different")
        shutil.copytree(self.site, "build-web")
        with self.assertRaisesRegex(ValueError, "content mismatch"):
            r.pages()
        self.ref = OTHER
        with self.assertRaisesRegex(ValueError, "moved"):
            r.pages()

    def test_manual_main_retry_rollback_and_stale_requests(self):
        r.pages()
        self.assertIn("sha=" + SHA + "\nrestored=false", Path("out").read_text())
        self.assertEqual(self.new, 0)
        self.publish()
        self.history = [dict(run_number=19, created_at="2026-01-02T00:00:00Z")]
        with self.assertRaisesRegex(ValueError, "newer"):
            r.pages()
        r.ENV.pop("PUBLISHED_SHA")
        r.pages()
        self.assertTrue(Path("out").read_text().endswith("sha=" + SHA + "\nrestored=false\n"))
        self.history[0]["run_number"] = 21
        with self.assertRaisesRegex(ValueError, "newer"):
            r.pages()
        self.assertFalse(self.record["draft"])
        self.assertEqual(self.new, 1)

    def test_triggers_and_permissions(self):
        text = (ROOT / ".github/workflows/release.yml").read_text()
        self.assertIn("needs.verify.result == 'success'", text)
        self.assertIn("needs.dependencies.result == 'success'", text)
        self.assertIn("needs.codeql.result == 'success'", text)
        # Publishing a draft creates its tag, which must not start another release.
        self.assertNotIn("tags:", text)
        self.assertEqual(text.count("if: needs.version.outputs.release == 'true'"), 3)
        self.assertEqual(text.count("contents: write"), 1)
        for option in ("linux", "macos", "windows", "web", "build", "package"):
            self.assertIn(f"      {option}: true", text)
        web = (ROOT / ".github/workflows/web.yml").read_text()
        self.assertIn("types: [published]", web)
        self.assertIn("needs: build", web)
        self.assertNotIn("contents: write", web)
        self.assertIn("git diff --exit-code HEAD -- src/lib/wasm/photowrench_wasm.d.ts",
                      (ROOT / ".github/actions/build-web/action.yml").read_text())
