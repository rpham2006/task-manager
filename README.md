# Task Manager

A small full-stack task app: a FastAPI + PostgreSQL REST API and a React + TypeScript front end. Tasks have a priority and an optional due date, and the list can be filtered, searched, sorted and paged.

![CI](https://github.com/rpham2006/task-manager/actions/workflows/ci.yml/badge.svg)

**Live demo:** https://task-manager-vqjd.onrender.com (Render free plan: the first visit after a quiet spell takes about a minute to wake up, and tasks reset when the service restarts because the demo uses a SQLite file. CI tests the same code on Postgres.)

## What it shows

- **REST API design:** separate create, update and output models; partial updates with `PATCH`; proper 404 and 422 answers with readable messages; filtering, case-insensitive search (with `%` and `_` treated as plain text), sorting and offset paging. Interactive docs at `/api/docs`.
- **Database:** SQLAlchemy 2 models, Alembic migrations, a database-level check on priority. Runs on SQLite locally and PostgreSQL in CI and production.
- **Testing:** pytest and Vitest, both held at 100% line and branch coverage. Backend tests cover units (whitebox) and the HTTP API as a client sees it (blackbox).
- **CI:** GitHub Actions runs the backend tests and migrations against a real Postgres, the frontend lint, tests and build, and a Docker image build on every push.
- **Front end:** TypeScript, controlled forms, debounced search, stale-response protection so a slow answer never overwrites a newer one, and inline editing with keyboard support.

## Run it locally

Backend (port 8002):

```bash
cd backend
python -m venv .venv
.venv/bin/pip install -r requirements-dev.txt      # on Windows: .venv\Scripts\pip
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --port 8002
```

Front end (port 5175, proxies `/api` to the backend):

```bash
cd frontend
npm install
npm run dev
```

## Run the tests

```bash
cd backend && python -m pytest        # add TEST_DATABASE_URL=postgresql+psycopg://... to use Postgres
cd frontend && npm test
```

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/tasks` | List. Query: `status` (all/open/done), `priority`, `q`, `sort` (created/due/priority/title), `order`, `limit` (1-100), `offset` |
| POST | `/api/tasks` | Create (`title`, optional `priority`, `due_date`) |
| GET | `/api/tasks/{id}` | One task |
| PATCH | `/api/tasks/{id}` | Change only the fields sent; `due_date: null` clears it |
| DELETE | `/api/tasks/{id}` | Delete |
| GET | `/api/health` | Health check |

## Design notes

- Sorting by due date always puts tasks with no date last, in either direction, and every sort ends with the id so pages never repeat or skip a task.
- Filtering, sorting and paging happen in the database, not in the browser, so the page size stays small however many tasks exist.
- The tests are committed in this project so CI can run them.

## Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Database to use. `postgres://` URLs are accepted. Defaults to a local SQLite file. |
| `FRONTEND_DIR` | Folder with the built website to serve. Set by the Dockerfile. |

There are no accounts, so there are no secrets to manage. See `.env.example`.
