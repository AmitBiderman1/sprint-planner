"""HTTP API. Every edit answers with the whole new state."""

import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from .jira import DemoJira
from .models import DayOff, Holiday, Notes, Push, TicketCreate, TicketPatch
from .planner import Planner, PlanError
from .store import Store

ROOT = Path(__file__).resolve().parents[2]
DB = os.environ.get("SPRINT_DB", ROOT / "server" / "data" / "planner.db")


def create_app(db: str | Path = DB, **options) -> FastAPI:
    store = Store(db)
    planner = Planner(store, DemoJira(store), **options)
    app = FastAPI(title="Sprint planner")
    app.state.planner = planner

    @app.exception_handler(PlanError)
    def plan_error(_: Request, error: PlanError):
        return JSONResponse({"detail": str(error)}, error.code)

    @app.exception_handler(ValidationError)
    def bad_ticket(_: Request, error: ValidationError):
        first = error.errors()[0]
        return JSONResponse({"detail": f"{'.'.join(map(str, first['loc']))}: {first['msg']}"}, 422)

    @app.get("/api/state")
    def state():
        return planner.state()

    @app.post("/api/tickets", status_code=201)
    def create_ticket(body: TicketCreate):
        planner.create(body)
        return planner.state()

    @app.patch("/api/tickets/{ticket_id}")
    def patch_ticket(ticket_id: str, body: TicketPatch):
        planner.patch(ticket_id, body)
        return planner.state()

    @app.delete("/api/tickets/{ticket_id}")
    def delete_ticket(ticket_id: str):
        planner.delete(ticket_id)
        return planner.state()

    @app.put("/api/days-off")
    def day_off(body: DayOff):
        planner.day_off(body)
        return planner.state()

    @app.put("/api/holidays")
    def holiday(body: Holiday):
        planner.holiday(body)
        return planner.state()

    @app.post("/api/sprints/{sprint_id}/carry")
    def carry(sprint_id: str):
        planner.carry(sprint_id)
        return planner.state()

    @app.post("/api/sprints/{sprint_id}/clear")
    def clear(sprint_id: str):
        planner.clear(sprint_id)
        return planner.state()

    @app.put("/api/sprints/{sprint_id}/notes", status_code=204)
    def notes(sprint_id: str, body: Notes):
        planner.notes(sprint_id, body)

    @app.post("/api/undo")
    def undo():
        planner.undo()
        return planner.state()

    @app.post("/api/push")
    def push(body: Push):
        failed = planner.push(body)
        return planner.state() | {"failed": failed}

    dist = ROOT / "client" / "dist"
    if dist.is_dir():  # after `npm run build` the server also serves the client
        app.mount("/", StaticFiles(directory=dist, html=True))
    return app
