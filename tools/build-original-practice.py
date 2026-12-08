"""Build independently authored practice variants. No third-party question input."""
import argparse
import importlib.util
import json
import random
import sqlite3
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def build():
    modules = []
    for name in ("design_development", "database_programming", "management"):
        path = ROOT / "tools" / "practice-generators" / f"{name}.py"
        spec = importlib.util.spec_from_file_location(name, path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        modules.append(module)
    with sqlite3.connect(":memory:") as db:
        db.executescript((ROOT / "Database" / "exam-catalog.sql").read_text(encoding="utf-8-sig"))
        rounds = db.execute("SELECT year, round, title FROM exam_round ORDER BY year, round").fetchall()
    result = []
    for variant, (year, round_number, title) in enumerate(rounds):
        round_id = f"{year}-{12 if year == 2020 and round_number == 1 else round_number:02}"
        rows = [question for module in modules for question in module.generate(variant)]
        assert len(rows) == 100, (round_id, "expected 100 questions")
        assert Counter(q["subject"] for q in rows) == dict.fromkeys(range(5), 20)
        for row in sorted(rows, key=lambda q: (q["subject"], q["number"])):
            subject, number = row["subject"], row["number"]
            assert 1 <= number <= 20 and 0 <= subject <= 4
            assert len(row["options"]) == 4 and len(set(row["options"])) == 4, (round_id, subject, number, row["options"])
            assert row["answer"] in (1, 2, 3, 4)
            assert all(isinstance(text, str) and text.strip() for text in [row["stem"], row["topic"], row["explanation"], *row["options"]])
            assert len(row["explanation"]) >= 35, (round_id, subject, number, "explanation too short")
            options = list(row["options"])
            correct = options.pop(row["answer"] - 1)
            random.Random(f"practice-v1:{round_id}:{subject}:{number}").shuffle(options)
            correct_position = (variant * 7 + subject * 3 + number) % 4
            options.insert(correct_position, correct)
            global_number = subject * 20 + number
            result.append({
                "id": f"original:{round_id}:{global_number:03}", "exam": f"original-{round_id}",
                "title": f"{title} 대비 · 자체 제작", "number": global_number, "subject": subject,
                "topic": row["topic"], "stem": row["stem"], "options": options,
                "answer": correct_position + 1, "explanation": row["explanation"],
            })
    assert len(result) == 2100 and len({q["id"] for q in result}) == 2100
    duplicates = [stem for stem, count in Counter(q["stem"] for q in result).items() if count > 1]
    assert not duplicates, f"Duplicate question stems: {duplicates[:3]}"
    for exam in {q["exam"] for q in result}:
        subset = [q for q in result if q["exam"] == exam]
        assert sorted(q["number"] for q in subset) == list(range(1, 101))
        assert Counter(q["answer"] for q in subset) == {1: 25, 2: 25, 3: 25, 4: 25}
    return json.dumps(result, ensure_ascii=False, indent=2) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    output = ROOT / "Database" / "original-practice.json"
    generated = build()
    if args.check:
        assert output.read_text(encoding="utf-8") == generated, "Committed seed differs from the generator"
    else:
        output.write_text(generated, encoding="utf-8")
    print("Validated 2,100 original questions: 21 rounds, 100 each, 20 per subject, unique stems and balanced answers.")
