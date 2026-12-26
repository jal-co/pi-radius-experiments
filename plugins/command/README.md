# Command

A command center for Pi Roam, after `rex-linear`. In the coding app's sidebar, **Command** holds two: the **Board** (below) and
the **Coordinator**, the chat that runs it ("the Command session" in the code and to agents).

- **Inbox**: requests waiting on you in any session, answered there and then (**Show history** has the past ones), pull requests ready to merge, merged tasks to clean up, and sessions that
  failed, are stuck, are ready for review or have an answer you haven't seen.
- **Today**: in progress, up next, done since yesterday.
- **Issues**: your Linear issues. **Launch** asks for the machine and the repository's folder, shows the brief to edit,
  then makes the task's worktree there and a session in it, named after the issue, and sends it the brief.
- **Tasks**: each active goal as its plan, its fixes in landing order, then every other session by repository, then queued fixes and what is stashed or cleaned up.
- **Machines**: the CPU, memory and disk of each machine you may use, and what runs there by the chat or worktree that
  started it, found by its working folder. **Stale** is what a removed folder or a cleaned up chat left; an unknown starter
  is never called that. **Stop** asks first, then checks it is still the same process. Pi Roam's own processes, other
  accounts' and your apps have no Stop, and the server refuses them too. Only a program's and its script's name are shown,
  never its arguments. An offline machine isn't asked again until you press **Check again**.
- **Keys** are rex-linear's; `?` lists them, and each row's menu has its own. Not here: Force clean up, Machine, goals and
  delivery batches, and Today's brief and list modes.

The server reads Linear itself (`linear.ts`), every five minutes while the board shows, with the key rex-linear uses: the
1Password reference in `~/.rex/linear.json`, read with `op` and kept in memory. Pull requests come from `gh`.

**Worktrees** (`checkout.ts`), laid out as Rex lays out its own. Launch runs each step on the machine picked and shows
it: find the repository, `git fetch`, then `git worktree add` for the task's branch from the default remote branch, in
`~/.rex/worktrees/<repo>-<first 12 of the main checkout's sha256>/<branch>-<random id>`. A branch with a worktree keeps
it; one whose main checkout is on it stops, since a task never works there. The folder is remembered per team and
machine; the config's are read within the home (`~/dev/platform`), and one not on the machine is looked for in `~/dev`,
`~/code`, `~/src` and `~` by name and origin, or cloned from the address of the checkout on this device. When the modal opens it looks on each machine (the same find
step, which changes nothing) and picks one: the dispatch's, else one with the branch's worktree, else the one the team
last launched on, else the first with the repository; each machine's card says what it found. The task keeps
its worktree, base branch and base commit. Clean up runs `git worktree remove` on the task's machine for the worktree on
its branch, never by force and never on the main checkout (`clean-up.ts`).

- **The sidebar's sessions** come from [jalco-sidebar](../jalco-sidebar), by the repository they work in. Command adds a
  task's "Stuck" and "Ready" to them.
- **The Command session**: made from the app, with the coordinator's rules as instructions. It can also read Linear
  through a Linear MCP server and write the issues.

**Dispatch.** Tell Command what you want. It calls `dispatch`, which puts a **Launch** card in its chat: the machine, the
folder and the brief, all yours to change. The card's Launch makes the session as you. For work you approved in chat, Command's `launch` does the same without a card (below). It is told
when you launch or decline. For work a task already owns it sends a `follow_up` there instead. A task's `report` with
`done` or `blocked` wakes Command, which tells you in a line.

**Coordinating** (after the Rex coordinator, `~/rex-coord/AGENTS.md`). Command's tools besides dispatch and follow-up:
`probe` (a task's state as the World holds it, and its checkout on its machine, `probe.ts`), `chats` (yours as the sidebar has them, or those cleaned up), `stash` and `unstash`, `reopen` (its chat
restored, its worktree made again where it was) and `settle`. All but `probe` act on any chat, with your own rights to one that is no task. `launch` makes the worktree, the session and
sends the brief as the card does, one at a time, once per call, and refuses a branch (in that repository) or issue a task
already owns. A `follow-up` stays in the board's `outbox` until its task is
free (looked at every ten seconds), as a Stop drops what waits in a session's own queue. `settle` also leaves a worktree with commits on no remote, unless `preserve`. The server sweeps the tasks' pull requests every five minutes (`sweep`, `COMMAND_SWEEP_MS`): ready,
merged and closed are told to Command once, and a merged task cleans itself up only when its agent is idle, it got no more work since the merge (or reported that done, `work-left.ts`), it wasn't reopened after that merge, and nothing is
uncommitted or on no remote.

