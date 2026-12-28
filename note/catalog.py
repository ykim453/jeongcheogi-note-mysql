from __future__ import annotations

import ipaddress
import json
import os
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse


DATABASE_NAME = "exam-catalog.sqlite3"


@dataclass(frozen=True)
class ExamRound:
    id: str
    year: int
    kok_round: str
    title: str
    date: str
    ref: int | None
    kind: str
    url: str
    cbt_url: str | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "year": self.year,
            "kokRound": self.kok_round,
            "title": self.title,
            "date": self.date,
            "ref": self.ref,
            "kind": self.kind,
            "url": self.url,
            "cbtUrl": self.cbt_url,
        }


@dataclass(frozen=True)
class CbtQuestion:
    exam_ref: int
    number: int
    stem: str
    options: list[str]
    answer: int
    source_title: str
    source_url: str
    license_url: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "examRef": self.exam_ref,
            "number": self.number,
            "stem": self.stem,
            "options": list(self.options),
            "answer": self.answer,
            "sourceTitle": self.source_title,
            "sourceUrl": self.source_url,
            "licenseUrl": self.license_url,
        }

    @classmethod
    def from_dict(cls, data: Any) -> CbtQuestion:
        if not isinstance(data, dict):
            raise ValueError("CBT question row must be an object.")
        exam_ref = data.get("examRef")
        number = data.get("number")
        answer = data.get("answer")
        if (
            isinstance(exam_ref, bool)
            or not isinstance(exam_ref, int)
            or isinstance(number, bool)
            or not isinstance(number, int)
            or isinstance(answer, bool)
            or not isinstance(answer, int)
        ):
            raise ValueError("Invalid numeric fields in CBT question.")
        options = data.get("options")
        if not isinstance(options, list) or not all(isinstance(o, str) for o in options):
            raise ValueError("CBT options must be a list of strings.")
        return cls(
            exam_ref=exam_ref,
            number=number,
            stem=data.get("stem") if isinstance(data.get("stem"), str) else "",
            options=list(options),
            answer=answer,
            source_title=data.get("sourceTitle") if isinstance(data.get("sourceTitle"), str) else "",
            source_url=data.get("sourceUrl") if isinstance(data.get("sourceUrl"), str) else "",
            license_url=data.get("licenseUrl") if isinstance(data.get("licenseUrl"), str) else "",
        )


@dataclass(frozen=True)
class PracticeQuestion:
    id: str
    exam: str
    title: str
    number: int
    subject: int
    topic: str
    stem: str
    options: list[str]
    answer: int
    explanation: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "exam": self.exam,
            "title": self.title,
            "number": self.number,
            "subject": self.subject,
            "topic": self.topic,
            "stem": self.stem,
            "options": list(self.options),
            "answer": self.answer,
            "explanation": self.explanation,
        }

    @classmethod
    def from_dict(cls, data: Any) -> PracticeQuestion:
        if not isinstance(data, dict):
            raise ValueError("Original practice row must be an object.")
        number = data.get("number")
        subject = data.get("subject")
        answer = data.get("answer")
        if (
            isinstance(number, bool)
            or not isinstance(number, int)
            or isinstance(subject, bool)
            or not isinstance(subject, int)
            or isinstance(answer, bool)
            or not isinstance(answer, int)
        ):
            raise ValueError("Invalid numeric fields in original practice question.")
        options = data.get("options")
        if not isinstance(options, list) or not all(isinstance(o, str) for o in options):
            raise ValueError("Original practice options must be a list of strings.")
        return cls(
            id=data.get("id") if isinstance(data.get("id"), str) else "",
            exam=data.get("exam") if isinstance(data.get("exam"), str) else "",
            title=data.get("title") if isinstance(data.get("title"), str) else "",
            number=number,
            subject=subject,
            topic=data.get("topic") if isinstance(data.get("topic"), str) else "",
            stem=data.get("stem") if isinstance(data.get("stem"), str) else "",
            options=list(options),
            answer=answer,
            explanation=data.get("explanation") if isinstance(data.get("explanation"), str) else "",
        )


