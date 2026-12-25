from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

ALL = ["new", "sprint", "assignee", "estimate", "reviewer", "details"]


class Clock:
    now = date(2026, 12, 25)  # a Friday: sprint 26 just ended, sprint 27 starts on Sunday

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def api(clock):
    return TestClient(create_app(":memory:", today=clock))


def ticket(state, key):
    return next(t for t in state["tickets"] if t["key"] == key or t["title"] == key)


def push(api, fields=ALL):
    return api.post("/api/push", json={"version": api.get("/api/state").json()["version"], "fields": fields})


def test_demo_starts_with_only_the_upcoming_plan_unpushed(api):
    s = api.get("/api/state").json()
    assert [x["start"] for x in s["sprints"]] == ["2026-12-13", "2026-12-27"]
    assert len(s["changes"]) == 6
    assert all(set(c["fields"]) <= {"sprint", "assignee", "reviewer"} for c in s["changes"])


def test_push_writes_everything_and_leaves_nothing_to_push(api):
    s = push(api).json()
    assert s["changes"] == [] and s["failed"] == []
    assert len(s["baselines"]["s2"]) == 6


def test_push_only_writes_the_chosen_fields(api):
    s = push(api, ["sprint"]).json()
    assert all("sprint" not in c["fields"] and "assignee" in c["fields"] for c in s["changes"])


def test_push_refuses_an_outdated_preview(api):
    version = api.get("/api/state").json()["version"]
    api.patch("/api/tickets/t211", json={"estimate": 5})
    assert api.post("/api/push", json={"version": version, "fields": ALL}).status_code == 409


def test_new_ticket_gets_its_key_on_push(api):
    body = {"title": "New one", "sprint": "s2", "assignee": "grace", "start": 2, "estimate": 2}
    s = api.post("/api/tickets", json=body).json()
    assert ticket(s, "New one")["key"] is None
    s = push(api).json()
    assert ticket(s, "New one")["key"] == "DEMO-232"
    assert not s["canUndo"]  # undoing past a creation would create it twice


def test_undo_restores_the_plan_but_not_jira(api):
    push(api)
    api.patch("/api/tickets/t211", json={"estimate": 5})
    push(api)
    s = api.post("/api/undo").json()
    assert ticket(s, "DEMO-211")["estimate"] == 3
    assert s["changes"] == [{"ticket": "t211", "new": False, "fields": {"estimate": [5, 3]}}]


def test_an_edit_that_changes_nothing_is_not_an_undo_step(api):
    assert not api.patch("/api/tickets/t211", json={"estimate": 3}).json()["canUndo"]


def test_moving_to_another_sprint_drops_the_day_and_keeps_the_rest(api):
    t = ticket(api.patch("/api/tickets/t203", json={"sprint": "s2"}).json(), "DEMO-203")
    assert (t["sprint"], t["start"], t["assignee"], t["reviewer"]) == ("s2", None, "clara", "emma")


def test_back_to_the_backlog_clears_person_and_day(api):
    t = ticket(api.patch("/api/tickets/t211", json={"sprint": None}).json(), "DEMO-211")
    assert (t["assignee"], t["start"]) == (None, None)


def test_nobody_reviews_their_own_ticket(api):
    assert ticket(api.patch("/api/tickets/t211", json={"assignee": "ben"}).json(), "DEMO-211")["reviewer"] is None


def test_baseline_freezes_when_the_sprint_starts(api, clock):
    push(api)
    clock.now = date(2026, 12, 28)
    api.patch("/api/tickets/t211", json={"estimate": 8})
    assert push(api).json()["baselines"]["s2"]["t211"]["estimate"] == 3


def test_carry_moves_only_unfinished_tickets_and_the_retro_keeps_them(api):
    s = api.post("/api/sprints/s1/carry").json()
    assert [t["key"] for t in s["tickets"] if t["sprint"] == "s1"] == ["DEMO-201", "DEMO-204", "DEMO-206", "DEMO-209"]
    assert "t202" in s["baselines"]["s1"] and "t202" in s["history"]["s1"]


def test_active_sprint_cannot_be_cleared(api):
    assert api.post("/api/sprints/s1/clear").status_code == 409
    s = api.post("/api/sprints/s2/clear").json()
    assert not [t for t in s["tickets"] if t["sprint"] == "s2"]


def test_history_is_sorted_and_sets_the_status(api):
    changes = [{"day": 7, "status": "Blocked"}, {"day": 6, "status": "In progress"}, {"day": 8, "status": "Blocked"}]
    s = api.patch("/api/tickets/t208", json={"history": {"sprint": "s1", "changes": changes}}).json()
    assert s["history"]["s1"]["t208"] == [{"day": 6, "status": "In progress"}, {"day": 7, "status": "Blocked"}]
    assert ticket(s, "DEMO-208")["status"] == "Blocked"


def test_holiday_keeps_shifts(api):
    api.put("/api/days-off", json={"member": "ben", "date": "2026-12-28", "kind": "shift"})
    s = api.put("/api/holidays", json={"date": "2026-12-28", "on": True}).json()
    assert len(s["off"]) == 7 and s["off"]["ben|2026-12-28"] == "shift"
    s = api.put("/api/holidays", json={"date": "2026-12-28", "on": False}).json()
    assert s["off"] == {"ben|2026-12-28": "shift"}


def test_only_unpushed_tickets_can_be_deleted(api):
    assert api.delete("/api/tickets/t211").status_code == 409
    new = ticket(api.post("/api/tickets", json={"title": "Oops"}).json(), "Oops")
    assert api.delete(f"/api/tickets/{new['id']}").status_code == 200


@pytest.mark.parametrize("body", [
    {"title": "  "}, {"estimate": 0}, {"estimate": None}, {"assignee": "nobody"}, {"sprint": "s9"}, {"start": 10}, {"status": "Maybe"},
])
def test_bad_values_are_refused_and_change_nothing(api, body):
    before = api.get("/api/state").json()
    assert api.patch("/api/tickets/t211", json=body).status_code in (404, 422)
    assert api.get("/api/state").json() == before


def test_notes_and_plan_survive_a_restart(tmp_path, clock):
    db = tmp_path / "p.db"
    first = TestClient(create_app(db, today=clock))
    first.put("/api/sprints/s1/notes", json={"good": "Fast reviews"})
    first.patch("/api/tickets/t211", json={"estimate": 4})
    s = TestClient(create_app(db, today=clock)).get("/api/state").json()
    assert s["notes"]["s1"]["good"] == "Fast reviews" and ticket(s, "DEMO-211")["estimate"] == 4
