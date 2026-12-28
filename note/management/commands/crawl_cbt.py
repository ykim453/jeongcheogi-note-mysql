import json

import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from note.crawler import crawl_manifest


class Command(BaseCommand):
    help = "Crawl permitted public HTTPS CBT question pages from a manifest JSON and update Database/cbt-question-seed.json."

    def add_arguments(self, parser):
        parser.add_argument("manifest_path", type=str, help="Path to the CBT crawl manifest JSON file.")

    def handle(self, *args, **options):
        try:
            count = crawl_manifest(settings.BASE_DIR, options["manifest_path"])
        except (OSError, ValueError, RuntimeError, json.JSONDecodeError, requests.RequestException) as exc:
            raise CommandError(f"CBT crawl failed: {exc}") from exc
        self.stdout.write(f"SQLite seed updated from {count} question pages.")
