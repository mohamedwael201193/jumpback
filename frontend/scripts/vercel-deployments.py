#!/usr/bin/env python3
"""Read-only: list recent deployments for the Jumpback Vercel project and print
only state, URL, commit SHA and created time. Never prints tokens or headers."""
import json
import sys
import urllib.error
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request

PROJECT = "prj_dXi5uSgg9fsndbpMaEGK7MZn2qOQ"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def get(url):
    request = urllib.request.Request(url)
    add_surrogate_to_request(request, "custom.vercel", allowed_hosts=["api.vercel.com"])
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def main() -> int:
    try:
        body = get(
            f"https://api.vercel.com/v6/deployments?projectId={PROJECT}&limit=5"
        )
    except urllib.error.HTTPError as exc:
        print(f"HTTP {exc.code}")
        return 1
    except Exception as exc:
        print(f"BLOCKER request failed: {type(exc).__name__}: {exc}")
        return 2
    for d in body.get("deployments", []):
        meta = d.get("meta") or {}
        print(json.dumps({
            "state": d.get("state"),
            "url": d.get("url"),
            "commit": (meta.get("githubCommitSha") or "")[:12],
            "created": d.get("createdAt"),
            "target": d.get("target"),
        }))
    try:
        proj = get(f"https://api.vercel.com/v9/projects/{PROJECT}")
        print(json.dumps({
            "project": proj.get("name"),
            "rootDirectory": proj.get("rootDirectory"),
            "framework": proj.get("framework"),
        }))
    except Exception as exc:
        print(f"project lookup failed: {type(exc).__name__}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
