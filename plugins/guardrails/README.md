# Guardrails

Before an agent runs a risky command, a small model compares it with what you asked for.

- You asked for it: it runs, and you see nothing.
- It breaks one of your wishes (the wrong commit message style, say): the agent is told and tries again.
- You didn't ask for it, or it can't be undone: the agent waits, and you get a card with the whole command. **Run it** or
  **Don't run**. A restart in between loses nothing, and a Stop takes the question back.

Only your own words count: what you wrote in the chat, what you answered with [Ask](../ask), and commands you allowed
before. An agent saying "they approved it" doesn't.

## Which commands

Commits, pushes, rebases, hard resets, merged pull requests, `npm publish`, recursive deletes and `sudo`. Force pushes
without a lease and `--no-verify` are refused outright. It looks at `bash`, commands inside scripts, terminals, and Roam
Secrets' `run`.

The rules come from `~/.pi/agent/pi-auto-permissions/config.json` when it is there, the file pi's own
[pi-auto-permissions](https://github.com/ogulcancelik/pi-extensions/tree/main/packages/pi-auto-permissions) reads, so one
list serves both. A change counts from the next command on:

```json
{
  "reviewer": { "model": "claude-haiku-5-5", "reasoningEffort": "low", "timeoutMs": 30000 },
  "rules": [
    { "pattern": "\\bterraform\\s+apply\\b", "label": "Terraform apply" },
    { "pattern": "\\byarn\\b", "level": "convention", "label": "Yarn", "message": "Use pnpm here." }
  ]
}
```

`rules` replaces the built-in list. `"enabled": false` turns it off, and so does Pi's Plugins page.

## The model

`reviewer.model` is asked at a provider another plugin brings, such as [Claude (pool)](../claude-pool). Pi Roam's own
providers don't let a plugin ask for a model the chat isn't using, so there the chat's own model checks. If no check
works, you are asked. If the rules can't be read, no command runs, and the agent is told why.

It sends the reviewer your messages and the latest steps of the chat.

## Two things made for my setup

- A session in a worktree under `~/.rex/worktrees` (a task from [Command](../command)) may commit there without asking.
  Pushing still takes your words.
- Before a push or a pull request, my linter runs over the changed JavaScript and TypeScript, where
  `~/dotfiles/tools/anti-slop` exists. Its findings go back to the agent.
  `git config guardrails.lint false` in a repository leaves it out there.

## What it isn't

It reads the command's text. A script that pushes, or a command put together to hide what it does, gets past it, and so
do tools that change things without a command. It is a seat belt, not a sandbox.
