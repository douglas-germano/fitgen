#!/usr/bin/env python3
"""Upload an Android App Bundle to a Google Play track through the Play Developer API.

Uses a service account key (JSON) that has "Release apps to testing tracks" on the app in the
Play Console. Default key path: ~/.config/fitgen/play-publisher.json (never commit it).
No third-party packages: the OAuth JWT is signed with the system `openssl`.

    python3 scripts/play-upload.py --list-tracks
    python3 scripts/play-upload.py ~/FitGen-builds/FitGen-1.0.15-vc11-Play.aab --track alpha \
        --notes "Assinatura Premium pelo Google Play"

--status draft leaves the release as a draft to roll out by hand in the Console.
"""
import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

PACKAGE = "com.douglas.fitgen"
API = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PACKAGE}"
UPLOAD = f"https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{PACKAGE}"
DEFAULT_KEY = os.path.expanduser("~/.config/fitgen/play-publisher.json")


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def access_token(key_path: str) -> str:
    key = json.load(open(key_path))
    now = int(time.time())
    header = b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    claims = b64(json.dumps({
        "iss": key["client_email"],
        "scope": "https://www.googleapis.com/auth/androidpublisher",
        "aud": key["token_uri"],
        "iat": now,
        "exp": now + 3600,
    }).encode())
    unsigned = f"{header}.{claims}".encode()
    with tempfile.NamedTemporaryFile("w", suffix=".pem", delete=True) as pem:
        os.chmod(pem.name, 0o600)
        pem.write(key["private_key"])
        pem.flush()
        signature = subprocess.run(["openssl", "dgst", "-sha256", "-sign", pem.name],
                                   input=unsigned, capture_output=True, check=True).stdout
    body = urllib.parse.urlencode({
        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
        "assertion": f"{unsigned.decode()}.{b64(signature)}",
    }).encode()
    return json.load(urllib.request.urlopen(key["token_uri"], body))["access_token"]


def call(token: str, method: str, url: str, body=None, raw: bytes | None = None):
    headers = {"Authorization": f"Bearer {token}"}
    data = None
    if raw is not None:
        data, headers["Content-Type"] = raw, "application/octet-stream"
    elif body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode(), "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=900) as response:
            text = response.read()
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as error:
        sys.exit(f"{method} {url.split('?')[0]} -> {error.code}\n{error.read().decode()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("aab", nargs="?", help="path to the .aab")
    parser.add_argument("--track", default="alpha", help="track id (internal, alpha, beta, production or a custom closed track)")
    parser.add_argument("--notes", default="", help="release notes (pt-BR)")
    parser.add_argument("--status", default="completed", choices=["completed", "draft"])
    parser.add_argument("--key", default=os.environ.get("PLAY_SERVICE_ACCOUNT_JSON", DEFAULT_KEY))
    parser.add_argument("--list-tracks", action="store_true")
    args = parser.parse_args()

    token = access_token(args.key)
    edit = call(token, "POST", f"{API}/edits", {})["id"]

    if args.list_tracks:
        for track in call(token, "GET", f"{API}/edits/{edit}/tracks").get("tracks", []):
            releases = [(r.get("name"), r.get("status"), r.get("versionCodes")) for r in track.get("releases", [])]
            print(track["track"], releases)
        call(token, "DELETE", f"{API}/edits/{edit}")
        return

    if not args.aab:
        parser.error("give the .aab path or --list-tracks")
    size = os.path.getsize(args.aab) / 1e6
    print(f"Uploading {os.path.basename(args.aab)} ({size:.1f} MB)...")
    bundle = call(token, "POST", f"{UPLOAD}/edits/{edit}/bundles?uploadType=media", raw=open(args.aab, "rb").read())
    version_code = bundle["versionCode"]
    print(f"Uploaded versionCode {version_code}")

    release = {"versionCodes": [str(version_code)], "status": args.status}
    if args.notes:
        release["releaseNotes"] = [{"language": "pt-BR", "text": args.notes}]
    call(token, "PUT", f"{API}/edits/{edit}/tracks/{args.track}", {"track": args.track, "releases": [release]})
    call(token, "POST", f"{API}/edits/{edit}:commit")
    print(f"Committed: versionCode {version_code} -> track '{args.track}' ({args.status})")


if __name__ == "__main__":
    main()
