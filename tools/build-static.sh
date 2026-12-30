#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node study-site/build.mjs
