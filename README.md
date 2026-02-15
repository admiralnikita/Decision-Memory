# Event DNA Engine

Event DNA Engine extracts structured, reusable knowledge ("DNA") from completed
events and adapts it to new events. It combines a Django REST API with a Gemini
AI integration to capture insights, search relevant experience, and track how
well those insights work in practice.

## Quick Start

1) Create and activate a Python virtualenv, then install dependencies.
2) Run migrations and start the server from `prototype/`:

```bash
python3 manage.py migrate
python3 manage.py runserver
```

Base URL: `http://127.0.0.1:8000/api/`

## Environment

Copy `.env.example` to `.env` at repo root and fill values:

```bash
cp .env.example .env
```

Required for prod:
- `SECRET_KEY`
- `ALLOWED_HOSTS`
- `GEMINI_API_KEY`
- `CELERY_BROKER_URL`
- `CELERY_RESULT_BACKEND`

Optional for local dev:
- `DEBUG=1`
- `FRONTEND_BASE_URL` (defaults to `http://localhost:5173`)
- `FLOWER_PORT` (defaults to 5555)
- `FLOWER_BASIC_AUTH` (format: `user:pass`)

## AI Configuration

Gemini is used in the capture and replicate flows.

- Set `GEMINI_API_KEY` in the environment (`.env`).

To verify AI capture quickly:

```bash
python3 manage.py check_ai_capture
```

## Celery & Flower

Start Redis, then run:

```bash
celery -A prototype worker -l info
celery -A prototype flower --port=5555
```

To require basic auth for Flower:

```bash
FLOWER_BASIC_AUTH=user:pass celery -A prototype flower --port=5555
```

## Data Model

- `Event`: context for an event (format, scale, completion status).
- `DNARecord`: atomic insight extracted from a completed event.
- `DNAUsage`: links DNA to a target event and stores adaptation and score.

## Core Flow

1) Create an `Event`.
2) Mark it `is_completed=true`.
3) POST raw text to `/api/events/<id>/capture/` to create DNA records.
4) Search relevant DNA by scale/format with `/api/dna/search/`.
5) Adapt selected DNA to a target event with `/api/events/<id>/replicate/`.
6) Score the result by PATCHing `/api/dna_usages/<id>/`.

## Seed Test Data

Mass-generate events, DNA records, and usages:

```bash
python3 manage.py seed_data --events 40 --dna-per-event 25 --usages-per-event 15
```

## API Endpoints

### Events (CRUD)

- `GET /api/events/`
- `POST /api/events/`
- `GET /api/events/<id>/`
- `PUT/PATCH /api/events/<id>/`
- `DELETE /api/events/<id>/`

Example create:

```bash
curl -X POST http://127.0.0.1:8000/api/events/ \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Global Tech Summit 2024",
    "description": "Крупная конференция для разработчиков.",
    "event_format": "OFFLINE",
    "attendees_count": 1110,
    "date": "2024-12-15",
    "is_completed": true
  }'
```

### DNA Capture

- `POST /api/events/<id>/capture/`

```bash
curl -X POST http://127.0.0.1:8000/api/events/1/capture/ \
  -H "Content-Type: application/json" \
  -d '{
    "raw_text": "Global Tech Summit 2024 - Крупная конференция для разработчиков."
  }'
```

### DNA Search

- `GET /api/dna/search/?target_event_id=<id>&q=<text>`

```bash
curl -X GET "http://127.0.0.1:8000/api/dna/search/?target_event_id=2&q=logistics"
```

### DNA Replicate

- `POST /api/events/<id>/replicate/`

```bash
curl -X POST http://127.0.0.1:8000/api/events/2/replicate/ \
  -H "Content-Type: application/json" \
  -d '{
    "dna_record_ids": [5, 6, 7]
  }'
```

### DNA Usage Update

- `PATCH /api/dna_usages/<id>/`

```bash
curl -X PATCH http://127.0.0.1:8000/api/dna_usages/505/ \
  -H "Content-Type: application/json" \
  -d '{
    "efficiency_score": 8
  }'
```

## Testing

Run unit tests from `prototype/`:

```bash
python3 manage.py test
```

## Troubleshooting

- If AI requests fail, verify the API key and network access.
- If endpoints return 400 for capture, check that the event is completed.
- If responses are empty, ensure your data matches scale/format filters.
