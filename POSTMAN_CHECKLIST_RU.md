# Postman чек-лист для жюри

Перед стартом запусти сервер:
```bash
python3 manage.py runserver
```

## 1) Список событий (найти target_event_id)
GET
```
http://127.0.0.1:8000/api/events/
```
Ожидание: список событий. Нужен `id` планируемого (`is_completed=false`).

## 2) Поиск DNA с объяснениями
GET
```
http://127.0.0.1:8000/api/dna/search/?target_event_id=72
```
Ожидание:
- `results` массив
- у каждого элемента `explanation.status`, `explanation.score`

## 3) Decision (выбор лучшего инсайта)
POST
```
http://127.0.0.1:8000/api/events/72/decision/
```
Body (JSON):
```json
{"top_k": 3}
```
Ожидание:
- `candidates` список
- `recommendation.winner_id`
- `recommendation.why` причины

## 4) Simulate (сравнение стратегий)
POST
```
http://127.0.0.1:8000/api/events/72/simulate/
```
Body (JSON):
```json
{
  "options": [
    {"label": "Option A", "dna_record_ids": [689, 685]},
    {"label": "Option B", "dna_record_ids": [691, 692]}
  ]
}
```
Ожидание:
- `ranked_groups` список
- `decision_trace` список
- у каждого group: `group_status`, `group_score`, `coverage`, `group_trace`
- `winner` есть

## 5) Replicate (AI-адаптация)
POST
```
http://127.0.0.1:8000/api/events/72/replicate/
```
Body (JSON):
```json
{"dna_record_ids": [689]}
```
Ожидание:
- `usages` массив
- `adaptation_notes` с текстом (и WARNING, если insight RISKY)

## 6) Проверка AI-слоя (серверный вызов)
Terminal:
```bash
python3 manage.py check_ai_capture
```
Ожидание: `Created DNARecords: 1` или `Skipped records` (если дубликат).

Примечание: замените ID (72, 689, 685, 691, 692) на актуальные из вашей базы.
