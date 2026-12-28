#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$repo_root"

# Build inside a temporary venv outside the checkout so build artifacts never enter dist-static.
build_work="$(mktemp -d "${TMPDIR:-/tmp}/jeongcheogi-static.XXXXXXXX")"
trap 'rm -rf -- "$build_work"' EXIT

python_bin="$(command -v python3 || command -v python)"
"$python_bin" -m venv "$build_work/venv"
"$build_work/venv/bin/pip" install --quiet --no-cache-dir -r requirements.txt
"$build_work/venv/bin/python" manage.py export_static "$repo_root/dist-static"
