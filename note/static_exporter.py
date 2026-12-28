from __future__ import annotations

import json
import os
import re
from collections import deque
from pathlib import Path

from note.assets import ClientAssets
from note.catalog import ExamCatalog, PracticeQuestion

GENERATED_ASSET_RE = re.compile(
    r"^(?:index\.html|assets/app\.[a-f0-9]{64}\.js|practice/[a-f0-9]{64}/\d{4}-\d{2}\.json)$"
)
ROUND_ID_RE = re.compile(r"^\d{4}-\d{2}$")


def _relative_posix(output: Path, file_path: Path) -> str:
    return file_path.relative_to(output).as_posix()


def _inspect_output(output: Path) -> list[Path]:
    files: list[Path] = []
    if not output.exists():
        return files
    pending = deque([output])
    while pending:
        directory = pending.popleft()
        if directory.is_symlink():
            raise RuntimeError("The static output directory cannot contain symbolic links or junctions.")
        for entry in directory.iterdir():
            if entry.is_symlink():
                raise RuntimeError("The static output directory cannot contain symbolic links or junctions.")
            if entry.is_dir():
                pending.append(entry)
            else:
                files.append(entry)
    return files


def export_static_site(root: str | Path, output_directory: str | Path) -> str:
    source = Path(root).resolve()
    output = Path(output_directory).resolve()

    if source == output or output in source.parents:
        raise RuntimeError(
            "Export to a dedicated output directory, not the application or an ancestor directory."
        )

    existing_files = _inspect_output(output)
    for file_path in existing_files:
        if not GENERATED_ASSET_RE.match(_relative_posix(output, file_path)):
            raise RuntimeError(
                "The static output directory contains a non-generated file. Use an empty dedicated directory."
            )

    catalog = ExamCatalog(source)
    assets = ClientAssets(source, catalog, static_site=True)

    expected: dict[str, bytes] = {
        assets.script_path.lstrip("/"): assets.script.encode("utf-8"),
        "index.html": assets.html.encode("utf-8"),
    }

    for round_id, raw_json in assets.practice_json.items():
        if not ROUND_ID_RE.match(round_id):
            raise ValueError("Invalid practice round path.")
        rows_raw = json.loads(raw_json.decode("utf-8"))
        if not isinstance(rows_raw, list):
            raise ValueError("A practice round must be a JSON array.")
        rows = [PracticeQuestion.from_dict(item) for item in rows_raw]
        if (
            len(rows) != 100
            or len({r.id for r in rows}) != 100
            or sorted(r.number for r in rows) != list(range(1, 101))
            or any(r.exam != f"original-{round_id}" or r.subject != (r.number - 1) // 20 for r in rows)
        ):
            raise ValueError("Each exported practice round must contain all 100 questions across five subjects.")
        expected[f"practice/{assets.practice_version}/{round_id}.json"] = raw_json

    if len(assets.practice_json) != len(catalog.rounds) or len(catalog.practice_questions) != len(catalog.rounds) * 100:
        raise ValueError("The exported practice catalog is incomplete.")

    output.mkdir(parents=True, exist_ok=True)
    for relative, data in expected.items():
        destination = output / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)

    for relative, data in expected.items():
        written = (output / relative).read_bytes()
        if written != data:
            raise OSError("Static export verification failed.")

    for file_path in existing_files:
        if _relative_posix(output, file_path) not in expected:
            file_path.unlink()

    actual = {_relative_posix(output, f) for f in _inspect_output(output)}
    if actual != set(expected.keys()):
        raise OSError("Static output includes unexpected files.")

    return (
        f"Exported {len(catalog.rounds)} rounds / {len(catalog.practice_questions)} questions "
        f"as {len(expected)} public files to {output}."
    )
