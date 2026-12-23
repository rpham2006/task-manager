from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from .db import get_db
from .models import Task
from .schemas import Priority, TaskCreate, TaskOut, TaskPage, TaskUpdate

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

PRIORITY_RANK = case({"high": 3, "medium": 2, "low": 1}, value=Task.priority)


class Status(StrEnum):
    all = "all"
    open = "open"
    done = "done"


class Sort(StrEnum):
    created = "created"
    due = "due"
    priority = "priority"
    title = "title"


class Order(StrEnum):
    asc = "asc"
    desc = "desc"


def escape_like(text: str) -> str:
    """So a search for 100% or a_b matches those characters, not wildcards."""
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def get_task_or_404(db: Session, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(404, f"Task {task_id} not found")
    return task


def sort_columns(sort: Sort, order: Order) -> list:
    direction = (lambda c: c.desc()) if order is Order.desc else (lambda c: c.asc())
    if sort is Sort.due:
        # Tasks without a due date always go last, whichever way the dates are ordered.
        return [Task.due_date.is_(None), direction(Task.due_date)]
    column = {Sort.created: Task.created_at, Sort.priority: PRIORITY_RANK, Sort.title: func.lower(Task.title)}[sort]
    return [direction(column)]


@router.get("", response_model=TaskPage)
def list_tasks(
    db: Annotated[Session, Depends(get_db)],
    status: Status = Status.all,
    priority: Priority | None = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort: Sort = Sort.created,
    order: Order = Order.asc,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> TaskPage:
    conditions = []
    if status is not Status.all:
        conditions.append(Task.done.is_(status is Status.done))
    if priority is not None:
        conditions.append(Task.priority == priority.value)
    if q and q.strip():
        conditions.append(Task.title.ilike(f"%{escape_like(q.strip())}%", escape="\\"))
    total = db.scalar(select(func.count()).select_from(Task).where(*conditions)) or 0
    rows = db.scalars(
        select(Task).where(*conditions).order_by(*sort_columns(sort, order), Task.id).limit(limit).offset(offset)
    ).all()
    return TaskPage(items=rows, total=total, limit=limit, offset=offset)


@router.post("", response_model=TaskOut, status_code=201)
def create_task(payload: TaskCreate, db: Annotated[Session, Depends(get_db)]) -> Task:
    task = Task(title=payload.title, priority=payload.priority.value, due_date=payload.due_date)
    db.add(task)
    db.commit()
    return task


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: int, db: Annotated[Session, Depends(get_db)]) -> Task:
    return get_task_or_404(db, task_id)


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, payload: TaskUpdate, db: Annotated[Session, Depends(get_db)]) -> Task:
    task = get_task_or_404(db, task_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(task, field, value.value if isinstance(value, Priority) else value)
    db.commit()
    return task


@router.delete("/{task_id}", status_code=204)
def delete_task(task_id: int, db: Annotated[Session, Depends(get_db)]) -> Response:
    db.delete(get_task_or_404(db, task_id))
    db.commit()
    return Response(status_code=204)
