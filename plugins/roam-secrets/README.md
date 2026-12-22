# Roam Secrets

An agent asks you for a password or a token in a dialog and uses it in a command without ever seeing it.

> A changed copy of [Roam Secrets](https://github.com/haytham818/pi-roam-plugins) by haytham (MIT, see `LICENSE`), for Pi Roam 1.10 and drawn with shadcn/ui. 

The request waits until you answer or its time runs out. You choose where the value is remembered (this conversation, or
Global) and for how long: one use (the default), 10 minutes, a day, a month, or for good. Values live in Pi's vault
(`pi.secrets`); only the session's worker gets one, for `run`, which hides it in the output. Agents are told to read
[1Password](https://developer.1password.com/docs/cli/) with `op` first and to ask here only when it can't help.

**Saved secrets**, in the sidebar, lists what is remembered: names, places and when each ends, never a value. Only the
Pi's owner can open it, and remove one.

## Tools

- `roam__secrets__secret__request({ name, reason, timeoutSeconds? })` — asks the person and waits (5 minutes by default).
- `roam__secrets__secret__run({ name, command, timeoutSeconds? })` — runs a shell command with the secret in `$ROAM_SECRET` (and `$ROAM_SECRET_<NAME>`), redacting it from output.
- `roam__secrets__secret__list()` — lists remembered secret names and scopes without values.
- `roam__secrets__secret__forget({ name, scope? })` — removes a remembered secret.
