# Command

A command center for Pi Roam, after `rex-linear`. In the coding app's sidebar, **Command** holds two: the **Board** (below) and
the **Coordinator**, the chat that runs it ("the Command session" in the code and to agents).

- **Inbox**: requests waiting on you in any session, answered there and then (**Show history** has the past ones), pull requests ready to merge, merged tasks to clean up, and sessions that
  failed, are stuck, are ready for review or have an answer you haven't seen.
- **Today**: in progress, up next, done since yesterday.
- **Issues**: your Linear issues. **Launch** asks for the machine and the repository's folder, shows the brief to edit,
  then makes a session named after the issue and sends it the brief.
- **Tasks**: every session by repository, then queued fixes and what is stashed or stopped.
- **Keys** are rex-linear's; `?` lists them, and each row's menu has its own. Not here: Force clean up, Machine, goals and
  delivery batches, and Today's brief and list modes.

The server reads Linear itself (`linear.ts`), every five minutes while the board shows, with the key rex-linear uses: the
1Password reference in `~/.rex/linear.json`, read with `op` and kept in memory. Pull requests come from `gh`. Clean up runs
`git worktree remove` on the task's machine, never by force and never on the main checkout (`clean-up.ts`).

- **The sidebar's sessions** are the Threads copy's (`~/dev/pi-roam-threads`), by the repository they work in. Command adds a
  task's "Stuck" and "Ready" to them.
- **The Command session**: made from the app, with the coordinator's rules as instructions. It can also read Linear
  through a Linear MCP server and write the issues.

**Dispatch.** Tell Command what you want. It calls `dispatch`, which puts a **Launch** card in its chat: the machine, the
folder and the brief, all yours to change. Launch makes the session as you, so Command itself can't start one. It is told
when you launch or decline. For work a task already owns it sends a `follow_up` there instead. A task's `report` with
`done` or `blocked` wakes Command, which tells you in a line.

Who may write the board (`server.ts`): a session's agents only a report on their own session; the issues, and follow-ups to
tasks launched from Command, only the Command session; launches and the choice of the Command session only people with Editor at Global.

Tests, with Pi Roam's own `node_modules` linked here: `test/e2e.test.ts` (the loop and the refusals, on a real server with
a scripted model) and `test/launch.browser.test.ts` (both Launch buttons in a browser).

## Its look

Command is made of [shadcn/ui](https://ui.shadcn.com) components (Radix, "nova"), from the project in `ui/` at the top of
this repository. `kit/` is its build: the components, their types, and the Tailwind classes this plugin uses. After
changing a component, or a class here, run `npm run build` in `ui/`. Add one with `npx shadcn@latest add <name>` there and
export it from `ui/src/index.ts`. Colours come from Pi Roam's theme; the styles reach only what is inside `[data-ui]`.
