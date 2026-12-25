"""Made-up team, tickets and sprints for the first run."""

from datetime import date, timedelta

TEAM = [
    ("alex", "Alex", "#0b4f8a"), ("ben", "Ben", "#0f7b6c"), ("clara", "Clara", "#6b3fa0"), ("david", "David", "#96600f"),
    ("emma", "Emma", "#c1121f"), ("finn", "Finn", "#2f6f3e"), ("grace", "Grace", "#8a4b0b"),
]
STORIES = [
    ("DEMO-210", "Large file uploads", "blue"), ("DEMO-214", "New customer sign-up", "red"),
    ("DEMO-219", "Email notifications", "teal"), ("DEMO-223", "User permissions", "purple"),
    ("DEMO-200", "Database upgrade", "brown"), ("DEMO-205", "Sales dashboard", "green"),
]
# number, story, title, estimate, assignee, start, reviewer, status
ACTIVE = [
    (201, 200, "Upgrade test database", 3, "alex", 0, "ben", "Done"),
    (202, 200, "Migrate old records", 4, "ben", 1, "alex", "In progress"),
    (203, 200, "Production rollout runbook", 2, "clara", 5, "emma", "To do"),
    (204, 200, "Alert on failed upgrade", 2, "alex", 4, "clara", "Done"),
    (206, 205, "Collect daily sales", 2.5, "david", 0, "finn", "Done"),
    (207, 205, "Sales by region", 3, "emma", 3, "david", "In CR"),
    (208, 205, "Dashboard for managers", 2, "finn", 6, "grace", "To do"),
    (209, None, "Hotfix: checkout page error", 1, "grace", 2, "ben", "Done"),
]
ADDED_MID_SPRINT = {209}
HISTORY = {
    201: [(0, "In progress"), (2, "Done")],
    202: [(1, "In progress"), (3, "Blocked"), (5, "In progress"), (6, "Blocked"), (8, "In progress")],
    204: [(4, "In progress"), (4, "Done")],
    206: [(0, "In progress"), (3, "In CR"), (3, "Done")],
    207: [(4, "In progress"), (7, "In CR")],
    209: [(2, "In progress"), (3, "Done")],
}
UPCOMING = [
    (211, 210, "Upload files in parts", 3, "alex", 0, "ben"), (212, 210, "Show upload progress", 2, "alex", 3, "clara"),
    (213, 210, "Delete old files automatically", 1, None, None, None),
    (215, 214, "Sign-up form", 2.5, "ben", 0, "alex"), (216, 214, "Create account in the backend", 3, "clara", 1, "david"),
    (217, 214, "Validate email address", 1.5, None, None, None), (218, 214, "Help page", 1, None, None, None),
    (220, 219, "Order confirmation email", 2, "david", 0, None), (221, 219, "Password reset email", 1.5, None, None, None),
    (224, 223, "Admin and member roles", 3, "emma", 2, "finn"), (225, 223, "Permissions page", 2, None, None, None),
    (230, None, "Bug: duplicate orders after refresh", 1, None, None, None),
    (231, None, "Update expired certificate", 0.5, None, None, None),
]


def next_sunday(today: date) -> date:
    return today + timedelta(days=(6 - today.weekday()) % 7 or 7)


def _ticket(number, story, title, estimate, assignee, start, reviewer, status, sprint) -> dict:
    return {
        "id": f"t{number}", "key": f"DEMO-{number}", "title": title, "story": story and f"DEMO-{story}",
        "estimate": estimate, "assignee": assignee, "start": start, "reviewer": reviewer, "sprint": sprint, "status": status,
    }


def demo(today: date) -> dict[str, dict]:
    upcoming = next_sunday(today)
    active = [_ticket(*row, "s1") for row in ACTIVE]
    planned = [_ticket(*row, "To do", "s2" if row[4] else None) for row in UPCOMING]
    issues = {}
    for t in active + planned:
        issue = {k: v for k, v in t.items() if k not in ("id", "key", "start")}
        if t in planned:  # the upcoming sprint is planned here but not pushed yet
            issue |= {"sprint": None, "assignee": None, "reviewer": None}
        issues[t["key"]] = issue
    return {
        "plan": {
            "tickets": active + planned,
            "off": {},
            "history": {"s1": {f"t{n}": [{"day": d, "status": s} for d, s in rows] for n, rows in HISTORY.items()}},
        },
        "baselines": {
            "s1": {
                t["id"]: {k: t[k] for k in ("key", "title", "story", "estimate", "assignee", "start")}
                for t, row in zip(active, ACTIVE) if row[0] not in ADDED_MID_SPRINT
            }
        },
        "notes": {},
        "version": 1,
        "jira": {
            "project": "DEMO", "next": 232, "issues": issues,
            "users": [{"id": i, "name": n, "color": c} for i, n, c in TEAM],
            "stories": [{"key": k, "title": t, "color": c} for k, t, c in STORIES],
            "sprints": [
                {"id": "s1", "name": "Sprint 26", "state": "active", "start": (upcoming - timedelta(days=14)).isoformat()},
                {"id": "s2", "name": "Sprint 27", "state": "future", "start": upcoming.isoformat()},
            ],
        },
    }
