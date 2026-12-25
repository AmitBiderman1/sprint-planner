# Sprint planner

A two-week sprint planning table in a single HTML file. No framework, no build step, no server.

**All people, tickets and sprints are demo data. It is not connected to a real Jira yet:** "Push to Jira" writes to a simulated one inside the page.

## Run

Open `index.html` in a browser.

## What it does

- **Plan:** team members are rows, working days (Sunday to Thursday) are columns. Drag tickets from the backlog, and pull a ticket's right edge to set its estimate.
- **Stories:** tasks sit inside a bar for their story.
- **Code reviewer:** the small circle on a ticket's corner.
- **Days off and shifts:** they reduce a person's capacity, and tickets stretch over them.
- **Sprints:** tabs for the active and the upcoming sprint. Unfinished tickets can move on to the next one.
- **Push:** shows every change before it is written.
- **Retro:** planned against actual for each ticket, including blocked and code review days, plus notes.

## Data

Everything is saved in the browser's localStorage. Clearing browser data deletes the plan.
