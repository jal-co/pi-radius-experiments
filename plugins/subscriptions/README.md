# Subscriptions

How much of each model provider's plan or credit is used, and whether it lasts until it starts over.

- **In the sidebar**: one line for each account, with its two fullest limits. The circle around its logo fills with the fuller one. A limit turns yellow when it would run out
  before it starts over, and red when it is reached. Press a line for the rest.
- **Folded sidebar, or lines hidden**: a ring in the sidebar's foot, for the provider of the chat you are in.
- **Beside a chat**: **Subscriptions** in a session's **+** menu shows every account at once.
- **Your preferences > Subscriptions** hides the lines.

The tick on a bar is where even use would stand by now.

It knows GitHub Copilot, Anthropic, OpenAI Codex, OpenCode Go, Radius, xAI, OpenRouter, DeepSeek and Moonshot AI. OpenAI's
ChatGPT sign-in can't be read, so it links to ChatGPT's own usage page. Only an owner of the Pi sees any of it.

## When a Claude account hits its limit

With several Anthropic sign-ins, a chat can go on with another one. Press an account's line and turn on **Move chats here at
a limit**. Do that only for an account with usage credits off: a request can't be stopped from costing money once it is sent.
An account that Anthropic says has extra usage on is never used, whatever its switch says.

The chat takes the account with the most room that has the same model, and stays there. An account that refused a request is
passed over for five minutes. When none is left, Pi shows the limit as before.

## How it works

The server asks each provider with the sign-in Pi already has, at that provider's own address, and sends the page only the
numbers. Agents have `jalco__subscriptions__status` for the providers their session may use.

## Where it comes from

A changed copy of Subscriptions by [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins), version 0.1.8. What asks the
providers is his. What it looks like is new, made with the kit in `ui/`. Don't run both: they would show the same limits
twice.
