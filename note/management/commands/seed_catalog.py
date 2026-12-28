from django.conf import settings
from django.core.management.base import BaseCommand

from note.catalog import ExamCatalog


class Command(BaseCommand):
    help = "Build Database/exam-catalog.sqlite3 from exam-catalog.sql, cbt-question-seed.json, and original-practice.json."

    def handle(self, *args, **options):
        db_path = ExamCatalog.create_packaged_database(settings.BASE_DIR)
        self.stdout.write(f"Packaged SQLite catalog created at {db_path}")
