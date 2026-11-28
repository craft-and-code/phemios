#!/usr/bin/env python3
"""Resolve the native encoder archive built from this workspace's actual aede-audio source."""
import json
from pathlib import Path
import subprocess
if "--header" in __import__("sys").argv:
    graph = json.loads(subprocess.check_output(["cargo", "metadata", "--format-version", "1", "--offline", "--locked"], text=True))
    package = next(package for package in graph["packages"] if package["name"] == "aede-audio")
    header = Path(package["manifest_path"]).parent / "native" / "flac_encoder.h"
    if not header.is_file(): raise RuntimeError("Current-source FLAC encoder ABI header is absent")
    print(header)
    raise SystemExit(0)
output = subprocess.check_output(["cargo", "check", "-p", "phemios-core", "--message-format=json", "--offline", "--locked"], text=True)
for line in output.splitlines():
    event = json.loads(line)
    if event.get("reason") == "build-script-executed" and "aede-audio" in event.get("package_id", ""):
        library = Path(event["out_dir"]) / "libaede_reference_flac.a"
        if not library.is_file(): raise RuntimeError("Current-source FLAC encoder archive is absent")
        print(library)
        break
else:
    raise RuntimeError("Cargo did not report the aede-audio native encoder")
