"""Compare Git objects only. Never check out or execute the proposed tree."""

import re
import subprocess
import sys

PIN = b".github/extras-upstream"
GUIDES = {b"README.md", b"apps/web/src/extras/README.md"}
GUARD = {
    b".github/workflows/extras-frontend.yml",
    b".github/scripts/extras-frontend.py",
    b".github/scripts/extras-frontend.test.py",
}
UPSTREAM = "https://github.com/pingdotgg/t3code.git"
FILE = b"100644"
# Vite imports branding during the build. Mobile generators read the other two.
BUILD_INPUTS = {
    b"apps/web/src/branding.logic.ts",
    b"apps/web/src/pierre-icons.ts",
    b"apps/web/src/components/composerinlinechip.ts",
}
SOURCE = re.compile(
    rb"apps/web/src/(?:[\w$-]+(?:\.[\w$-]+)*/)*"
    rb"[\w$-]+(?:\.[\w$-]+)*\.(?:tsx?|css|html|svg|png|glb|mp3)"
)
TRANSLATION = re.compile(
    rb"apps/web/src/i18n/translations/[a-z]{2}(?:-[A-Z]{2})?\.json"
)


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])


def tree(commit):
    entries = {}
    for record in git("ls-tree", "-rz", commit).split(b"\0"):
        if record:
            meta, path = record.split(b"\t", 1)
            mode, _, oid = meta.split()
            entries[path] = (mode, oid)
    return entries


def upstream_pin(entries):
    if PIN not in entries or entries[PIN][0] != FILE:
        sys.exit("Missing regular .github/extras-upstream file")
    oid = entries[PIN][1]
    if int(git("cat-file", "-s", oid)) != 41:
        sys.exit("Expected a full upstream commit SHA and newline")
    value = git("cat-file", "blob", oid)
    if not re.fullmatch(rb"[0-9a-f]{40}\n", value):
        sys.exit("Invalid upstream commit SHA")
    return value[:-1].decode()


def frontend(path, before, after):
    if path in GUIDES:
        return all(entry is not None and entry[0] == FILE for entry in (before, after))
    return (
        (SOURCE.fullmatch(path) or TRANSLATION.fullmatch(path))
        and path.lower() not in BUILD_INPUTS
        and b"/node_modules/" not in path.lower()
        and not path.lower().endswith((b".config.ts", b".config.tsx"))
        and all(entry is None or entry[0] == FILE for entry in (before, after))
    )


def check(base, head):
    git("merge-base", "--is-ancestor", base, head)
    before, after = tree(base), tree(head)
    old, new = upstream_pin(before), upstream_pin(after)
    previous, official = {}, {}
    if old != new:
        # Squash merges lose the upstream parent. Advance the pin only along
        # official first-parent history, never a fork tag or a PR-supplied ref.
        git("fetch", "--no-tags", "--filter=blob:none", UPSTREAM, "refs/heads/main")
        history = git("rev-list", "--first-parent", "FETCH_HEAD").decode().splitlines()
        if (
            old not in history
            or new not in history
            or history.index(new) >= history.index(old)
        ):
            sys.exit("The upstream pin must advance on pingdotgg/t3code main")
        previous, official = tree(old), tree(new)

    rejected = []
    for path in before.keys() | after.keys() | previous.keys() | official.keys():
        left, right = before.get(path), after.get(path)
        if path == PIN or frontend(path, left, right):
            continue
        # Require the entire official update, including deletions. Existing
        # fork differences (e.g. hosted CI runners) can also stay frozen.
        original, updated = previous.get(path), official.get(path)
        if path in GUARD or original == updated:
            allowed = (left,)
        elif left == original:
            allowed = (updated,)
        else:
            allowed = (left, updated)
        if right not in allowed:
            rejected.append(path)
    if rejected:
        for path in sorted(rejected)[:30]:
            print(f"Blocked: {path!r}")
        sys.exit(f"{len(rejected)} paths violate the Extras frontend policy")


if __name__ == "__main__":
    check(*sys.argv[1:])
