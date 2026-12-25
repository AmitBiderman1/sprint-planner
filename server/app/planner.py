"""The planning rules: edit the plan, compare it with Jira, push, undo."""

import copy
from collections.abc import Callable
from contextlib import contextmanager
from datetime import date
from threading import RLock
from uuid import uuid4

from .jira import Jira
from .models import DayOff, History, Holiday, Notes, Push, Ticket, TicketCreate, TicketPatch
from .seed import demo
from .store import Store

SYNCED = ("title", "story", "status", "sprint", "assignee", "estimate", "reviewer")
DETAILS = {"title", "story", "status"}


class PlanError(Exception):
    def __init__(self, message: str, code: int = 422):
        super().__init__(message)
        self.code = code


class Planner:
    def __init__(self, store: Store, jira: Jira, today: Callable[[], date] = date.today):
        self.store, self.jira, self.today = store, jira, today
        self.lock = RLock()
        if store.get("plan") is None:
            for name, body in demo(today()).items():
                store.put(name, body)
            store.db.commit()

    # ---------- reading ----------

    def state(self) -> dict:
        with self.lock:
            plan = self.store.get("plan")
            return {
                "version": self.store.get("version"), "canUndo": self.store.can_undo(),
                "team": self.jira.users(), "stories": self.jira.stories(), "sprints": self.jira.sprints(),
                **plan,
                "baselines": self.store.get("baselines"), "notes": self.store.get("notes"),
                "changes": self._changes(plan),
            }

    def _changes(self, plan: dict) -> list[dict]:
        """What a push would write, per ticket: {ticket, fields: {name: [before, after]}}."""
        issues, out = self.jira.issues(), []
        for t in plan["tickets"]:
            if t["key"] is None:
                out.append({"ticket": t["id"], "new": True, "fields": {}})
                continue
            issue = issues[t["key"]]
            # Outside a sprint only the ticket's own details are the planner's business.
            names = SYNCED if t["sprint"] else ("title", "story", "status", "sprint")
            fields = {n: [issue[n], t[n]] for n in names if issue[n] != t[n]}
            if fields:
                out.append({"ticket": t["id"], "new": False, "fields": fields})
        return out

    # ---------- editing ----------

    @contextmanager
    def _transaction(self):
        with self.lock:
            try:
                yield
                self.store.put("version", self.store.get("version") + 1)
                self.store.db.commit()
            except BaseException:
                self.store.db.rollback()
                raise

    @contextmanager
    def _edit(self):
        """Change the plan as one undo step."""
        with self._transaction():
            plan = self.store.get("plan")
            before = copy.deepcopy(plan)
            yield plan
            if plan != before:
                self.store.push_undo(before)
                self.store.put("plan", plan)

    def _sprint(self, sprint_id: str) -> dict:
        for s in self.jira.sprints():
            if s["id"] == sprint_id:
                return s
        raise PlanError("Unknown sprint", 404)

    def _member(self, member: str) -> None:
        if member not in {u["id"] for u in self.jira.users()}:
            raise PlanError("Unknown team member")

    @staticmethod
    def _find(plan: dict, ticket_id: str) -> dict:
        for t in plan["tickets"]:
            if t["id"] == ticket_id:
                return t
        raise PlanError("Unknown ticket", 404)

    def _clean(self, data: dict) -> dict:
        """Validate a ticket and drop values that make no sense together."""
        t = Ticket.model_validate(data).model_dump()
        if t["sprint"]:
            self._sprint(t["sprint"])
        for name in ("assignee", "reviewer"):
            if t[name]:
                self._member(t[name])
        if t["story"] and t["story"] not in {s["key"] for s in self.jira.stories()}:
            raise PlanError("Unknown story")
        if not t["sprint"]:
            t["assignee"] = None
        if not t["assignee"]:
            t["start"] = None
        if t["reviewer"] == t["assignee"]:
            t["reviewer"] = None
        return t

    def _set_history(self, plan: dict, ticket: dict, history: History) -> None:
        self._sprint(history.sprint)
        rows = []
        for change in sorted(history.changes, key=lambda c: c.day):
            if not rows or rows[-1]["status"] != change.status:
                rows.append(change.model_dump())
        log = plan["history"].setdefault(history.sprint, {})
        if rows:
            log[ticket["id"]] = rows
            if ticket["sprint"] == history.sprint:
                ticket["status"] = rows[-1]["status"]
        else:
            log.pop(ticket["id"], None)

    def create(self, body: TicketCreate) -> None:
        with self._edit() as plan:
            ticket = self._clean(body.model_dump(exclude={"history"}) | {"id": uuid4().hex, "key": None})
            plan["tickets"].append(ticket)
            if body.history:
                self._set_history(plan, ticket, body.history)

    def patch(self, ticket_id: str, body: TicketPatch) -> None:
        with self._edit() as plan:
            ticket = self._find(plan, ticket_id)
            moved = "sprint" in body.model_fields_set and body.sprint != ticket["sprint"]
            changes = body.model_dump(exclude_unset=True, exclude={"history"})
            if moved and "start" not in changes:
                changes["start"] = None  # a day in one sprint means nothing in another
            ticket.update(self._clean(ticket | changes))
            if body.history:
                self._set_history(plan, ticket, body.history)

    def delete(self, ticket_id: str) -> None:
        with self._edit() as plan:
            ticket = self._find(plan, ticket_id)
            if ticket["key"]:
                raise PlanError("Only tickets that are not in Jira yet can be deleted here", 409)
            plan["tickets"].remove(ticket)
            for log in plan["history"].values():
                log.pop(ticket_id, None)

    def day_off(self, body: DayOff) -> None:
        self._member(body.member)
        with self._edit() as plan:
            slot = f"{body.member}|{body.date}"
            if body.kind:
                plan["off"][slot] = body.kind
            else:
                plan["off"].pop(slot, None)

    def holiday(self, body: Holiday) -> None:
        """A day off for everyone. Shifts stay as they are."""
        with self._edit() as plan:
            for user in self.jira.users():
                slot = f"{user['id']}|{body.date}"
                if body.on:
                    plan["off"].setdefault(slot, "off")
                elif plan["off"].get(slot) == "off":
                    del plan["off"][slot]

    def carry(self, sprint_id: str) -> None:
        """Move everything unfinished to the next sprint."""
        self._sprint(sprint_id)
        following = next((s for s in self.jira.sprints() if s["state"] == "future"), None)
        if not following or following["id"] == sprint_id:
            raise PlanError("There is no upcoming sprint to move to", 409)
        with self._edit() as plan:
            for t in plan["tickets"]:
                if t["sprint"] == sprint_id and t["status"] != "Done":
                    t.update(sprint=following["id"], start=None)

    def clear(self, sprint_id: str) -> None:
        if self._sprint(sprint_id)["state"] == "active":
            raise PlanError("The active sprint can't be cleared", 409)
        with self._edit() as plan:
            for t in plan["tickets"]:
                if t["sprint"] == sprint_id:
                    t.update(sprint=None, assignee=None, start=None)

    def notes(self, sprint_id: str, body: Notes) -> None:
        self._sprint(sprint_id)
        with self.lock:
            notes = self.store.get("notes")
            notes[sprint_id] = body.model_dump()
            self.store.put("notes", notes)
            self.store.db.commit()

    def undo(self) -> None:
        """Take back the last plan edit. What was pushed to Jira stays there."""
        with self._transaction():
            plan = self.store.pop_undo()
            if plan is None:
                raise PlanError("Nothing to undo", 409)
            self.store.put("plan", plan)

    # ---------- pushing ----------

    def push(self, body: Push) -> list[dict]:
        """Write the plan to Jira. Returns the tickets that Jira refused."""
        with self._transaction():
            if body.version != self.store.get("version"):
                raise PlanError("The plan changed since the preview. Check it again.", 409)
            plan, failed, created = self.store.get("plan"), [], False
            for change in self._changes(plan):
                t = self._find(plan, change["ticket"])
                try:
                    if change["new"]:
                        if "new" in body.fields:
                            t["key"] = self.jira.create({n: t[n] for n in SYNCED})
                            created = True
                        continue
                    fields = {
                        n: after for n, (_, after) in change["fields"].items()
                        if ("details" if n in DETAILS else n) in body.fields
                    }
                    if fields:
                        self.jira.update(t["key"], fields)
                except Exception as error:  # one bad ticket must not lose the others
                    failed.append({"ticket": t["id"], "error": str(error)})
            self.store.put("plan", plan)
            if created:
                self.store.clear_undo()  # older plans don't know the new Jira keys
            self._save_baselines(plan)
            return failed

    def _save_baselines(self, plan: dict) -> None:
        """Keep the plan that a retro compares with: the last push before the sprint started."""
        baselines, issues, today = self.store.get("baselines"), self.jira.issues(), self.today().isoformat()
        for s in self.jira.sprints():
            if s["id"] in baselines and not (s["state"] == "future" and s["start"] > today):
                continue
            rows = {
                t["id"]: {k: t[k] for k in ("key", "title", "story", "estimate", "assignee", "start")}
                for t in plan["tickets"]
                if t["key"] and t["sprint"] == s["id"] and issues[t["key"]]["sprint"] == s["id"]
            }
            if rows:
                baselines[s["id"]] = rows
            else:
                baselines.pop(s["id"], None)
        self.store.put("baselines", baselines)
