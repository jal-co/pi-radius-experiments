## [Unreleased]

- The Home page plugin can show a session's repository.

## [0.8.0]

- Renamed from Threads to jalco-sidebar (`jalco.sidebar`). It is based on
  [Threads](https://github.com/dbachelder/pi-roam-threads) by Dan Bachelder, whose license and copyright stay. What Threads
  stored is kept; turn Threads off before you install this one.
- Snooze is called Stash, and it is the only one: until a time, or until you bring it back. What was snoozed is under
  Stashed.
- Settled and Archived are gone. A finished session leaves the list by Command's Clean up, on its row and in its menu.
  Sessions that were settled are back in the list.

## [0.7.0]

- The sessions of your Pis on other machines are in the list too, under the same repository, each with its machine's
  name. They open in their own Pi. A machine that is away keeps its rows, marked Offline.
- The list keeps still while sessions work: repositories by name, sessions by when they were made. Those that wait for
  you go to the top of their repository.

## [0.6.0]

- In jal-co/pi-roam-stuff from here on: one list by repository, for Pi Roam 1.10.
- Snooze until, the pull requests of a session and errors are drawn with shadcn/ui.
- No Inbox button while Command's board is in the sidebar; the collapsed sidebar keeps it.

## [0.5.1]

### Added

- The plugin is on npm as `@dbachelder/pi-roam-threads`. Installs from git keep working.

## [0.5.0]

### Added

- A machine whose name starts with an emoji shows it on its sessions' rows instead of the laptop or server icon.
- A project whose name starts with an emoji shows it instead of its two letters.
- The MIT license.

## [0.4.0]

### Changed

- The plugin is `dbachelder.threads`, in the repository `pi-roam-threads`; it was `dbachelder.session-groups`, in
  `pi-roam-inbox`. Pi Roam keeps a plugin's data under its name, so snoozed and settled sessions are back in the Inbox,
  pull requests found before are gone from the rows, and the folds start over. Remove the old one when you install it.
- The Groups tab is called Threads.

## [0.3.0]

### Added

- Snooze for 1–24 hours or 1–14 days, until an hour on one of the next 14 days, or until any date and time.
- New starts in the project of the last session you created.

### Changed

- The quick snooze times are T3 Code's: 30 minutes, 1 hour, tomorrow, next week and indefinitely. In 3 hours and This
  evening are gone.
- Working, Snoozed, Settled and Archived are at the bottom of the sidebar.
- The Inbox has no header and doesn't fold.
- The groups' headers are larger and brighter than the sessions' names, their counts at the line's end.
- Settled and Archived show their counts too, folded or not.
- Search and New share a line.
- Groups and Projects are underlined tabs in line with the sessions' names, not a boxed switch.

### Fixed

- Tab reaches a row's Snooze and Settle.

## [0.2.0]

### Added

- A second line on each session: its machine, its project, and links to its pull requests with their state.
- Snooze and Settle on the row under a pointer, or Wake now and Move to Inbox.

### Changed

- The row's ⋯ is gone where there is a pointer: its menu opens with a right click.

## [0.1.0]

### Added

- A sidebar with Pinned, Inbox, Working, Snoozed, Settled and Archived groups, and a switch to the project tree.
- Snooze, Settle, Wake now and Move to Inbox in a session's row menu.
