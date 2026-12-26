# Changelog

## [Unreleased]

- The Home page plugin can show how much of each account's limits is used.
- Claude is no longer told that it works in an empty temporary folder without git on the Pi's machine: that is where the
  `claude` command runs, not the session. Only Pi Roam's own line on the machine and folder is left. Chats from before
  get this too; the first answer of each writes its prompt cache once more.

## [0.1.0]

- First version: one model provider over several Claude subscriptions, each a token in 1Password, with sessions taking
  turns and staying on their account, and a request handed to the next account when one's limit is reached or its token
  is refused before any answer came. Settings show each account's state, cooldown and usage, and let Admins edit the
  accounts. Based on HazAT's Claude Code plugin 0.2.0.
- Claude's bloom in Claude's own colour as the provider's icon.
