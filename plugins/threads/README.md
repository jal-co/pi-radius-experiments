# Threads

The sidebar as one list: your sessions by the git repository they work in, with where each stands and its pull requests.

> A changed copy of [Threads](https://github.com/dbachelder/pi-roam-threads) by Dan Bachelder (MIT, see `LICENSE`), for Pi Roam 1.10 and drawn with shadcn/ui. The original groups by what needs you, in tabs, and is the one to install on Pi Roam 1.11. It is modeled after [T3 Code](https://t3.codes)'s sidebar.

- **Repositories** are found from what the agents do, so there is nothing to set up. Sessions in none are under **Chats**.
- **A row** says whether the session works, failed, needs you or has an answer you haven't seen, else how long ago it
  last did something. Resting on it shows its machine, folder, branch, changes and the ports open there; by touch, Details
  in its menu.
- **Snooze** puts a session away until a time, or until you wake it. It comes back early if it fails or asks you something.
- **Settle** files a session you are done with. A new message brings it back.
- With [Command](../command), its Board and Coordinator stand at the top, and the board takes the Inbox button's place.

## Your other machines

A Pi on each machine, one list: install the plugin on both, and put the other's ssh name in `~/.config/roam/hosts` on one
of them (the file [`roam`](../../bin/roam) and [Desktop alerts](../alerts) read too). That one keeps an ssh connection
open, both ways, so the other needs no way in.

A session of the other Pi is under the same repository, with its machine's name. It opens in its own Pi, in the Pi Roam
app or at Radius, so turn on **Open this Pi from anywhere** on both. Only the Pi's owner sees them. Settled and snoozed
ones are left out, and can only be filed in their own Pi. While a machine is away its rows stay, marked Offline.

## Pull requests

A session gets a pull request when one of its agents opens or acts on it with `gh pr` (by its address), or when a person
sends its link. A list or a `gh pr view` doesn't count, and neither does one made on github.com or before this version.
The title and state come from the GitHub CLI, signed in on the machine the session works on. While the sidebar shows an
open one it is read again every 5 minutes, and at once after the session's own `gh pr merge` and the like.
