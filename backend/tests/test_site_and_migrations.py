import os
import subprocess
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from app.config import Settings
from app.main import create_app

BACKEND = Path(__file__).resolve().parent.parent


def site_client(tmp_path):
    site = tmp_path / "site"
    (site / "assets").mkdir(parents=True)
    (site / "index.html").write_text("<html>home</html>")
    (site / "assets" / "app.js").write_text("console.log(1)")
    (tmp_path / "secret.txt").write_text("private")
    return TestClient(create_app(Settings(database_url="sqlite://", frontend_dir=site)))


def test_site_serves_files_and_falls_back_to_the_home_page(tmp_path):
    with site_client(tmp_path) as c:
        assert c.get("/").text == "<html>home</html>"
        assert c.get("/assets/app.js").text == "console.log(1)"
        assert c.get("/anything/else").text == "<html>home</html>"
        assert c.get("/api/health").json() == {"status": "ok"}


def test_unknown_api_routes_stay_404_json(tmp_path):
    with site_client(tmp_path) as c:
        for url in ("/api", "/api/nope"):
            r = c.get(url)
            assert r.status_code == 404 and "html" not in r.text


def test_path_tricks_cannot_read_files_outside_the_site(tmp_path):
    with site_client(tmp_path) as c:
        for url in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
            assert "private" not in c.get(url).text


def alembic_config(url):
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "migrations"))
    config.set_main_option("sqlalchemy.url", url)
    return config


def test_migrations_create_and_remove_the_tasks_table(tmp_path):
    url = f"sqlite:///{tmp_path / 'migrated.db'}"
    command.upgrade(alembic_config(url), "head")
    engine = create_engine(url)
    columns = {c["name"] for c in inspect(engine).get_columns("tasks")}
    assert columns == {"id", "title", "done", "priority", "due_date", "created_at"}
    assert any(i["column_names"] == ["due_date"] for i in inspect(engine).get_indexes("tasks"))
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO tasks (title, done, priority, created_at) VALUES ('x', 0, 'low', '2026-01-01')"))
    command.downgrade(alembic_config(url), "base")
    assert "tasks" not in inspect(engine).get_table_names()
    engine.dispose()


def test_offline_migration_prints_sql(tmp_path, capsys):
    command.upgrade(alembic_config(f"sqlite:///{tmp_path / 'x.db'}"), "head", sql=True)
    assert "CREATE TABLE tasks" in capsys.readouterr().out


def test_migrations_take_the_database_url_from_the_environment(tmp_path):
    db = tmp_path / "env.db"
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, capture_output=True, text=True,
        env={**os.environ, "DATABASE_URL": f"sqlite:///{db}"},
    )
    assert result.returncode == 0, result.stderr
    assert db.exists()


def test_engines_for_postgres_and_for_sqlite_files(tmp_path):
    from app.db import make_engine

    postgres = make_engine("postgresql+psycopg://user:pw@localhost/db")  # makes the engine; does not connect
    assert postgres.dialect.name == "postgresql" and postgres.pool._pre_ping is True
    file_db = make_engine(f"sqlite:///{tmp_path / 'f.db'}")
    with file_db.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
    memory = make_engine("sqlite://")
    with memory.connect() as conn:
        assert conn.exec_driver_sql("SELECT 1").scalar() == 1
