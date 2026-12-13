"""Uploads store/screenshots/*.png to the version being prepared in App Store Connect.

Replaces the 6.7"/6.9" iPhone set (APP_IPHONE_67, 1290x2796) of every
localization of the version in PREPARE_FOR_SUBMISSION, in file-name order.
Runs in CI (.github/workflows/app-store-screenshots.yml) with the same API
key the TestFlight build uses:

    ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (contents), ASC_APP_ID
"""

import hashlib
import os
import sys
import time
from pathlib import Path

import jwt
import requests

API = "https://api.appstoreconnect.apple.com/v1"
DISPLAY_TYPE = "APP_IPHONE_67"


def token() -> str:
    now = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 1000, "aud": "appstoreconnect-v1"},
        os.environ["ASC_KEY_P8"],
        algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


S = requests.Session()
S.headers["Authorization"] = f"Bearer {token()}"


def call(method: str, path: str, **kw):
    r = S.request(method, path if path.startswith("http") else API + path, **kw)
    if r.status_code >= 400:
        sys.exit(f"{method} {path} -> {r.status_code}\n{r.text}")
    return r.json() if r.content else None


def main() -> None:
    files = sorted(Path(sys.argv[1]).glob("*.png"))
    if not files:
        sys.exit("no screenshots")
    app = os.environ["ASC_APP_ID"]
    versions = [v for v in call("GET", f"/apps/{app}/appStoreVersions")["data"]
                if v["attributes"].get("platform") == "IOS"
                and "PREPARE_FOR_SUBMISSION" in (v["attributes"].get("appVersionState"), v["attributes"].get("appStoreState"))]
    if not versions:
        sys.exit("no version in Prepare for Submission")
    version = versions[0]["id"]

    for loc in call("GET", f"/appStoreVersions/{version}/appStoreVersionLocalizations")["data"]:
        print(f"localization {loc['attributes']['locale']}")
        sets = call("GET", f"/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets")["data"]
        shot_set = next((s for s in sets if s["attributes"]["screenshotDisplayType"] == DISPLAY_TYPE), None)
        if shot_set:
            for old in call("GET", f"/appScreenshotSets/{shot_set['id']}/appScreenshots")["data"]:
                call("DELETE", f"/appScreenshots/{old['id']}")
        else:
            shot_set = call("POST", "/appScreenshotSets", json={"data": {
                "type": "appScreenshotSets",
                "attributes": {"screenshotDisplayType": DISPLAY_TYPE},
                "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc["id"]}}},
            }})["data"]

        ids = []
        for f in files:
            body = f.read_bytes()
            shot = call("POST", "/appScreenshots", json={"data": {
                "type": "appScreenshots",
                "attributes": {"fileName": f.name, "fileSize": len(body)},
                "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": shot_set["id"]}}},
            }})["data"]
            for op in shot["attributes"]["uploadOperations"]:
                headers = {h["name"]: h["value"] for h in op.get("requestHeaders", [])}
                part = body[op["offset"]: op["offset"] + op["length"]]
                r = requests.request(op["method"], op["url"], headers=headers, data=part)
                r.raise_for_status()
            call("PATCH", f"/appScreenshots/{shot['id']}", json={"data": {
                "type": "appScreenshots", "id": shot["id"],
                "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(body).hexdigest()},
            }})
            ids.append(shot["id"])
            print(f"  uploaded {f.name}")

        call("PATCH", f"/appScreenshotSets/{shot_set['id']}/relationships/appScreenshots",
             json={"data": [{"type": "appScreenshots", "id": i} for i in ids]})

        # Apple processes uploads asynchronously; report the final state.
        for _ in range(30):
            states = [s["attributes"]["assetDeliveryState"]["state"]
                      for s in call("GET", f"/appScreenshotSets/{shot_set['id']}/appScreenshots")["data"]]
            if all(s in ("COMPLETE", "FAILED") for s in states):
                break
            time.sleep(5)
        print(f"  states: {states}")
        if "FAILED" in states:
            sys.exit("a screenshot failed processing")


if __name__ == "__main__":
    main()
