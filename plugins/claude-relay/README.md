# Claude relay

One model provider over the Anthropic sign-ins your Pi already has. You put your Claude subscriptions in an order. Chats use
the first one that is ready, and when it reaches its plan's limit the next one takes over until it resets.

The relay holds no credentials. For each request it asks the Anthropic provider whose turn it is for its own sign-in, so
tokens stay where Pi keeps them and are refreshed there.

## Set it up

1. In Pi Roam, sign in to Anthropic once for each subscription (**New here**, then **Anthropic**), and give each a name.
2. Turn off extra usage for each account at claude.ai. The relay won't use an account that has it on.
3. Make a **Claude relay** the same way.
4. In its Settings, choose **Add account** for each sign-in, and put them in order with the arrows.
5. Choose a model of "Claude relay" in a chat.

Only an owner of the Pi can change the accounts. Agents can use the relay but can't make one or set it up.

## When it moves on

- **At a plan's limit**, when Anthropic says the request was rejected for the plan. The refused request is sent again with the
  next account, and the full account waits until the time Anthropic named, for at most eight days.
- **Not at a passing 429.** Anthropic also answers 429 when requests come too fast. Pi waits and tries the same account again.
- **When an account can't answer:** signed out, removed, or not a subscription.

When no account is left, the chat says why for each one and when it resets. Nothing is sent.

A limit can be for one model only, while the relay sets the whole account aside. **Check again** in its Settings forgets the
limits it holds and reads extra usage again.

## What keeps it from costing money

- An account answers only when Anthropic has said in the last 24 hours that its extra usage is off. The relay asks again
  about every 30 minutes. An account it can't ask about isn't used.
- If an answer says that extra usage is allowed, the account is set aside at once.

Between two checks, extra usage that you turn on could still pay for a request. The answer to it stops the next one.

Pi's Anthropic sign-in sends requests as Claude Code does. Anthropic decides what a subscription may be used for, and it can
charge for or restrict that use.

## Good to know

- The models are those of the first account. An account whose plan lacks the chosen model refuses it.
- The prompt cache belongs to an account, so the first request after a move is read in full again.
