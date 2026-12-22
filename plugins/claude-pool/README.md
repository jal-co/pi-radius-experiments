# Claude (pool)

Claude's models in Pi Roam through several Claude subscriptions at once. Each request runs through the `claude` command on the
Pi's machine with one account's token, read from 1Password. New sessions take turns between the accounts, and each session
stays on its account so the prompt cache keeps working. If an account's limit is reached, or Anthropic refuses its token,
before any of the answer has come, the request goes to the next account.

The command only talks to the model. Pi Roam keeps the conversation and runs the tools.

## Set it up

1. Install [Claude Code](https://code.claude.com/docs) on the machine the Pi runs on, and the
   [1Password CLI](https://developer.1password.com/docs/cli/) (`op`), with access to the vault that holds the tokens that
   works without a prompt (a service account, or a wrapper on the `PATH` that signs in as one).
2. For each subscription, run `claude setup-token` and keep the token in a 1Password item's field.
3. In Pi Roam open the Settings of the place whose sessions should use it (at the top for all of them), choose **New here**,
   then **Claude (pool)**. There is no form.
4. In its Settings, choose **Edit accounts** and give each account a name and the reference to its token's field
   (`op://vault/item/credential`), never the token itself. Vault and item ids keep working when names change.
5. Choose a model of "Claude (pool)" in a session.

There is one pool per Pi. Every Claude (pool) provider shares its accounts and their state.

## What Settings show

- **Each account:** ready, limit reached and when it's back, token refused, or why its token can't be read. Also when it last
  answered, and a bar for each limit its plan reports (five hours, the week) with when it resets. They never show a token or
  anything derived from one.
- **Edit accounts**, for the provider's Admins only. Only they see the references.
- The models, when they were last listed, when the command was last checked, and its version.

## How it routes

- **Taking turns.** A new session gets the account that was handed out longest ago. After that, the session gets the same
  account on every turn. Sessions not seen for 30 days are forgotten.
- **Handing on.** A confirmed limit (HTTP 429, a rejected rate-limit reading, or Claude Code's "You've hit your limit") or a
  refused token (HTTP 401, "Failed to authenticate") moves the request to the next account, once per account per request.
  Nothing else does, because another account would fail the same way.
- **Never after output.** Once any text, thinking or tool call has streamed, a failure ends the request. Nothing is sent
  again by itself, because what was already shown would be shown twice.
- **Cooldowns** follow the reset times the limit reports, or `retry-after`; without either the account is tried again after
  60 seconds. A refused token stays aside until its value in 1Password changes. Its next read happens at the next request,
  so a rotated token works without a restart.
- **All of them out:** the session's error names each account and why it can't answer. Nothing is paid from usage credits
  instead. If an answer was charged to usage credits anyway, the plugin fails that answer and sends nothing more, as Claude
  Code would. To allow usage credits, set `PI_CLAUDE_CODE_ALLOW_USAGE_CREDITS=1` where the Pi is started.

## Tokens

- `op read` runs on the server, without a shell, with the `PATH` of your login shell, biometric unlock off (a read that
  needs a prompt fails instead of waiting) and `AI_AGENT=pi`, `PI_CODING_AGENT=true`, as pi sets them: a wrapper named `op`
  on that `PATH` can sign in as a read-only service account for agents then. Each read has 10 seconds.
- A token is kept in the server's memory for its lifetime, and goes to a session's worker in memory for one request, as Pi
  Roam's own keys do. It is never written to a file, a log, an error or a page.
- An account whose token can't be read is left out, and the others keep working.
- The `claude` process gets the token as `CLAUDE_CODE_OAUTH_TOKEN`. `ANTHROPIC_API_KEY`, `ANTHROPIC_OAUTH_TOKEN`,
  `ANTHROPIC_CUSTOM_HEADERS`, `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR`, `CLAUDE_CODE_API_KEY_HELPER_TTL_MS` and
  1Password's `OP_SERVICE_ACCOUNT_TOKEN`, `OP_CONNECT_*` are taken out of its environment. A Pi started with
  `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` or a Bedrock, Vertex or Foundry switch is refused: each would pay another
  way than you see.
- Routing keeps each token's SHA-256 fingerprint, and that only on the server, so that a changed token starts with a clean
  slate.

## Sessions on another machine

A session working on another machine (an SSH host, a Radius machine) works: its worker and the `claude` command run on the
Pi's machine, and only its tools run over there. The tokens never leave the Pi's machine. A Pi that itself runs on Linux needs
`op` there with its own narrowly scoped service account.

## How it works

The request path is [HazAT's Claude Code plugin](https://github.com/HazAT/pi-roam-plugins/tree/main/plugins/claude-code):
one `claude -p` turn per request, with no tools of its own, in an empty folder, through a relay in the session's process that
restores Pi Roam's history where the command added to it. `cli/README.md` says where that code comes from and what changed.
Each session keeps one `claude` process for up to five minutes, about 85 MB. A turn that calls a tool ends it.

The routing rules come from my own pi-claude-pool for terminal pi, which runs on the Claude Agent SDK through
pi-claude-bridge. Here the relay above carries the requests instead, because Pi Roam runs the tools and keeps the history
itself.

## When it doesn't answer

| The session says | Do this |
| --- | --- |
| No accounts yet | Add one under **Edit accounts** |
| No account's token could be read | Settings say why for each: `op` missing from the login shell's `PATH`, no access to the vault, an empty field |
| There is no claude command on the PATH | Install it, or put it on the `PATH` in your shell's startup files |
| No account can answer now | Each account's reason follows: wait for the reset it names, or replace a refused token in 1Password |
| This Pi was started with … | Start the Pi without the variables it names |
| Claude Code billing | An answer was or would be charged to usage credits; the text says which |

It depends on how the `claude` command talks to other programs. An update of the command can break that.

## Development

Link the running Pi's packages as `node_modules` here, then:

```sh
REX_LINEAR_CONFIG=/nonexistent node --import @earendil-works/pi-roam/v1/testing/register --test "test/*.test.ts"
```

The tests use stand-ins for `claude` and `op` (`test/fake-claude.mjs`, `test/fake.ts`): no login, no network. A token
named `full-…` has reached its limit, one named `bad-…` is refused, and an item named `missing…` isn't in the vault.

## License

MIT. The request path (`cli/`, `server.ts`, `worker.ts`, the usage readings) is changed from Daniel Griesser's
[Claude Code plugin](https://github.com/HazAT/pi-roam-plugins), itself based on Armin Ronacher's
[pi-claude-code](https://github.com/earendil-works/pi-claude-code), both MIT (`LICENSE`). Claude's mark (`claude-mark.tsx`)
is from [Simple Icons](https://simpleicons.org), CC0 1.0.
