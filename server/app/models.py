"""Shapes of the data that the API accepts and stores."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

DAYS = 10  # working days in a sprint, Sunday to Thursday

Status = Literal["To do", "Blocked", "In progress", "In CR", "Done"]
OffKind = Literal["off", "shift"]


class TicketFields(BaseModel):
    """What the planner edits on a ticket. `start` is a day index in the sprint."""

    title: str = Field(min_length=1, max_length=200)
    story: str | None = None
    estimate: float = Field(default=1, gt=0, le=30)  # days
    assignee: str | None = None
    start: float | None = Field(default=None, ge=0, lt=DAYS)
    reviewer: str | None = None
    sprint: str | None = None
    status: Status = "To do"

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title is empty")
        return value


class Ticket(TicketFields):
    id: str
    key: str | None = None  # None until the ticket is created in Jira


class StatusChange(BaseModel):
    day: int = Field(ge=0, lt=DAYS)
    status: Status


class History(BaseModel):
    sprint: str
    changes: list[StatusChange]


class TicketCreate(TicketFields):
    history: History | None = None


class TicketPatch(BaseModel):
    """Any subset of the ticket's fields. Merged and validated as a full ticket."""

    title: str | None = None
    story: str | None = None
    estimate: float | None = None
    assignee: str | None = None
    start: float | None = None
    reviewer: str | None = None
    sprint: str | None = None
    status: Status | None = None
    history: History | None = None


class DayOff(BaseModel):
    member: str
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    kind: OffKind | None = None  # None makes the day available again


class Holiday(BaseModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    on: bool


class Notes(BaseModel):
    good: str = Field(default="", max_length=20_000)
    bad: str = Field(default="", max_length=20_000)
    actions: str = Field(default="", max_length=20_000)


PushField = Literal["new", "sprint", "assignee", "estimate", "reviewer", "details"]


class Push(BaseModel):
    version: int  # the plan version that the preview showed
    fields: set[PushField]
