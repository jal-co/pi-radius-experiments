# pi-radius-experiments

Justin's Pi Roam plugins and experiments.

| Plugin | Folder | What it does |
| --- | --- | --- |
| `jalco.pierre` | `plugins/pierre-theme/` | Pierre Dark theme (Rex's palette), the redone composer, maker logos in the model picker |
| `jalco.ask` | `plugins/ask/` | Asking primitives for agents: `questions`, `confirm`, `select`, `input`, with the form above the composer |
| `jalco.command` | `plugins/command/` | Command center: an inbox, Linear issues with Launch, task sessions, and a Command session that coordinates |

Each folder under `plugins/` is one plugin, installed into Pi Roam as a folder source:

```sh
pi-roam plugin install ~/dev/pi-radius-experiments/plugins/<folder>
```

Edit, then Apply on the Plugins page (or `pi-roam apply`) and reload.

## `ui/`

The shadcn/ui kit the plugins share. `npm install && npm run build` there writes each plugin its `kit/`.
