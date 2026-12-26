## [Unreleased]

### Added

- The Home page plugin can show what the tasks report: ready, stuck, or a pull request to merge.
- Machines, a tab of its own: the CPU, memory and disk each machine has in use, and what runs there by the chat or
  worktree that started it. What a removed worktree or a cleaned up chat left comes first, marked stale. Stop asks, then
  ends only the process you saw; Pi Roam's own can't be stopped. A machine that is offline is left asleep until you check.
- Clean up on every chat in the sidebar, also one that is no task: then only the chat goes, no files.
- The coordinator does what you do in the sidebar, with any chat: `chats` finds it, `stash` puts it away until a time or
  until you want it back, `unstash` brings it back, and `settle` and `reopen` clean up and undo that.
- Find past chats, in the sidebar: what was cleaned up, by title, branch, PR, issue and what was said. Bring
  back restores the chat, and a task's worktree. Words are kept from now on; older chats are found by the rest.
- One shared approval per task: a task asks once for a push, PR or merge, and a yes on the card, in its chat or in
  Command counts in all three. A yes given in Command reaches the task at once, also while it works.
- A friction log, after the Rex coordinator's: tasks and Command note what gets in the way of coordinating, and once a
  day Command queues a fix per cause. Command can queue a fix without starting it (`queue-fix`).
- A task whose model error passes by itself is restarted once; any other failure, or a second one, is told to Command.
  A task you stopped is never restarted.
- A launch asks a machine that didn't answer again, and finishes a worktree a dropped connection left half made.
- The page says which tasks are ready or stuck, so the sidebar's list can put them first in the sidebar.
- A task cleans itself up when you ask it to, after the Rex coordinator's teardown: you confirm on a card in its chat,
  Command gets its final report, and work that isn't committed and pushed keeps the worktree and the chat.
- Command's `history` finds past tasks by title, issue, branch, PR, goal, note or final report.
- Goals, after the Rex coordinator's: an effort of several PRs as fixes in landing order, some waiting on others. The
  board links each fix to its task and PR, marks it done when it merges, tells Command what became unblocked or got
  stuck, and finishes the goal. Tasks of one goal ask each other for mechanical things and wait for a PR with `sibling`.
  The Tasks tab shows each goal as its plan.
- Follow-ups are kept on the board until their task has them, after the Rex coordinator's outbox: a busy task gets them
  together once it is free, a cleaned up one once it is reopened, and a Stop no longer drops them. One that can't
  be delivered is told to Command once and tried again. Command can take one back with `drop-follow-up`.
- Command's `launch`: a task you approved in chat starts without a card, never a second one for a branch or issue a task
  owns.
- `settle`, asked by Command, leaves a worktree whose commits are on no remote. A merged pull request's own commits count
  as safe, also when it was squashed and its branch deleted.
- A pull request sweep every five minutes, after the Rex coordinator's PR watcher: it finds a task's PR by its branch,
  tells the Command session once when one is ready to merge, merged or closed, and settles a merged task by itself once
  its agent is idle and its checkout clean and on a remote, saying once why it waits otherwise. The brief tells task
  agents to watch their own PR with the GitHub plugin.
- Command's `reopen` and `probe` tools, after the Rex coordinator's resume and probe: `reopen` restores a cleaned up
  task's chat, makes its worktree again on its branch where it was, and sends it a message;
  `probe` reads a task's state and its checkout (uncommitted, unpushed, ahead, behind) on its machine.
- The Command session's `settle` tool: stops a task on the board, removes its worktree (never the main checkout, never by
  force) and archives its chat, as Clean up does; `archiveOnly` archives the chat alone, for work that moved elsewhere.
  Uncommitted work leaves both alone unless `preserve` commits it. Its rules say to settle only when Justin asks.
- Launch makes the task's worktree on the machine picked, as Rex makes its own: it fetches, then checks out the task's
  branch from the default remote branch in `~/.rex/worktrees/<repo>-<hash>/<branch>-<id>`, or reuses the branch's
  worktree, and starts the session there. The modal and the dispatch card show each step and why one stopped.
- Launch picks the machine and folder itself: it looks on each machine for the repository and the branch's worktree,
  says what it found under each machine's name, and picks the dispatch's machine, then one with the branch's
  worktree, then the one the team last launched on, then the first with the repository, with the folder as found there.
- A team's repository folder is remembered per machine. The config's folders are read as `~/…`, and a folder that
  isn't on the machine is looked for there by name and address, or cloned from its address with Clone it there.

### Changed

- Briefs ask for a short, plain outcome instead of exact commands and hashes, and Command no longer recites a launched
  task's session, branch and worktree. `report` says its note takes at most 300 characters.
- Stash is the sidebar's Snooze, under one name: the chat leaves the list and nothing in it stops. A task stashed before
  this, which was stopped and archived, is among the cleaned up ones; Bring back has its worktree as it was.
- "Settle" and "archive" are Stash or Clean up wherever you read them; the agents' tools keep their names. The board's
  Stop only stops the run.
- Clean up on the board leaves a worktree with commits on no remote too, as Command's already did, unless you press
  Commit first.
- The brief tells the agent it starts in its worktree.
- The board's Clean up runs on the server through the same `settle`.
- A dispatch's Launch card stands stacked on the composer through Ask's dock while it waits, so the coordinator's words
  don't push it away; several wait their turn.

### Fixed

- A yes covers only the action it was given for. An ask in other words on the same commits, such as a merge after a push,
  is asked again instead of answered with the earlier yes, both when a task asks and when Command passes an answer.
- A merged pull request no longer cleans up a task that got a follow-up since and hasn't reported done, and never one that
  was reopened after that merge.
- Linear reads on a server where `op` signs in with `OP_SERVICE_ACCOUNT_TOKEN`.

## [0.2.1]

- A request on the board looks the same as in the chat.

## [0.2.0]

- The Inbox is the board's: answer a request there, whichever plugin asked, and see those already answered under Show history. The sidebar's own Inbox button goes where the board shows.

## [0.1.0]

### Added

- Inbox and Issues as a keyboard list, with Launch, and the Command session.
- Sessions in the sidebar led by where they stand, their repositories open the first time they show.
- Dispatch with a Launch card, follow-ups to tasks, and reports that wake the Command session.
- Built with shadcn/ui, its keys shown as `Kbd`.
- "Stuck" and "Ready" on the Threads plugin's rows, where it is installed.
- Launch makes the session alone, no project for its repository.
- In the sidebar: a Command group with the Board and the Coordinator, which the session list leaves out.
- The sidebar keeps its rows while a page changes.
- The board reads Linear and GitHub itself; Today and Tasks; search, stash, stop, resume, clean up, hide and queued fixes.
