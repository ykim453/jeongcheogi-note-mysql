from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from note.static_exporter import export_static_site


class Command(BaseCommand):
    help = "Export verified public static study assets (index.html, hashed app.js, round JSONs) to an output directory."

    def add_arguments(self, parser):
        parser.add_argument("output_dir", type=str, help="Dedicated output directory for static site assets.")

    def handle(self, *args, **options):
        try:
            summary = export_static_site(settings.BASE_DIR, options["output_dir"])
        except (OSError, ValueError, RuntimeError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(summary)
