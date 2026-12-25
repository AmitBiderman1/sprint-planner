"""The Jira side. Everything else talks to Jira only through `Jira`.

To connect a real Jira, write a class with these methods and pass it to
`create_app` in main.py. Nothing else has to change.
"""

from typing import Any, Protocol

from .store import Store

# An issue: {title, story, estimate, assignee, reviewer, sprint, status}
Issue = dict[str, Any]


class Jira(Protocol):
    def users(self) -> list[dict]: ...
    def sprints(self) -> list[dict]: ...
    def stories(self) -> list[dict]: ...
    def issues(self) -> dict[str, Issue]: ...
    def create(self, issue: Issue) -> str: ...
    def update(self, key: str, fields: Issue) -> None: ...


class DemoJira:
    """A simulated Jira, kept in the same database under the name `jira`."""

    def __init__(self, store: Store):
        self.store = store

    def _doc(self) -> dict:
        return self.store.get("jira")

    def users(self) -> list[dict]:
        return self._doc()["users"]

    def sprints(self) -> list[dict]:
        return self._doc()["sprints"]

    def stories(self) -> list[dict]:
        return self._doc()["stories"]

    def issues(self) -> dict[str, Issue]:
        return self._doc()["issues"]

    def create(self, issue: Issue) -> str:
        doc = self._doc()
        key = f"{doc['project']}-{doc['next']}"
        doc["next"] += 1
        doc["issues"][key] = issue
        self.store.put("jira", doc)
        return key

    def update(self, key: str, fields: Issue) -> None:
        doc = self._doc()
        doc["issues"][key].update(fields)
        self.store.put("jira", doc)
