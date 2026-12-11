#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$repo_root"

# Install outside the checkout so SDK files can never enter the public output.
build_work="$(mktemp -d "${TMPDIR:-/tmp}/jeongcheogi-static.XXXXXXXX")"
trap 'rm -rf -- "$build_work"' EXIT

dotnet_command="$(command -v dotnet || true)"
if [[ -z "$dotnet_command" ]] || [[ "$("$dotnet_command" --version 2>/dev/null || true)" != 10.* ]]; then
  installer="$build_work/dotnet-install.sh"
  curl --fail --silent --show-error --location --retry 3 --proto '=https' --proto-redir '=https' --tlsv1.2 \
    --output "$installer" https://dot.net/v1/dotnet-install.sh
  bash "$installer" --channel 10.0 --quality GA --install-dir "$build_work/dotnet" --no-path
  dotnet_command="$build_work/dotnet/dotnet"
fi

export DOTNET_NOLOGO=1
export DOTNET_CLI_TELEMETRY_OPTOUT=1
"$dotnet_command" restore --locked-mode
"$dotnet_command" publish --no-restore --configuration Release -p:UseAppHost=false --output "$build_work/publish"
"$dotnet_command" "$build_work/publish/JeongcheogiNote.dll" --export-static "$repo_root/dist-static"
