# Sprint planner

A two-week sprint planning table with a retro view. React client, Python server, SQLite storage.

**All people, tickets and sprints are demo data, and Jira is simulated.** "Push to Jira" writes to a stand-in inside the server.

## Run

You need Python 3.11+ and Node 22+.

```bash
# 1. build the client
cd client
npm install
npm run build

# 2. start the server, which also serves the client
cd ../server
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:create_app --factory
```

Open http://127.0.0.1:8000. The API docs are at http://127.0.0.1:8000/docs.

**While developing**, add `--reload` to the uvicorn command, run `npm run dev` in `client` in a second terminal, and open http://localhost:5173.

The plan is saved in `server/data/planner.db`. Delete the file to start again from the demo data. Set `SPRINT_DB` to keep it elsewhere.

There is no login. The server listens only on your own computer; don't expose it to a network as it is.

## Test

```bash
cd server && pip install -r requirements-dev.txt && pytest
cd client && npm test
```

## Where things are

| Path | What it does |
| --- | --- |
| `server/app/main.py` | HTTP API |
| `server/app/planner.py` | The rules: edits, undo, comparing with Jira, push, retro baselines |
| `server/app/jira.py` | The Jira interface and the simulated Jira |
| `server/app/store.py` | SQLite |
| `server/app/seed.py` | Demo team, tickets and sprints |
| `client/src/lib/schedule.js` | Working days, days off, laying tickets out on the grid |
| `client/src/lib/retro.js` | Planned against actual, blocked time, results |
| `client/src/useDrag.js` | Dragging and stretching tickets |
| `client/src/components/` | The screens |

## Connecting a real Jira

Write a class with the methods of `Jira` in `server/app/jira.py` and use it in place of `DemoJira` in `main.py`. The planner writes to Jira only through that class, and only on Push.
