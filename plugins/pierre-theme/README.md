# Pierre Dark

Pi Roam's dark scheme in Pierre Dark, the palette of Justin's Rex terminal: a `#0a0a0a` canvas, `#fafafa` text,
Rex's cursor blue (`#009fff`) as the accent, its ANSI red, green and yellow for status, its selection colour, and
Geist with Geist Mono for type.

## Use it

Choose **Dark** (or System on a device in dark mode) under your account, Preferences, Appearance. The light scheme is
left as it is.

Geist and Geist Mono come with the plugin.

## How it works

`server.ts` adds a head script to every page (`PageHeadScripts`) that adopts one constructed stylesheet before the first
paint. The page's CSP refuses inline `<style>`, not constructed sheets. The sheet sets Elanor's `--semantic-*` tokens
under the `pi` brand's own dark selectors; an adopted sheet comes after the document's, so it wins. Everything drawn
from the tokens follows, terminals included.

Every colour is in `palette.ts`. Edit it, then Apply on the Plugins page and reload.

`model-picker.tsx` replaces Pi Roam's `ModelPicker` everywhere it asks for a model: the composer, forms and Settings.

`composer-controls.tsx` draws Attach, chat mode, Send and Stop. Pi Roam has nothing to replace those by, so they stand in
the composer's slot for plugins and press Pi's own buttons, which `composer.ts` hides while these are there. If this
part doesn't load, Pi's buttons show again. The text field is Pi Roam's own.

`return-key.ts` makes Return send on an on-screen keyboard, where Pi Roam adds a line, and labels the key Send. The New
line button beside Attach adds a line; Shift doesn't, as iOS turns it on by itself at the start of a sentence. A list
open at the caret still takes Return first. On a screen with a phone's size Return always sends; on a larger one only
while an on-screen keyboard takes room from the page, so not with one that floats.
