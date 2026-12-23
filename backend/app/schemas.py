"""What the API accepts and returns. Create, update and output are separate models on purpose."""

from datetime import date, datetime
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
DueDate = Annotated[date, Field(ge=date(2000, 1, 1), le=date(2100, 12, 31))]


class Priority(StrEnum):
    low = "low"
    medium = "medium"
    high = "high"


class TaskCreate(BaseModel):
    title: Title
    priority: Priority = Priority.medium
    due_date: DueDate | None = None


class TaskUpdate(BaseModel):
    """Only the fields sent are changed. due_date may be null to clear it; the others may not."""

    title: Title | None = None
    done: bool | None = None
    priority: Priority | None = None
    due_date: DueDate | None = None

    @model_validator(mode="after")
    def reject_null_for_required_fields(self) -> "TaskUpdate":
        for name in ("title", "done", "priority"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    done: bool
    priority: Priority
    due_date: date | None
    created_at: datetime


class TaskPage(BaseModel):
    items: list[TaskOut]
    total: int
    limit: int
    offset: int
