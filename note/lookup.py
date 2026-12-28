from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass

import requests

from note.catalog import CbtQuestion, ExamCatalog
from note.crawler import CrawlTarget, fetch_question, plan_pages

logger = logging.getLogger("note")


@dataclass(frozen=True)
class CbtLookupResult:
    question: CbtQuestion | None
    unavailable: bool = False


class CbtQuestionLookup:
    def __init__(
        self,
        catalog: ExamCatalog,
        source_manifest_json: str | None = None,
        session: requests.Session | None = None,
    ):
        self._catalog = catalog
        self._session = session
        self._fetch_lock = threading.Lock()
        self._next_fetch: float = 0.0
        self._cache: dict[tuple[int, int], tuple[float, CbtLookupResult]] = {}
        self._cache_lock = threading.Lock()

        try:
            manifest = source_manifest_json if (source_manifest_json and source_manifest_json.strip()) else '{"sources":[]}'
            self._pages: dict[tuple[int, int], CrawlTarget] = plan_pages(manifest, catalog)
        except (ValueError, json.JSONDecodeError) as exc:
            logger.warning(
                "CBT live sources disabled because the configured manifest is invalid (%s).",
                type(exc).__name__,
            )
            self._pages = {}

    @property
    def configured_question_count(self) -> int:
        return len(self._pages)

    def _get_cached(self, key: tuple[int, int]) -> CbtLookupResult | None:
        now = time.monotonic()
        with self._cache_lock:
            entry = self._cache.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if now >= expires_at:
                del self._cache[key]
                return None
            return value

    def _set_cached(self, key: tuple[int, int], result: CbtLookupResult, ttl_seconds: float) -> CbtLookupResult:
        with self._cache_lock:
            self._cache[key] = (time.monotonic() + ttl_seconds, result)
        return result

    def lookup(self, exam_ref: int, number: int) -> CbtLookupResult:
        saved = self._catalog.find_question(exam_ref, number)
        if saved is not None:
            return CbtLookupResult(saved)

        key = (exam_ref, number)
        target = self._pages.get(key)
        if target is None:
            return CbtLookupResult(None)

        cached = self._get_cached(key)
        if cached is not None:
            return cached

        if not self._fetch_lock.acquire(blocking=False):
            return CbtLookupResult(None, unavailable=True)

        try:
            cached = self._get_cached(key)
            if cached is not None:
                return cached

            delay = self._next_fetch - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            self._next_fetch = time.monotonic() + 1.0

            question = fetch_question(target, timeout=3.0, session=self._session)
            return self._set_cached(key, CbtLookupResult(question), ttl_seconds=15 * 60)
        except (requests.RequestException, ValueError, OSError) as exc:
            logger.warning("CBT source failed for %s/%s (%s).", exam_ref, number, type(exc).__name__)
            return self._set_cached(key, CbtLookupResult(None, unavailable=True), ttl_seconds=20)
        finally:
            self._fetch_lock.release()
