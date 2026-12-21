# Pierre Dark

Pi Roam's dark scheme in Pierre Dark, the palette of Justin's Rex terminal: a `#0a0a0a` canvas, `#fafafa` text,
Rex's cursor blue (`#009fff`) as the accent, its ANSI red, green and yellow for status, its selection colour, and
Geist with Geist Mono for type.

## Use it

Choose **Dark** (or System on a device in dark mode) under your account, Preferences, Appearance. The light scheme is
left as it is.

Geist Mono is used from the fonts installed on the device. For Geist in the UI too, install it
(`brew install --cask font-geist`); until then the UI uses the system font.

## How it works

`server.ts` adds a head script to every page (`PageHeadScripts`) that adopts one constructed stylesheet before the first
paint. The page's CSP refuses inline `<style>`, not constructed sheets. The sheet sets Elanor's `--semantic-*` tokens
under the `pi` brand's own dark selectors; an adopted sheet comes after the document's, so it wins. Everything drawn
from the tokens follows, terminals included.

Every colour is in `palette.ts`. Edit it, then Apply on the Plugins page and reload.
