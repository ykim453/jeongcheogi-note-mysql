from __future__ import annotations

import copy
import json
import os
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import requests
from bs4 import BeautifulSoup, NavigableString, Tag

from note.catalog import CbtQuestion, ExamCatalog, public_https_url, validate_cbt_question

USER_AGENT = "JeongcheogiNote-Catalog/1.0"
MAX_HTML_BYTES = 2 * 1024 * 1024
UNSUPPORTED_SELECTOR = "img, picture, svg, table, math, iframe, canvas, video, audio, object, script, style"
BLOCK_SELECTOR = "p, div, pre, li, blockquote"


@dataclass(frozen=True)
class CrawlSource:
    title: str
    license_url: str
    stem_selector: str
    choice_selector: str
    answer_selector: str


@dataclass(frozen=True)
class CrawlPage:
    url: str
    exam_ref: int
    number: int


@dataclass(frozen=True)
class CrawlTarget:
    source: CrawlSource
    page: CrawlPage


def _invalid_page(page: CrawlPage, reason: str) -> ValueError:
    return ValueError(f"CBT {page.exam_ref}/{page.number}: {reason}")


def plan_pages(manifest_json: str, catalog: ExamCatalog) -> dict[tuple[int, int], CrawlTarget]:
    data = json.loads(manifest_json)
    if not isinstance(data, dict) or not isinstance(data.get("sources"), list):
        raise ValueError("The crawl manifest must contain a sources array.")

    exam_refs = {r.ref for r in catalog.rounds if r.ref is not None}
    pages: dict[tuple[int, int], CrawlTarget] = {}

    for src in data["sources"]:
        if not isinstance(src, dict):
            raise ValueError("Each source requires a title, license URL, field selectors and question pages.")
        title = src.get("title")
        license_url = src.get("licenseUrl")
        stem_sel = src.get("stemSelector")
        choice_sel = src.get("choiceSelector")
        answer_sel = src.get("answerSelector")
        raw_pages = src.get("pages")
        if (
            not isinstance(title, str)
            or not title.strip()
            or len(title) > 250
            or not public_https_url(license_url)
            or not isinstance(stem_sel, str)
            or not stem_sel.strip()
            or not isinstance(choice_sel, str)
            or not choice_sel.strip()
            or not isinstance(answer_sel, str)
            or not answer_sel.strip()
            or not isinstance(raw_pages, list)
            or len(raw_pages) == 0
        ):
            raise ValueError("Each source requires a title, license URL, field selectors and question pages.")

        source = CrawlSource(
            title=title,
            license_url=license_url,
            stem_selector=stem_sel,
            choice_selector=choice_sel,
            answer_selector=answer_sel,
        )
        for p in raw_pages:
            if not isinstance(p, dict) or not public_https_url(p.get("url")):
                raise ValueError("Each question page requires a public HTTPS URL.")
            exam_ref = p.get("examRef")
            number = p.get("number")
            if (
                isinstance(exam_ref, bool)
                or not isinstance(exam_ref, int)
                or isinstance(number, bool)
                or not isinstance(number, int)
            ):
                raise ValueError("Invalid examRef or number in crawl manifest.")
            page = CrawlPage(url=p["url"], exam_ref=exam_ref, number=number)
            if page.exam_ref not in exam_refs or not (1 <= page.number <= 100):
                raise _invalid_page(page, "The CBT question does not belong to a catalogued round.")
            key = (page.exam_ref, page.number)
            if key in pages:
                raise _invalid_page(page, "The CBT question appears more than once in the manifest.")
            pages[key] = CrawlTarget(source=source, page=page)

    return pages


def _element_contains(parent: Tag, target: Tag) -> bool:
    if parent is target:
        return True
    return any(desc is target for desc in parent.descendants)


def _read_text(element: Tag, page: CrawlPage) -> str:
    if element.select_one(UNSUPPORTED_SELECTOR) is not None or element.name in {
        "img", "picture", "svg", "table", "math", "iframe", "canvas", "video", "audio", "object", "script", "style"
    }:
        raise _invalid_page(page, "The question contains content that requires the original page.")

    cloned = copy.copy(element)
    # Deep copy via re-parsing fragment so original DOM is untouched.
    frag = BeautifulSoup(str(cloned), "html.parser")
    for br in frag.select("br"):
        br.replace_with(NavigableString("\n"))
    for block in frag.select(BLOCK_SELECTOR):
        block.insert_after(NavigableString("\n"))
    return frag.get_text().strip()


