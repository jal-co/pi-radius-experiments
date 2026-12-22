# Command

A command center for Pi Roam, after `rex-linear`. Open it from **Command** in the coding app's sidebar: it shows where a chat does, the sidebar beside it.

- **Inbox**: requests waiting on you in any session, and sessions with an answer you haven't seen.
- **Issues**: your Linear issues. **Launch** asks for the machine and the repository's folder, shows the brief to edit,
  makes the repository's project when there is none, then a session named after the issue, and sends it the brief.
- **Tasks**: every session with its state, its own one-line note and PR, with Message and Stop.
- **The Command session**: made from the app, with the coordinator's rules as instructions. It reads Linear (through a
  Linear MCP server) and writes the issues; Refresh asks it to.

A plugin can't call an MCP server, so the issues are as fresh as the Command session's last read, which the tab says.

Who may write the board (`server.ts`): a session's agents only a report on their own session; the issues only the
Command session; launches and the choice of the Command session only people with Editor at Global.

Not here yet: Today, stash and resume, worktree ownership and cleanup, PR watching.
