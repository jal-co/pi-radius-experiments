# Hide secrets

Replaces API keys, tokens and passwords with `[hidden: <name>]` before a chat stores them or a model reads them. The
agent still learns which secret it was, so it can use it from the environment.

There is nothing to set up. Turn it off on Pi's Plugins page.

## What is hidden

- **Known formats**: Anthropic, OpenAI, Stripe, GitHub, GitLab, Slack, AWS, Google, npm, PyPI, Linear, 1Password, Hugging
  Face, SendGrid, Tailscale, DigitalOcean and Notion keys, webhook addresses, JWTs, `Bearer` tokens, private keys, and the
  password in a URL.
- **Values with a telling name**: whatever stands after a name ending in secret, token, password, credential, API key and
  the like, in shell, `.env`, JSON, YAML, TOML, code, flags and tables.
- **Your shell's own secrets**, also where no name stands beside them. The plugin reads the variables and shell files
  (`~/.zshrc.local`, `~/.zshrc`, `~/.bashrc`, `~/.env` and the like) of each machine the agents work on, once a minute. The
  values stay in the session worker's memory: never in a file, a log or a message. A value it met beside its name earlier
  in the session is hidden the same way.

Commit SHAs, UUIDs, file hashes, `op://` references, `$VARIABLES`, placeholders, page tokens and the passwords of local
databases stay as they are.

## Where

| Way in | Stored | Sent to the model |
| --- | --- | --- |
| Tool results: `bash`, `read`, scripts, MCP servers, on any machine | hidden | hidden |
| Live output of `bash` and `powershell` | hidden | |
| Mentioned files, attached text, pasted text | hidden | hidden |
| Messages from other agents, subagents and plugins | hidden | hidden |
| What the agent writes: its words, and its calls' arguments | known formats and known values hidden | the same |
| Chats from before the plugin | as they were | hidden |

An agent's own made-up password in a test (`password: "test1234!"`) is left alone while it writes it, or it couldn't write
tests. Read back from the file, it is hidden like any other.

**Files keep their values.** An agent that read a marker could write it over the real value, so `write`, `edit`, `bash`,
terminals and Roam Secrets' `run` refuse a call that holds one. The agent edits the text around it instead.

## What isn't covered

- **Pi Roam has no hook for incoming messages.** The plugin wraps the `submit` and `admit` of the session's conversations
  instead, checked on Pi Roam 1.10 and 1.11. If a later version doesn't let it, the server's log says so and the agent is
  told to tell you; the model still gets markers only.
- **What you type before it is sent**: drafts, a message on its way, and answers in an agent's form are kept by the page
  and the server as typed. The agent gets a form's answer hidden.
- **Other plugins' own data**: a board's notes, documents, widgets, canvases and terminals. What an agent reads of them is
  hidden.
- **Chat between people** in a session: the message is stored hidden, but a copy waits for the agent as typed until the
  agent hears it.
- **An agent's answer while it streams** can hold a secret the agent writes itself, until the answer is complete.
- **Signed thinking** stays as it is: a provider refuses it changed.
- **Summaries of old chats**: when a chat from before the plugin is compacted, the summarizing model reads it as stored.
- **Live output of tools other than the shells.** Their results are hidden once complete.
- **Pictures**, and values in another form (base64, reversed, cut in two).
- **A bare value without its name**, in no known format, that is in no shell file: `cut -d= -f2 .env` in a project.
- **Passwords made of words** in JSON, YAML or code (`"password": "swordfish"`). After `NAME=` they are hidden.
- **The full output file** of a long command, in the machine's temporary folder. What an agent reads of it is hidden.

## Chats already stored

```sh
node plugins/hide-secrets/scan.ts            # Pi Roam's, pi's and Rex's chats on this machine
node plugins/hide-secrets/scan.ts some/file  # or a file or folder
```

It opens everything read-only and prints counts, places and names, never a value. It needs Node 24 or later.

## Files

`detect.ts` (what is a secret; no Pi Roam in it), `known.ts` (the shell's own), `inputs.ts` (what comes in), `worker.ts`
(tool results, live output, requests), `scan.ts`.

The idea is pi-cloak's, an extension for pi that covers files by their name when `read` opens them.
