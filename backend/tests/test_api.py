"""Blackbox tests: only the HTTP API, judged by what a client sees."""

import pytest


# ---------- create, read, update, delete ----------
def test_create_returns_the_task_with_defaults(client):
    r = client.post("/api/tasks", json={"title": "  Write report "})
    assert r.status_code == 201
    task = r.json()
    assert task["title"] == "Write report" and task["done"] is False
    assert task["priority"] == "medium" and task["due_date"] is None
    assert task["id"] >= 1 and "T" in task["created_at"]


def test_create_accepts_priority_and_due_date(client):
    task = client.post("/api/tasks", json={"title": "x", "priority": "high", "due_date": "2026-12-31"}).json()
    assert task["priority"] == "high" and task["due_date"] == "2026-12-31"


def test_get_one_task_and_404_for_unknown_ids(client, make_task):
    task = make_task()
    assert client.get(f"/api/tasks/{task['id']}").json() == task
    r = client.get("/api/tasks/9999")
    assert r.status_code == 404 and r.json() == {"detail": "Task 9999 not found"}


def test_patch_changes_only_the_fields_sent(client, make_task):
    task = make_task("Original", priority="low", due_date="2026-06-01")
    r = client.patch(f"/api/tasks/{task['id']}", json={"done": True})
    assert r.status_code == 200
    assert r.json() == {**task, "done": True}


def test_patch_can_change_every_field_and_clear_the_due_date(client, make_task):
    task = make_task(due_date="2026-06-01")
    r = client.patch(f"/api/tasks/{task['id']}", json={"title": "New", "priority": "high", "done": True, "due_date": None})
    assert r.json()["title"] == "New" and r.json()["priority"] == "high"
    assert r.json()["done"] is True and r.json()["due_date"] is None
    assert client.get(f"/api/tasks/{task['id']}").json() == r.json()


def test_empty_patch_changes_nothing(client, make_task):
    task = make_task()
    assert client.patch(f"/api/tasks/{task['id']}", json={}).json() == task


def test_patch_and_delete_unknown_ids_are_404(client):
    assert client.patch("/api/tasks/9999", json={"done": True}).status_code == 404
    assert client.delete("/api/tasks/9999").status_code == 404


def test_delete_removes_the_task(client, make_task):
    task = make_task()
    r = client.delete(f"/api/tasks/{task['id']}")
    assert r.status_code == 204 and r.content == b""
    assert client.get(f"/api/tasks/{task['id']}").status_code == 404
    assert client.get("/api/tasks").json()["total"] == 0


# ---------- bad input ----------
@pytest.mark.parametrize("body", [
    {}, {"title": ""}, {"title": "   "}, {"title": "x" * 201}, {"title": 5}, {"title": None},
    {"title": "x", "priority": "urgent"}, {"title": "x", "due_date": "tomorrow"},
    {"title": "x", "due_date": "1999-01-01"}, {"title": "x", "due_date": "2200-01-01"},
])
def test_create_refuses_bad_input(client, body):
    r = client.post("/api/tasks", json=body)
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)
    assert client.get("/api/tasks").json()["total"] == 0


@pytest.mark.parametrize("body", [
    {"title": None}, {"done": None}, {"priority": None}, {"title": ""}, {"priority": "nope"},
    {"done": "maybe"}, {"due_date": "31/12/2026"},
])
def test_patch_refuses_bad_input_and_changes_nothing(client, make_task, body):
    task = make_task()
    assert client.patch(f"/api/tasks/{task['id']}", json=body).status_code == 422
    assert client.get(f"/api/tasks/{task['id']}").json() == task


def test_validation_message_names_the_field(client):
    assert client.post("/api/tasks", json={"title": ""}).json()["detail"].startswith("title: ")


def test_a_missing_body_gives_a_plain_message(client):
    r = client.post("/api/tasks")
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


def test_non_numeric_id_is_422(client):
    assert client.get("/api/tasks/abc").status_code == 422


@pytest.mark.parametrize("query", [
    "limit=0", "limit=101", "limit=x", "offset=-1", "offset=100001", "status=maybe", "priority=urgent",
    "sort=colour", "order=sideways", f"q={'x' * 101}",
])
def test_list_refuses_bad_query_values(client, query):
    assert client.get(f"/api/tasks?{query}").status_code == 422


# ---------- list: filter, search, sort, page ----------
@pytest.fixture
def sample(make_task):
    return {
        "a": make_task("Alpha report", priority="low", due_date="2026-03-01"),
        "b": make_task("bravo Call", priority="high"),
        "c": make_task("Charlie 100% done", priority="medium", due_date="2026-01-15"),
        "d": make_task("delta_task", priority="high", due_date="2026-02-10"),
    }


