# For agents working here

Plugins for Pi Roam: one folder each under `plugins/`, and the UI kit they share in `ui/`. This repository is public.
`CLAUDE.md` is this file.

## Before you change anything

- Read Pi Roam's own docs instead of guessing: the `pi__docs__tools` tools (start with `pi:pi-roam`, `pi:plugins`), or
  `docs/` in the installed package.
- Import only what plugins may: `@earendil-works/pi-roam/v1…` and the host packages. Never the base's `src/`, another
  plugin's folder, or `@base-ui/react/*` parts the build refuses.
- Prefer Pi Roam's extension points (registries, component tokens, commands, mention types) over CSS on its private class
  names. Where the theme must style its pages, use its `data-*` attributes.

## Rules

- **Stored data.** A change to a stored schema, even an optional field, needs its version bumped and `migrate` to take the
  old one, or the plugin won't load. Check this again right before an apply.
- **`package.json`.** Leave out `peerDependencies` and `dependencies`: a changed one puts a folder plugin in "needs install".
- **The kit.** `ui/src/components/ui` is shadcn's code: add with `npx shadcn@latest add <name>`, export it from
  `ui/src/index.ts`, and run `npm run build` in `ui/`. Commit the built `kit/` folders. Give overlays
  `container={portalRoot()}`. Every element drawn with it sits inside `[data-ui="<plugin>"]`; its styles reach nothing else. What another plugin draws in there (a request's form) goes in an element with `data-guest-of="<plugin>"`. The build gives each plugin only the components it imports from `./kit/kit.js`, so rebuild after a new import too.
- **Nothing of Pi's own look** (`@earendil-works/elanor-react`, `ErrorLine`, `RowSheet`…) in what we draw: use the kit. Exceptions: rows inside Pi's Settings lists, Pi's Share sheet, and the sidebar's collapse trigger.
- **Changed copies** (github, roam-secrets, autocompact) keep their `name`, `LICENSE` and credit. jalco-sidebar, a copy of Threads, has a name of its own; it keeps the `LICENSE`, the credit, and Threads' name on what it stores (`stored.ts`). Never push to their originals.
- **Colours** are Pi Roam's `--semantic-*` tokens, or the kit's names for them. No fixed colours outside the palette.
- **Screens.** Check a change at 1280, 962×676 (a foldable) and 390 wide. What hover shows needs another way in by touch.
- **Secrets.** Keep keys in memory on the server, never in a file, a log, an error or the page. Pass values to a shell as
  arguments, never inside its script.
- **People decide.** Only the Command session's agent may launch a task without a press, for work the person approved in
  its chat; other agents launch nothing. Nothing here pushes, merges or forces. A worktree goes without a press only
  once its pull request is merged and nothing in it would be lost.
- **No pull requests.** Work lands on `main` directly: ask once to push it there, never to open a PR.
- **Nothing private.** No real issue ids, names of customers, hosts or home folders, in code, tests or screenshots.

## Checking

Link the running Pi's packages as `node_modules` in the plugin (ignored by git), run its tests, then remove the link:

```sh
node --import @earendil-works/pi-roam/v1/testing/register --test "test/*.test.ts"
```

Set `REX_LINEAR_CONFIG=/nonexistent` so no test reads a real Linear account; browser tests also need
`PI_ROAM_BROWSER_TESTS=1` and `CHROMIUM_BIN`. After an apply, check that each plugin says `loaded`, and look at the page.

The tests run without checking types, so check those too before every commit and push: `tsc -p .` in the plugin, with Pi
Roam's `tsconfig.plugin.json`. It must print nothing. An error that was on main already gets fixed or reported, never
filtered out.

## Commits

Conventional Commits, one change each, with the plugin's `CHANGELOG.md` updated. No mention of AI tools as authors. Credit
code and ideas from elsewhere in `CREDITS.md`, with their license; don't copy from a repository that has none.
