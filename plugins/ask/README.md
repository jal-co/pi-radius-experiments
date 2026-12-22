# Ask

Agents stop and ask you, and wait for the answer: several questions in one form, a yes or no, a pick, a written answer.

**Add to chat**: select words in a conversation and press Cmd+L (Ctrl+L) to quote them in your next message.

After [`rpiv-ask-user-question`](https://github.com/juicesharp/rpiv-mono/tree/main/packages/rpiv-ask-user-question) and
Pi's own `ctx.ui` prompts.

Tools (namespace `jalco__ask__tools`, switchable per place under Settings → Agent tools → Ask):

| Tool | Asks | Returns |
| --- | --- | --- |
| `questions` | 1–4 questions in one form: options with descriptions and markdown previews, multi-select, Other, a note each | `{ status, answers: [{ question, header, selected, other?, note? }] }` |
| `confirm` | a yes or no | `{ status, confirmed }` |
| `select` | a pick from a list (or several) | `{ status, selected, other? }` |
| `input` | a written answer | `{ status, text }` |

Every call parks until a person answers: the answer is the call's result. `status` is `answered`, or `skipped` (the
person chose to reply in the chat), `expired` or `closed`.

While it waits, an open questions form stands above the composer (the plugin replaces the transcript's dock with one
that has a slot for it); the Inbox and the request's sheet show the same form.

Files: `contract.ts` (request types and schemas), `tools.ts` (the tools, raise and park), `questions-form.tsx` (the
form), `dock.tsx` (the slot above the composer), `request-card.tsx` (the card of any request in the chat, and its full
sheet: it replaces Pi Roam's `RequestCard` and `RequestSheet`; the form inside is the asking plugin's).
