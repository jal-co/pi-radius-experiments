# Ask

Agents stop and ask you, and wait for the answer: several questions in one form, a yes or no, a pick, a written answer.

**Add to chat**: select words in a conversation and press Cmd+L (Ctrl+L) to quote them in your next message.

After [`rpiv-ask-user-question`](https://github.com/juicesharp/rpiv-mono/tree/main/packages/rpiv-ask-user-question) and
Pi's own `ctx.ui` prompts.

Tools (namespace `jalco__ask__tools`, switchable per place under Settings → Agent tools → Ask):

| Tool | Asks | Returns |
| --- | --- | --- |
| `questions` | 1–4 questions in one form: options with descriptions and markdown previews, multi-select, Other, a note each | `{ status, answers: [{ question, header, selected, other?, note? }], note? }` |
| `confirm` | a yes or no | `{ status, confirmed, note? }` |
| `select` | a pick from a list (or several) | `{ status, selected, other?, note? }` |
| `input` | a written answer | `{ status, text, note? }` |

Every call parks until a person answers: the answer is the call's result. `status` is `answered`, or `skipped` (the
person chose to reply in the chat), `expired` or `closed`.

While it waits, an open form stands stacked on the composer: a sheet that comes up from behind it, and goes back down once
it is settled (the plugin replaces the transcript's dock with one that has a slot for it). The Inbox and the request's
sheet show the same form in place.

**Another plugin's form** can stand there too: put `data-ask-dock` on an element of the form it draws for its request,
and while the request is open Ask moves that form from the request's card to the slot, under the request's title. One
such form shows at a time; the others wait named above it ("Next: …", with Show), and each goes back to its card once
settled. Command's Launch card does this.

Words in the composer go along with the answer as its note and leave the composer. A skip leaves them there, to send as
the reply; so does a draft with a file, a quote or a mention in it, which a note can't hold.

Files: `contract.ts` (request types and schemas), `tools.ts` (the tools, raise and park), `questions-form.tsx` and
`confirm-form.tsx` (the forms), `docked.tsx` (the sheet), `dock.tsx` (the slot above the composer),
`request-card.tsx` (the card of any request in the chat, and its full sheet: it replaces Pi Roam's `RequestCard` and
`RequestSheet`; the form inside is the asking plugin's).