def _valid_text(value: str | None, limit: int) -> bool:
    return isinstance(value, str) and bool(value.strip()) and len(value) <= limit


def public_https_url(value: str | None) -> bool:
    if not _valid_text(value, 2000):
        return False
    assert value is not None
    try:
        parsed = urlparse(value)
    except ValueError:
        return False
    if parsed.scheme != "https":
        return False
    if parsed.username is not None or parsed.password is not None:
        return False
    if parsed.port is not None and parsed.port != 443:
        return False
    host = parsed.hostname
    if not host:
        return False
    if host.lower() == "localhost" or host.lower().endswith(".localhost"):
        return False
    # Reject raw IP addresses (must be DNS hostname matching UriHostNameType.Dns).
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return True


def validate_cbt_question(row: CbtQuestion | None) -> None:
    if (
        row is None
        or row.exam_ref < 1
        or not (1 <= row.number <= 100)
        or not (1 <= row.answer <= 4)
        or not _valid_text(row.stem, 8000)
        or len(row.options) != 4
        or any(not _valid_text(opt, 6000) for opt in row.options)
        or not _valid_text(row.source_title, 250)
        or not public_https_url(row.source_url)
        or not public_https_url(row.license_url)
    ):
        raise ValueError("Each CBT row needs four choices, an answer, a source and a license reference.")


def _validate_practice_question(row: PracticeQuestion) -> None:
    if (
        not row.id.startswith("original:")
        or not row.exam.startswith("original-")
        or not (0 <= row.subject <= 4)
        or not (1 <= row.number <= 100)
        or row.subject != (row.number - 1) // 20
        or not row.title.strip()
        or not row.topic.strip()
        or not row.stem.strip()
        or not row.explanation.strip()
        or not (1 <= row.answer <= 4)
        or len(row.options) != 4
        or any(not opt.strip() for opt in row.options)
        or len(set(row.options)) != 4
    ):
        raise ValueError(
            "Each original question needs a round, subject, four distinct choices, one answer and an explanation."
        )


def _open_sqlite(source: str, readonly: bool = False) -> sqlite3.Connection:
    if readonly:
        # Convert OS path to file URI with mode=ro
        resolved = Path(source).resolve()
        uri = f"file:{quote(resolved.as_posix())}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, check_same_thread=False)
    else:
        conn = sqlite3.connect(source, check_same_thread=False)
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _insert_cbt_questions(conn: sqlite3.Connection, rows: list[CbtQuestion]) -> None:
    sql = """
        INSERT INTO cbt_question (
            exam_ref, number, stem, choice1, choice2, choice3, choice4,
            answer, source_title, source_url, license_url
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """
    params = []
    for row in rows:
        validate_cbt_question(row)
        params.append(
            (
                row.exam_ref,
                row.number,
                row.stem,
                row.options[0],
                row.options[1],
                row.options[2],
                row.options[3],
                row.answer,
                row.source_title,
                row.source_url,
                row.license_url,
            )
        )
    if params:
        conn.executemany(sql, params)


def _insert_original_practice(conn: sqlite3.Connection, root: Path) -> None:
    path = root / "Database" / "original-practice.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError("Original practice must be a JSON array.")
    sql = "INSERT INTO original_question (id, exam, subject, number, content_json) VALUES (?, ?, ?, ?, ?)"
    params = []
    for item in raw:
        row = PracticeQuestion.from_dict(item)
        _validate_practice_question(row)
        params.append(
            (
                row.id,
                row.exam,
                row.subject,
                row.number,
                json.dumps(row.to_dict(), ensure_ascii=False, separators=(",", ":")),
            )
        )
    conn.executemany(sql, params)


def _read_original_practice(conn: sqlite3.Connection) -> list[PracticeQuestion]:
    cursor = conn.execute("SELECT content_json FROM original_question ORDER BY exam DESC, number")
    rows = []
    for (content_json,) in cursor.fetchall():
        rows.append(PracticeQuestion.from_dict(json.loads(content_json)))
    return rows


