import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

EMPTY_NOTEBOOK_PAYLOAD = '{"bank":{},"records":{},"studyHistory":{}}'


class Notebook(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        primary_key=True,
        related_name="notebook",
    )
    payload = models.TextField(default=EMPTY_NOTEBOOK_PAYLOAD)
    revision = models.BigIntegerField(default=0)
    generation = models.UUIDField(default=uuid.uuid4)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "notebooks"


class StudyDocument(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="study_documents",
    )
    client_key = models.CharField(max_length=128, null=True, blank=True)
    file_name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=64)
    byte_size = models.BigIntegerField()
    storage_path = models.CharField(max_length=255)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "study_documents"
        indexes = [
            models.Index(fields=["user", "client_key"], name="idx_study_doc_user_client"),
        ]


class StudyVisit(models.Model):
    site = models.CharField(max_length=32)
    visit_day = models.DateField(db_index=True)
    visitor_id = models.CharField(max_length=36)

    class Meta:
        db_table = "study_visits"
        constraints = [
            models.UniqueConstraint(
                fields=["site", "visit_day", "visitor_id"],
                name="uniq_study_visit_site_day_visitor",
            ),
        ]


class VisitSetting(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    read_code = models.CharField(max_length=64)
    last_purge = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "visit_settings"


class AiDailyUsage(models.Model):
    usage_date = models.DateField()
    actor_key = models.CharField(max_length=128)
    count = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "ai_daily_usage"
        constraints = [
            models.UniqueConstraint(
                fields=["usage_date", "actor_key"],
                name="uniq_ai_daily_usage_date_actor",
            ),
        ]