**Goals** (`goals.ts`). A goal is an effort of several PRs: its fixes in landing order, each usually one task and one PR,
and which must land before which. Command plans one with `goal` and `goal-fix`, and `launch` with a `fix` gives that
task the plan. After every sweep the organizer links fixes to their tasks and pull requests, marks merged ones done and
finishes a goal whose fixes are all closed. It tells Command once, together, what became unblocked or needs a look (a PR
closed unmerged, a task failed, stashed or idle for two hours without a PR). The tasks of a goal use `sibling` among
themselves: `ask` for something mechanical, `wait` for a PR (they are told when it lands), `status` for the plan. What
all of this says goes through the outbox.

**Settling.** `settle` (`server.ts`) is Clean up for the board and for Command alike: it stops the task, removes its
worktree as above (or keeps it, `archiveOnly`) and archives its chat through its place, as the server, and records the
place on the task. Uncommitted work stops it before the chat is archived, unless `preserve`. Command's tool for it is
`settle`, which its rules allow only when Justin asks.

**Stash, Clean up and Find past chats.** Stash is the sidebar's ([jalco-sidebar](../jalco-sidebar)): marks of yours
on a session, which the board and the coordinator set and read too (`stash.ts`), so all three show the same. Without that
plugin a stash is refused. A merged task that is stashed isn't cleaned up until it is back. Clean up is the board's: the
sidebar's menus and rows ask (`endings.tsx`), and `settle` and `reopen` do it. A chat that is no task goes with the
person's own rights, and no folder of it is touched. As a chat goes, what people and the agent said in its main conversation is kept (`words.ts`: a second copy, on this server),
because Pi Roam neither reads an archived chat nor searches it for anyone. `past` searches those words and what the
board knows, only in chats the person may bring back (`past.ts`).

**Teardown and history.** A task you tell to clean itself up calls `teardown` with its final report. The call waits for
your yes on a card in that chat; then the board keeps the report on the task and, once its turn is over (looked at every
ten seconds), settles it as Command would: uncommitted or unpushed work keeps the worktree and the chat. A follow-up that
comes first calls it off. Command gets the outcome and the report. `history` (`history.ts`) searches the board's last
500 tasks, settled ones too; `reopen` brings one back.

**Approvals** (`approvals.ts`). A task asks for a push, PR or merge with `ask-approval`: one card, in its chat and the
board's Inbox, and Command hears of it. You answer on the card, in the task's chat (it records your words with
`approval`) or in Command (`pass-answer`, which reaches the task inside the run it is in). The first answer counts
everywhere, and the same ask again, in the same words and for commits the yes covers, answers `approved` at once. Other
words are asked again, as they may mean another action: a yes to a push is none to a merge. A yes covers the commits it
names, nothing later. A card answered in words closes when its task picks the answer up; only a session can close its own.

**Friction** (`friction.ts`). Tasks and Command note what gets in the way of coordinating with `friction`: a message
carried by hand, a state that was wrong, a question you shouldn't have had. A sibling request that found no task notes
itself. At most once a day, while entries are open with no fix queued, Command gets them, queues a fix per cause with
`queue-fix` (under Queued fixes; nothing starts) and closes them with `end-friction` once it lands.

**Recovery** (`recovery.ts`). Pi Roam keeps a session's run through a restart, so the board only looks after runs that
failed. Every ten seconds it reads each launched task's run. A model error that passes by itself (busy, a lost
connection) gets one restart after a minute; a second failure, any other error, and one from while Pi was closed are told
to Command once and wait for you. A run you stopped is no failure: it is never restarted. A launch asks a machine that
didn't answer again for about half a minute, and finishes a worktree that a dropped connection left half made, unless
something in it differs from its branch.

Who may write the board (`server.ts`): a session's agents only a report on their own session; the issues, follow-ups to
tasks launched from Command and settling a task on the board, only the Command session (people settle too); `launch` people and the Command session; the choice of the Command session only people with Editor at Global.

Tests, with Pi Roam's own `node_modules` linked here: `test/checkout.test.ts` (worktrees made, reused, found, cloned and cleaned up, in real git repositories), `test/e2e.test.ts` (the loop and the refusals, on a real server with
a scripted model) and `test/launch.browser.test.ts` (both Launch buttons in a browser).

## Its look

Command is made of [shadcn/ui](https://ui.shadcn.com) components (Radix, "nova"), from the project in `ui/` at the top of
this repository. `kit/` is its build: the components, their types, and the Tailwind classes this plugin uses. After
changing a component, or a class here, run `npm run build` in `ui/`. Add one with `npx shadcn@latest add <name>` there and
export it from `ui/src/index.ts`. Colours come from Pi Roam's theme; the styles reach only what is inside `[data-ui]`.
