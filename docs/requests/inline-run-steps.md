# Request: let a run's steps unfold in place in the transcript

**To:** Earendil (Pi Roam, transcript plugin)
**From:** Justin

## What happens now

Between two answers, a run of the agent's work is one line ("Ran 3 scripts · 7 steps"). Pressing it always opens the
run in the Steps pane beside the conversation (a sheet on a phone). The detail level changes how much shows, but no
level gives a line that folds its steps open where it is, and no extension point lets a plugin draw that line itself.

## What I'd like

Pressing a run's line unfolds its steps right under it, in the transcript, and pressing again folds them. This is how
T3, Claude and pi's own TUI behave, and it keeps the reader in the conversation instead of splitting the screen for a
glance at three calls. The Steps pane stays one press away (an "Open in Steps" button on the unfolded run).

Either of these would do it:

1. **A setting.** A transcript preference, say `pi.transcript.runs: "pane" | "inline"`, where `inline` makes the run line
   a disclosure over the same rows "Every step" draws, folded by default once the run ends.
2. **A token.** The run line as a component token (`RunLine { run, steps, working, open, BuiltIn }`) a plugin may
   replace, with the steps' rows handed over as finished pieces, as `ComposerFooterView` hands over the pickers.

## What I do meanwhile

A theme plugin (`jalco.pierre`, `plugins/pierre-theme/steps-fold.ts` in this repo) sets the transcript to "Every step"
and groups each run's step and thought rows under a "Used N tools" line it inserts itself. It works, but it reads the
transcript's `data-row-key` prefixes (`s:`, `th:`, `act:`) and inserts its own element into the list React owns, so any
change to the rows' markup breaks it. A supported way would let it go.
