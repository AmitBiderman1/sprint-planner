"""SQLite storage: a few JSON documents and the undo stack."""

import json
import sqlite3
from pathlib import Path
from typing import Any

UNDO_LIMIT = 80


class Store:
    def __init__(self, path: str | Path):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        # The planner holds a lock around every use, so sharing one connection is safe.
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.execute("CREATE TABLE IF NOT EXISTS docs (name TEXT PRIMARY KEY, body TEXT NOT NULL)")
        self.db.execute("CREATE TABLE IF NOT EXISTS undo (id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT NOT NULL)")
        self.db.commit()

    def get(self, name: str) -> Any:
        row = self.db.execute("SELECT body FROM docs WHERE name = ?", (name,)).fetchone()
        return json.loads(row[0]) if row else None

    def put(self, name: str, value: Any) -> None:
        self.db.execute(
            "INSERT INTO docs VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET body = excluded.body",
            (name, json.dumps(value)),
        )

    def push_undo(self, plan: Any) -> None:
        self.db.execute("INSERT INTO undo (plan) VALUES (?)", (json.dumps(plan),))
        self.db.execute(
            "DELETE FROM undo WHERE id NOT IN (SELECT id FROM undo ORDER BY id DESC LIMIT ?)", (UNDO_LIMIT,)
        )

    def pop_undo(self) -> Any:
        row = self.db.execute("SELECT id, plan FROM undo ORDER BY id DESC LIMIT 1").fetchone()
        if not row:
            return None
        self.db.execute("DELETE FROM undo WHERE id = ?", (row[0],))
        return json.loads(row[1])

    def clear_undo(self) -> None:
        self.db.execute("DELETE FROM undo")

    def can_undo(self) -> bool:
        return self.db.execute("SELECT 1 FROM undo LIMIT 1").fetchone() is not None
