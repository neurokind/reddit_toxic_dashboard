# Сборка Docker-образа и запуск дашборда

## Что понадобится

- Установленный [Docker](https://docs.docker.com/get-docker/) (и при использовании Compose — Docker Compose V2, обычно идёт вместе с Docker Desktop).
- Файл данных `reddit_context_predictions.parquet` в корне проекта (он копируется в образ при сборке и по умолчанию подключается в `docker-compose` через том).

## Сборка образа

В каталоге проекта (где лежат `Dockerfile` и `reddit_context_predictions.parquet`):

```bash
docker build -t reddit-dashboard:latest .
```

- **`-t reddit-dashboard:latest`** — имя и тег образа; при желании замените на своё (например `reddit-dashboard:1.0`).

Если при сборке возникает ошибка из‑за отсутствия parquet, положите файл в корень проекта или временно скорректируйте `Dockerfile` (строка `COPY reddit_context_predictions.parquet`).

## Запуск из образа

Минимальный запуск (порт приложения внутри контейнера — **8000**):

```bash
docker run --rm -p 8000:8000 reddit-dashboard:latest
```

Откройте в браузере: **http://localhost:8000**

### Подмена файла данных без пересборки

Если нужно смонтировать другой parquet с хоста:

```bash
docker run --rm -p 8000:8000 ^
  -v "%CD%\reddit_context_predictions.parquet:/app/reddit_context_predictions.parquet:ro" ^
  -e REDDIT_PARQUET_PATH=/app/reddit_context_predictions.parquet ^
  reddit-dashboard:latest
```

В **PowerShell** путь к файлу укажите явно, например:

```powershell
docker run --rm -p 8000:8000 `
  -v "${PWD}/reddit_context_predictions.parquet:/app/reddit_context_predictions.parquet:ro" `
  -e REDDIT_PARQUET_PATH=/app/reddit_context_predictions.parquet `
  reddit-dashboard:latest
```

Переменная **`REDDIT_PARQUET_PATH`** задаёт путь к parquet внутри контейнера (в образе по умолчанию `/app/reddit_context_predictions.parquet`).

## Запуск через Docker Compose

Из корня проекта:

```bash
docker compose up --build
```

- Соберёт образ, поднимет сервис `web`, пробросит **8000:8000**.
- В `docker-compose.yml` parquet монтируется с хоста только для чтения — можно обновлять данные на диске и перезапускать контейнер.

Остановка: `Ctrl+C` или в другом терминале `docker compose down`.

## Краткая проверка

После старта контейнера запрос к API:

```bash
curl http://localhost:8000/api/health
```

В ответе должны быть поля вроде `status`, `rows`, `path`.
