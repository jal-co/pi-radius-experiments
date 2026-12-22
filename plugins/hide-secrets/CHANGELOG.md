# Changelog

## [0.1.0]

- First version: API keys, tokens, passwords and private keys are replaced by `[hidden: <name>]` in tool results, live
  output, mentioned files, pasted text and messages from other agents, before they are stored or sent to a model.
- A call that would write a marker to a file, or run it in a command, is refused.
- `scan.ts` counts the secrets in chats already stored, without changing or printing them.