def _read_cbt_questions(conn: sqlite3.Connection) -> dict[tuple[int, int], CbtQuestion]:
    cursor = conn.execute(
        """
        SELECT exam_ref, number, stem, choice1, choice2, choice3, choice4,
               answer, source_title, source_url, license_url
        FROM cbt_question
        """
    )
    result: dict[tuple[int, int], CbtQuestion] = {}
    for row in cursor.fetchall():
        q = CbtQuestion(
            exam_ref=row[0],
            number=row[1],
            stem=row[2],
            options=[row[3], row[4], row[5], row[6]],
            answer=row[7],
            source_title=row[8],
            source_url=row[9],
            license_url=row[10],
        )
        result[(q.exam_ref, q.number)] = q
    return result


class ExamCatalog:
    def __init__(self, root: str | Path):
        self.root = Path(root)
        database = self.root / "Database" / DATABASE_NAME
        self.packaged_database = database.is_file()
        conn = _open_sqlite(str(database) if self.packaged_database else ":memory:", readonly=self.packaged_database)
        try:
            if not self.packaged_database:
                self._apply_seed(conn, self.root)

            cursor = conn.execute(
                "SELECT year, round, title, exam_date, cbt_ref FROM exam_round ORDER BY year DESC, round DESC"
            )
            rounds: list[ExamRound] = []
            for year, round_num, title, exam_date, cbt_ref in cursor.fetchall():
                kok_round = f"{year}-{round_num}"
                id_round = 12 if (year == 2020 and round_num == 1) else round_num
                round_id = f"{year}-{id_round:02d}"
                kind = "reconstructed" if (year > 2022 or (year == 2022 and round_num == 3)) else "past"
                cbt_url = f"https://www.comcbt.com/cbt/page/{cbt_ref}/" if cbt_ref is not None else None
                rounds.append(
                    ExamRound(
                        id=round_id,
                        year=year,
                        kok_round=kok_round,
                        title=title,
                        date=exam_date,
                        ref=cbt_ref,
                        kind=kind,
                        url=f"https://gichulkok.com/jeongbo-cheori-gisa/{kok_round}",
                        cbt_url=cbt_url,
                    )
                )

            if not rounds:
                raise RuntimeError("The exam catalog is empty.")

            self.rounds: tuple[ExamRound, ...] = tuple(rounds)
            self._questions = _read_cbt_questions(conn)
            self.practice_questions: tuple[PracticeQuestion, ...] = tuple(_read_original_practice(conn))
        finally:
            conn.close()

    @property
    def question_count(self) -> int:
        return len(self._questions)

    def find_question(self, exam_ref: int, number: int) -> CbtQuestion | None:
        return self._questions.get((exam_ref, number))

    @classmethod
    def create_packaged_database(cls, root: str | Path) -> Path:
        root_path = Path(root)
        database = root_path / "Database" / DATABASE_NAME
        build_file = Path(f"{database}.building")
        if build_file.exists():
            build_file.unlink()
        try:
            conn = _open_sqlite(str(build_file), readonly=False)
            try:
                cls._apply_seed(conn, root_path)
            finally:
                conn.close()
            os.replace(build_file, database)
        finally:
            if build_file.exists():
                build_file.unlink()
        return database

    @classmethod
    def _apply_seed(
        cls,
        conn: sqlite3.Connection,
        root: Path,
        rows: list[CbtQuestion] | None = None,
    ) -> None:
        sql_script = (root / "Database" / "exam-catalog.sql").read_text(encoding="utf-8")
        conn.executescript(sql_script)
        with conn:
            conn.execute("PRAGMA foreign_keys = ON")
            _insert_cbt_questions(conn, rows if rows is not None else cls.read_question_seed(root))
            _insert_original_practice(conn, root)

    @staticmethod
    def read_question_seed(root: str | Path) -> list[CbtQuestion]:
        path = Path(root) / "Database" / "cbt-question-seed.json"
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            raise ValueError("The CBT seed must be a JSON array.")
        return [CbtQuestion.from_dict(item) for item in raw]

    @classmethod
    def validate_question_seed(cls, root: str | Path, rows: list[CbtQuestion]) -> None:
        conn = _open_sqlite(":memory:", readonly=False)
        try:
            cls._apply_seed(conn, Path(root), rows)
        finally:
            conn.close()