def parse_question_html(html: str, source: CrawlSource, page: CrawlPage) -> CbtQuestion:
    soup = BeautifulSoup(html, "html.parser")
    stems = soup.select(source.stem_selector)
    choices = soup.select(source.choice_selector)
    answers = soup.select(source.answer_selector)
    if len(stems) != 1 or len(choices) != 4 or len(answers) != 1:
        raise _invalid_page(page, "Expected one stem, four choices and one answer.")

    answer_el = answers[0]
    matches = [idx + 1 for idx, choice in enumerate(choices) if _element_contains(choice, answer_el)]
    if len(matches) == 1:
        answer = matches[0]
    elif len(matches) > 1:
        raise _invalid_page(page, "The correct answer could not be identified.")
    else:
        ans_text = answer_el.get_text().strip()
        answer = {"1": 1, "①": 1, "2": 2, "②": 2, "3": 3, "③": 3, "4": 4, "④": 4}.get(ans_text, 0)
        if answer == 0:
            raise _invalid_page(page, "The correct answer could not be identified.")

    stem = _read_text(stems[0], page)
    options = [_read_text(choice, page) for choice in choices]
    question = CbtQuestion(
        exam_ref=page.exam_ref,
        number=page.number,
        stem=stem,
        options=options,
        answer=answer,
        source_title=source.title.strip(),
        source_url=page.url,
        license_url=source.license_url,
    )
    validate_cbt_question(question)
    return question


def fetch_question(
    target: CrawlTarget,
    timeout: float = 20.0,
    session: requests.Session | None = None,
) -> CbtQuestion:
    source, page = target.source, target.page
    requester = session or requests.Session()
    response = requester.get(
        page.url,
        headers={"User-Agent": USER_AGENT},
        allow_redirects=False,
        timeout=timeout,
        stream=True,
    )
    try:
        if not (200 <= response.status_code < 300):
            raise requests.HTTPError(f"Question {page.exam_ref}/{page.number} returned HTTP {response.status_code}.")
        content_type = (response.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if content_type not in ("text/html", "application/xhtml+xml"):
            raise _invalid_page(page, "The server did not return HTML.")

        chunks = bytearray()
        for chunk in response.iter_content(chunk_size=16384):
            if not chunk:
                continue
            if len(chunks) + len(chunk) > MAX_HTML_BYTES:
                raise _invalid_page(page, "The HTML response exceeded the 2MB limit.")
            chunks.extend(chunk)
        encoding = response.encoding or "utf-8"
        html = chunks.decode(encoding, errors="replace")
    finally:
        response.close()

    return parse_question_html(html, source, page)


def crawl_manifest(
    root: str | Path,
    manifest_path: str | Path,
    session: requests.Session | None = None,
    delay_seconds: float = 1.0,
) -> int:
    root_path = Path(root)
    database_folder = root_path / "Database"
    seed_path = database_folder / "cbt-question-seed.json"
    manifest_text = Path(manifest_path).read_text(encoding="utf-8")
    pages = plan_pages(manifest_text, ExamCatalog(root_path))
    if not pages:
        raise ValueError("The crawl manifest must contain at least one question page.")

    fetched: list[CbtQuestion] = []
    for target in pages.values():
        if fetched and delay_seconds > 0:
            time.sleep(delay_seconds)
        fetched.append(fetch_question(target, timeout=20.0, session=session))

    existing = {(row.exam_ref, row.number): row for row in ExamCatalog.read_question_seed(root_path)}
    for row in fetched:
        existing[(row.exam_ref, row.number)] = row
    merged = sorted(existing.values(), key=lambda r: (r.exam_ref, r.number))
    ExamCatalog.validate_question_seed(root_path, merged)

    staged = database_folder / f"cbt-question-seed.json.{uuid.uuid4().hex}.tmp"
    try:
        payload = json.dumps([r.to_dict() for r in merged], ensure_ascii=False, indent=2) + "\n"
        staged.write_text(payload, encoding="utf-8")
        os.replace(staged, seed_path)
    finally:
        if staged.exists():
            staged.unlink()

    return len(fetched)
