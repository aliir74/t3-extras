"""Run with python3 .github/scripts/extras-frontend.test.py. No network required."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

GUARD = Path(__file__).with_name("extras-frontend.py").resolve()
PIN = ".github/extras-upstream"
WEB = "apps/web/src/Chat.tsx"
SERVER = "apps/server/src/main.ts"


class FrontendPolicy(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.name", "Test")
        self.git("config", "user.email", "test@example.org")
        self.git("config", "commit.gpgsign", "false")
        self.git(
            "config",
            "url." + self.root.as_uri() + ".insteadOf",
            "https://github.com/pingdotgg/t3code.git",
        )
        self.write(SERVER)
        self.write(WEB)
        self.old = self.commit()
        self.write(SERVER, "official")
        self.write("native/new.rs")
        self.new = self.commit()
        self.git("checkout", "-q", "-b", "extras", self.old)
        self.write(PIN, self.old + "\n")
        self.write(".github/workflows/extras-frontend.yml")
        self.write("README.md")
        self.write("apps/web/src/extras/README.md")
        self.base = self.commit()

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root).decode().strip()

    def write(self, name, data="original"):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "fixture")
        return self.git("rev-parse", "HEAD")

    def check(self, error=None):
        result = subprocess.run(
            [sys.executable, "-I", GUARD, self.base, self.commit()],
            cwd=self.root,
            check=False,
            capture_output=True,
            text=True,
        )
        output = result.stdout + result.stderr
        if error is None:
            self.assertEqual(result.returncode, 0, output)
        else:
            self.assertNotEqual(result.returncode, 0, output)
            self.assertIn(error, output)

    def test_existing_guides_accept_text_edits(self):
        self.write("README.md", "Setup")
        self.write("apps/web/src/extras/README.md", "Switches")
        self.check()

    def test_guides_cannot_be_removed_or_replaced(self):
        for name in ("README.md", "apps/web/src/extras/README.md"):
            path = self.root / name
            with self.subTest(name=name):
                path.unlink()
                self.check(name)
                path.symlink_to("other")
                self.check(name)
                self.git("reset", "--hard", self.base)
                path.chmod(0o755)
                self.check(name)
                self.git("reset", "--hard", self.base)

    def test_web_rename_add_delete(self):
        self.git("mv", WEB, "apps/web/src/$thread.browser.test.tsx")
        self.write("apps/web/src/i18n/translations/pt-BR.json")
        self.write("apps/web/src/extras/theme.css")
        self.check()

    def test_mixed_and_boundary_paths(self):
        self.write(WEB, "frontend")
        for path in (
            SERVER,
            "apps/desktop/main.ts",
            "apps/mobile/App.tsx",
            "native/a.rs",
            "packages/shared/a.ts",
            "pnpm-lock.yaml",
            "docs/README.md",
            "apps/web/src/README.md",
            "apps/web/src/extras/other.md",
            "apps/web/package.json",
            "apps/web/vite.config.ts",
            "apps/web/src/package.json",
            "apps/web/src/branding.logic.ts",
            "apps/web/src/pierre-icons.ts",
            "apps/web/src/components/composerInlineChip.ts",
            "apps/web/src/node_modules/x/index.ts",
            "apps/web/src/a/vite.config.ts",
            "apps/web/src/.hidden.ts",
            "apps/web/src2/f.ts",
            "apps/web/src/x\n.ts",
            "apps/web/src/x\\y.ts",
            ".github/workflows/extras-frontend.yml",
            ".github/scripts/extras-frontend.py",
        ):
            with self.subTest(path=path):
                self.write(path, "custom")
                self.check(repr(path.encode()))
                self.git("reset", "--hard", self.base)
                self.write(WEB, "frontend")

    def test_pure_backend_and_guard_changes(self):
        self.write(SERVER, "custom")
        self.check(SERVER)
        self.git("reset", "--hard", self.base)
        self.write(".github/workflows/extras-frontend.yml", "disabled")
        self.check(".github/workflows/extras-frontend.yml")

    def test_both_rename_directions_and_deletion(self):
        for source, dest in (
            (WEB, "apps/server/page.tsx"),
            (SERVER, "apps/web/src/new.ts"),
        ):
            self.git("mv", source, dest)
            self.check("apps/server/")
            self.git("reset", "--hard", self.base)
        self.git("rm", SERVER)
        self.check(SERVER)

    def test_file_modes(self):
        path = self.root / WEB
        path.unlink()
        path.symlink_to("../../server/src/main.ts")
        self.check(WEB)
        self.git("reset", "--hard", self.base)
        path.chmod(0o755)
        self.check(WEB)
        self.git(
            "update-index",
            "--add",
            "--cacheinfo",
            "160000",
            self.old,
            "apps/web/src/sub.ts",
        )
        (self.root / "apps/web/src/sub.ts").mkdir()
        self.check("sub.ts")

    def test_sync_requires_complete_official_tree(self):
        self.write(PIN, self.new + "\n")
        self.write(SERVER, "official")
        self.check("native/new.rs")
        self.write("native/new.rs")
        self.write(WEB, "frontend")
        self.check()
        self.write(SERVER, "custom")
        self.check(SERVER)

    def test_fork_commit_is_not_upstream(self):
        self.write(SERVER, "custom")
        self.write(PIN, self.commit() + "\n")
        self.check("must advance")


if __name__ == "__main__":
    unittest.main()