def titles(client, query=""):
    return [t["title"] for t in client.get(f"/api/tasks?{query}").json()["items"]]


def test_list_defaults_to_oldest_first_with_paging_info(client, sample):
    page = client.get("/api/tasks").json()
    assert [t["id"] for t in page["items"]] == [sample[k]["id"] for k in "abcd"]
    assert (page["total"], page["limit"], page["offset"]) == (4, 20, 0)


def test_filter_by_status(client, sample):
    client.patch(f"/api/tasks/{sample['b']['id']}", json={"done": True})
    assert titles(client, "status=done") == ["bravo Call"]
    assert titles(client, "status=open") == ["Alpha report", "Charlie 100% done", "delta_task"]
    assert len(titles(client, "status=all")) == 4


def test_filter_by_priority_and_combined_filters(client, sample):
    assert titles(client, "priority=high") == ["bravo Call", "delta_task"]
    client.patch(f"/api/tasks/{sample['d']['id']}", json={"done": True})
    assert titles(client, "priority=high&status=open") == ["bravo Call"]


def test_search_ignores_case_trims_and_matches_part_of_a_title(client, sample):
    assert titles(client, "q=CALL") == ["bravo Call"]
    assert titles(client, "q=%20report%20") == ["Alpha report"]
    assert titles(client, "q=nothing") == []


def test_search_treats_percent_and_underscore_as_plain_characters(client, sample):
    assert titles(client, "q=100%25") == ["Charlie 100% done"]
    assert titles(client, "q=a_t") == ["delta_task"]
    assert titles(client, "q=%25") == ["Charlie 100% done"]
    assert titles(client, "q=_") == ["delta_task"]


def test_blank_search_is_ignored(client, sample):
    assert len(titles(client, "q=%20%20")) == 4
    assert len(titles(client, "q=")) == 4


def test_sort_by_title_ignores_case(client, sample):
    assert titles(client, "sort=title") == ["Alpha report", "bravo Call", "Charlie 100% done", "delta_task"]
    assert titles(client, "sort=title&order=desc")[0] == "delta_task"


def test_sort_by_priority_puts_high_first_when_descending(client, sample):
    desc = [t["priority"] for t in client.get("/api/tasks?sort=priority&order=desc").json()["items"]]
    assert desc == ["high", "high", "medium", "low"]
    asc = [t["priority"] for t in client.get("/api/tasks?sort=priority").json()["items"]]
    assert asc == ["low", "medium", "high", "high"]


def test_sort_by_priority_keeps_creation_order_within_a_priority(client, sample):
    assert titles(client, "sort=priority&order=desc")[:2] == ["bravo Call", "delta_task"]


def test_sort_by_due_date_always_puts_undated_tasks_last(client, sample):
    assert titles(client, "sort=due") == ["Charlie 100% done", "delta_task", "Alpha report", "bravo Call"]
    assert titles(client, "sort=due&order=desc") == ["Alpha report", "delta_task", "Charlie 100% done", "bravo Call"]


def test_sort_by_created_descending_is_newest_first(client, sample):
    assert titles(client, "sort=created&order=desc")[0] == "delta_task"


def test_pagination_pages_add_up_and_total_ignores_the_page(client, make_task):
    for i in range(7):
        make_task(f"task {i}")
    first = client.get("/api/tasks?limit=3").json()
    second = client.get("/api/tasks?limit=3&offset=3").json()
    last = client.get("/api/tasks?limit=3&offset=6").json()
    beyond = client.get("/api/tasks?limit=3&offset=50").json()
    assert [len(p["items"]) for p in (first, second, last, beyond)] == [3, 3, 1, 0]
    assert all(p["total"] == 7 for p in (first, second, last, beyond))
    seen = [t["id"] for p in (first, second, last) for t in p["items"]]
    assert seen == sorted(set(seen)) and len(seen) == 7


def test_total_counts_only_matching_tasks(client, sample):
    page = client.get("/api/tasks?priority=high&limit=1").json()
    assert page["total"] == 2 and len(page["items"]) == 1


# ---------- app-level ----------
def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_security_headers_are_set(client):
    h = client.get("/api/health").headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
    assert "default-src 'self'" in h["content-security-policy"] and h["referrer-policy"] == "no-referrer"


def test_api_docs_page_is_available_without_the_strict_policy(client):
    r = client.get("/api/docs")
    assert r.status_code == 200 and "content-security-policy" not in r.headers
    assert client.get("/api/openapi.json").status_code == 200
