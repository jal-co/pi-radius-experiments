# Home page

A calm page to start from. It is an app of its own beside Pi's Home, which stays as it is.

- **Waiting for you**: questions and approvals, pull requests to merge, sessions that failed or are stuck, work that is
  ready, new answers. A press opens the session.
- **Working now**: what each session does and for how long.
- **Earlier**: the last sessions.
- **Plan limits**: how much of each plan is used and when it starts over.
- **Your Pi**: models, what new sessions start with, settings, the tour, and **Start Pi here**, which makes this the first
  page for everyone on this Pi. Only an owner sees that switch. Off, Pi starts with its own Home again.

## Better with these

It works alone. Each of these tells it more:

| Plugin | What it adds |
| --- | --- |
| [Command](../command) | What tasks report, and what you hid on the board |
| [jalco-sidebar](../jalco-sidebar) | Each session's repository |
| [Claude (pool)](../claude-pool) | Plan limits. No other provider's can be read, so without it the page says so |

What you stashed stays out of the page until it is back.

## How it works

Command, jalco-sidebar and Claude (pool) each offer a component that hands over what they know (`for-home.ts` there, the
same file here as `from-*.ts`). Where one isn't installed its component doesn't exist, and the page leaves that part out.
The rule for what is stashed is the sidebar's, repeated in `stash.ts`. A test fails when any of these differ.

The layout and the idea follow [Tenpi Pick Up](https://github.com/moeghashim/tenpi) by Moe Ghashim.
