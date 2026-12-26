# Usage

A pane with the tokens and the cost of the last 7 or 30 days, by model, and how much of the input came from the prompt cache.

Open **Usage** from a session's `+` menu, or **Open usage pane** in the command palette. Press a day to see only that day, and
a model for what it read, wrote and cost. The owner of the Pi also sees requests that paid again for a prompt that should
still have been cached.

**Your preferences, Usage** takes the pane out of the menus. Counting goes on.

## Install

```sh
pi-roam plugin install "$PWD/plugins/usage"
```

## What it keeps

Counts only: tokens, estimated cost, model, session and time, for 30 days, in `usage/ledger.sqlite` in Pi's data folder. No
messages, and nothing leaves the machine. Someone signed in sees the totals. The numbers of one session need read access to
it.

## For agents

`jalco__usage__ledger__read`, with `sessionOnly: true` for its own session, and `jalco__usage__pane__open` and `__close`.

## Where it comes from

A changed copy of Usage by [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins), version 0.1.5. The counting is his. The
pane is new, made with the kit in `ui/`. His can also share totals between machines through his Telemetry plugin: this copy
can't. Don't run both: they write the same file.
