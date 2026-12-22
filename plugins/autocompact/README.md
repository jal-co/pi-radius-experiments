# Autocompact

Keeps long chats quick and cheap. When a chat's context passes a target, Pi summarizes its older part in the background; a
second, higher threshold makes the next request wait for it. The transcript itself stays whole.

> A changed copy of [Context autocompact](https://github.com/andornaut/pi-roam-context-autocompact) by andornaut (MIT, see `LICENSE`), for Pi Roam 1.10 and drawn with shadcn/ui. It starts earlier than the original.

## Behavior

- Learns each runtime model's provider-thing id, model id and context window from Durable's existing generation and compaction hooks.
- Contributes live per-model overrides through `HarnessSettings` (`pi.harness.settings`), applying the policy across sessions without per-conversation setup.
- Starts background compaction at a soft target and keeps a later hard threshold as a safety net.
- Scales answer reserve and recent verbatim context for smaller windows.
- Leaves invalid or tiny context windows to Durable's defaults.
- Preserves the stored transcript. Compaction summarizes older model-visible entries; it does not delete them.

For a model with a **1,048,576-token** context window, the default policy is:

| Setting | Value | Effect |
| --- | ---: | --- |
| Soft background target | 256,000 tokens | Background compaction starts above 250 KiB |
| Blocking threshold | 409,600 tokens | Blocking compaction starts above 400 KiB |
| `reserveTokens` | 638,976 | Context window minus the blocking threshold |
| `backgroundTokens` | 153,600 | Distance between blocking and background thresholds |
| `keepRecentTokens` | 20,000 | Recent context kept verbatim |

The general calculation, using the configured background target `B` and blocking threshold `H`, is:

```text
answer reserve = min(16,384 tokens, max(1 KiB, 5% of context window))
hard threshold = min(H, context window - answer reserve)
soft threshold = min(B, 70% of context window, hard threshold)
recent context = min(20,000 tokens, max(1 KiB, 5% of context window))
```

The defaults are `B = 250 KiB` and `H = 400 KiB`.

## Settings

Open the seeded **Compaction thresholds** thing and choose **Settings** to edit two integer values in KiB (1 KiB = 1,024 tokens):

- **Background compaction target**, default **250 KiB**.
- **Blocking safety threshold**, default **400 KiB**. This is a safety threshold, not a second background schedule: Durable waits for compaction before the next request above it.

Each field saves on blur. The background target must be smaller than the blocking threshold; the server validates every update and writes the pair atomically. Values range from 1 through 1,048,576 KiB. Workers follow changes live and recompute overrides for models they have already learned, without per-session setup or a restart.

These are advisory estimates, not a hard context-size cap. Provider token counts and Pi's estimates can differ.

## Privacy and safety

The plugin reads only runtime model metadata and its two numeric threshold settings: provider-thing id, model id, context window, background KiB and blocking KiB. It reads no credentials or message content, makes no external network requests, and keeps no transcript or model catalog of its own. It owns one seeded **Compaction thresholds** thing whose server value stores only the two KiB numbers.

Durable performs compaction and its summarization request. That request counts toward model usage.

The first request after a worker reload learns the runtime catalog. Until then, Durable's default compaction policy applies; subsequent threshold checks use the learned overrides and current settings. A conversation's own model-specific override can replace a field, and another plugin contributing the top-level `compaction` setting can conflict with this plugin.
