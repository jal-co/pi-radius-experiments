# Command

A command center for Pi Roam, after `rex-linear`. Open it from **Command** in the coding app's sidebar: it shows where a chat does, the sidebar beside it.

- **Inbox**: requests waiting on you in any session, and sessions with an answer you haven't seen.
- **Issues**: your Linear issues. **Launch** asks for the machine and the repository's folder, shows the brief to edit,
  makes the repository's project when there is none, then a session named after the issue, and sends it the brief.
- **The sidebar**: sessions under their repository, each led by where it stands: working (yellow), stuck or failed (red),
  ready for review (green), a new answer (blue), idle (a ring).
- **The Command session**: made from the app, with the coordinator's rules as instructions. It reads Linear (through a
  Linear MCP server) and writes the issues; Refresh asks it to.

**Dispatch.** Tell Command what you want. It calls `dispatch`, which puts a **Launch** card in its chat: the machine, the
folder and the brief, all yours to change. Launch makes the session as you, so Command itself can't start one. It is told
when you launch or decline. For work a task already owns it sends a `follow_up` there instead. A task's `report` with
`done` or `blocked` wakes Command, which tells you in a line.

A plugin can't call an MCP server, so the issues are as fresh as the Command session's last read, which the tab says.

Who may write the board (`server.ts`): a session's agents only a report on their own session; the issues, and follow-ups to
tasks launched from Command, only the Command session; launches and the choice of the Command session only people with Editor at Global.

Tests, with Pi Roam's own `node_modules` linked here: `test/e2e.test.ts` (the loop and the refusals, on a real server with
a scripted model) and `test/launch.browser.test.ts` (both Launch buttons in a browser).

Not here yet: goals across repositories, Today, stash and resume, worktree ownership and cleanup, PR watching.

## Its look

Command is made of [shadcn/ui](https://ui.shadcn.com) components (Radix, "nova"), from the project in `ui/` at the top of
this repository. `kit/` is its build: the components, their types, and the Tailwind classes this plugin uses. After
changing a component, or a class here, run `npm run build` in `ui/`. Add one with `npx shadcn@latest add <name>` there and
export it from `ui/src/index.ts`. Colours come from Pi Roam's theme; the styles reach only what is inside `[data-ui]`.
