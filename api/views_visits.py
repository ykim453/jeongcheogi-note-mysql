import hmac
import logging
import re
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt

from api.errors import ApiError, api_endpoint, json_response, parse_json_body
from api.models import StudyVisit, VisitSetting

logger = logging.getLogger(__name__)

KST = ZoneInfo("Asia/Seoul")
SITES = ["note"]
SITE_SET = frozenset(SITES)
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def _clean_code(raw: str | None) -> str:
    if not raw:
        return ""
    return re.sub(r"[\s-]+", "", raw).lower()


def _ensure_setting() -> VisitSetting:
    setting = VisitSetting.objects.filter(pk=1).first()
    if setting is not None:
        return setting
    configured = _clean_code(getattr(settings, "VISITS_READ_CODE", ""))
    code = configured or uuid.uuid4().hex
    if not configured:
        logger.info("Generated initial visit metrics read_code (set VISITS_READ_CODE env var to override).")
    try:
        return VisitSetting.objects.create(id=1, read_code=code, last_purge=None)
    except IntegrityError:
        return VisitSetting.objects.get(pk=1)


def _resolve_expected_code() -> str:
    configured = _clean_code(getattr(settings, "VISITS_READ_CODE", ""))
    if configured:
        return configured
    return _ensure_setting().read_code


@csrf_exempt
@api_endpoint
def visits_record(request):
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")

    body = parse_json_body(request)
    site = body.get("site").strip().lower() if isinstance(body.get("site"), str) else ""
    visitor = body.get("visitor").strip().lower() if isinstance(body.get("visitor"), str) else ""
    if site not in SITE_SET or not UUID_RE.match(visitor):
        raise ApiError(400, "방문 집계 형식이 올바르지 않아요.", "invalid_visit")

    today = datetime.now(KST).date()
    with transaction.atomic():
        setting = _ensure_setting()
        if setting.last_purge is None or setting.last_purge < today:
            StudyVisit.objects.filter(visit_day__lt=today - timedelta(days=89)).delete()
            setting.last_purge = today
            setting.save(update_fields=["last_purge"])

        if not StudyVisit.objects.filter(site=site, visit_day=today, visitor_id=visitor).exists():
            try:
                StudyVisit.objects.create(site=site, visit_day=today, visitor_id=visitor)
            except IntegrityError:
                pass

    return HttpResponse(status=204)


@api_endpoint
def visits_report(request):
    if request.method != "GET":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")

    code = _clean_code(request.GET.get("code"))
    expected = _resolve_expected_code()
    if not code or not hmac.compare_digest(code.encode("utf-8"), expected.encode("utf-8")):
        raise ApiError(403, "조회 코드가 맞지 않습니다.", "denied")

    today = datetime.now(KST).date()
    history_start = today - timedelta(days=89)
    recent_start = today - timedelta(days=29)

    rows = list(
        StudyVisit.objects.filter(visit_day__gte=history_start, visit_day__lte=today).values(
            "site", "visit_day", "visitor_id"
        )
    )

    first_day_by_site: dict[str, dict[str, object]] = {s: {} for s in SITES}
    for row in rows:
        site_map = first_day_by_site.get(row["site"])
        if site_map is not None:
            vid = row["visitor_id"]
            day = row["visit_day"]
            prev = site_map.get(vid)
            if prev is None or day < prev:
                site_map[vid] = day

    site_reports = []
    for site in SITES:
        first_days = first_day_by_site[site]
        site_recent = [r for r in rows if r["site"] == site and r["visit_day"] >= recent_start]

        periods = []
        for days in (1, 7, 30):
            threshold = today - timedelta(days=days)
            all_visitors = set()
            returning_visitors = set()
            for r in site_recent:
                if r["visit_day"] > threshold:
                    vid = r["visitor_id"]
                    all_visitors.add(vid)
                    first = first_days.get(vid)
                    if first is not None and r["visit_day"] > first:
                        returning_visitors.add(vid)
            periods.append(
                {"days": days, "visitors": len(all_visitors), "returning": len(returning_visitors)}
            )

        daily = []
        for offset in range(29, -1, -1):
            day = today - timedelta(days=offset)
            total = 0
            returning = 0
            for r in site_recent:
                if r["visit_day"] == day:
                    total += 1
                    first = first_days.get(r["visitor_id"])
                    if first is not None and day > first:
                        returning += 1
            daily.append({"day": day.isoformat(), "visitors": total, "returning": returning})

        site_reports.append({"site": site, "periods": periods, "daily": daily})

    return json_response({"today": today.isoformat(), "sites": site_reports}, status=200)
