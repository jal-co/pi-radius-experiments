# Changelog

## [0.1.0]

- First version: one model provider over several Claude subscriptions, each a token in 1Password, with sessions taking
  turns and staying on their account, and a request handed to the next account when one's limit is reached or its token
  is refused before any answer came. Settings show each account's state, cooldown and usage, and let Admins edit the
  accounts. Based on HazAT's Claude Code plugin 0.2.0.
- Claude's bloom in Claude's own colour as the provider's icon.
