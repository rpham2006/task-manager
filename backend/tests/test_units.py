"""Whitebox tests: small pieces on their own, including every branch."""

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app import config
from app.config import default_frontend_dir, load_settings, normalize_database_url
from app.models import Task
from app.routes import Order, Sort, escape_like, sort_columns
from app.schemas import TaskCreate, TaskUpdate


def test_escape_like_neutralises_wildcards_and_backslashes():
    assert escape_like("plain") == "plain"
    assert escape_like("100%") == "100\\%"
    assert escape_like("a_b") == "a\\_b"
    assert escape_like("c:\\dir") == "c:\\\\dir"


@pytest.mark.parametrize("sort", list(Sort))
@pytest.mark.parametrize("order", list(Order))
def test_sort_columns_always_returns_something_orderable(sort, order):
    columns = sort_columns(sort, order)
    assert len(columns) == (2 if sort is Sort.due else 1)


def test_sorting_by_due_puts_missing_dates_first_in_the_sort_key_so_they_end_last():
    first, second = sort_columns(Sort.due, Order.desc)
    assert "IS NULL" in str(first)
    assert "DESC" in str(second)


def test_normalize_database_url_names_the_driver():
    assert normalize_database_url("postgres://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("postgresql://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("postgresql+psycopg://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("sqlite:///x.db") == "sqlite:///x.db"


def test_load_settings_reads_the_environment(tmp_path):
    settings = load_settings({"DATABASE_URL": "postgres://u:p@h/db", "FRONTEND_DIR": str(tmp_path)})
    assert settings.database_url.startswith("postgresql+psycopg://")
    assert settings.frontend_dir == tmp_path


def test_load_settings_defaults_to_a_local_sqlite_file():
    settings = load_settings({})
    assert settings.database_url == config.DEFAULT_DATABASE_URL and settings.database_url.endswith("tasks.db")
    assert settings.frontend_dir == default_frontend_dir()


def test_default_frontend_dir_only_exists_when_the_site_is_built(monkeypatch):
    monkeypatch.setattr("app.config.Path.is_dir", lambda self: False)
    assert default_frontend_dir() is None
    monkeypatch.setattr("app.config.Path.is_dir", lambda self: True)
    assert default_frontend_dir().name == "dist"


def test_create_schema_trims_titles_and_defaults():
    task = TaskCreate(title="  buy milk  ")
    assert task.title == "buy milk" and task.priority == "medium" and task.due_date is None


@pytest.mark.parametrize("title", ["", "   ", "x" * 201])
def test_create_schema_rejects_bad_titles(title):
    with pytest.raises(ValidationError):
        TaskCreate(title=title)


@pytest.mark.parametrize("due", ["1999-12-31", "2101-01-01", "not-a-date", "2026-02-30"])
def test_create_schema_rejects_bad_dates(due):
    with pytest.raises(ValidationError):
        TaskCreate(title="x", due_date=due)


def test_update_schema_tracks_which_fields_were_sent():
    update = TaskUpdate(done=True)
    assert update.model_dump(exclude_unset=True) == {"done": True}
    assert TaskUpdate().model_dump(exclude_unset=True) == {}


def test_update_schema_allows_clearing_the_due_date_only():
    assert TaskUpdate(due_date=None).model_dump(exclude_unset=True) == {"due_date": None}
    for field in ("title", "done", "priority"):
        with pytest.raises(ValidationError, match="cannot be null"):
            TaskUpdate(**{field: None})


def test_database_refuses_an_unknown_priority(app):
    from sqlalchemy.exc import IntegrityError

    with app.state.sessionmaker() as db:
        db.add(Task(title="x", priority="urgent"))
        with pytest.raises(IntegrityError):
            db.commit()


def test_created_at_is_filled_in_by_the_model(app):
    with app.state.sessionmaker() as db:
        db.add(Task(title="x"))
        db.commit()
        task = db.scalar(select(Task))
        assert task.created_at is not None and task.done is False and task.priority == "medium"
