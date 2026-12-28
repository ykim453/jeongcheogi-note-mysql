FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY manage.py ./
COPY config ./config
COPY note ./note
COPY Client ./Client
COPY Database/exam-catalog.sql Database/cbt-question-seed.json Database/original-practice.json ./Database/
COPY Ai/import-schema.json ./Ai/

RUN python manage.py seed_catalog \
    && adduser --disabled-password --gecos "" appuser \
    && chown -R appuser:appuser /app

EXPOSE 8080
USER appuser

CMD ["sh", "-c", "gunicorn config.wsgi:application --bind 0.0.0.0:${PORT:-8080} --workers 1 --threads 8 --timeout 70"]
