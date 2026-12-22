# pi-roam-stuff

Plugins I made for [Pi Roam](https://pi.dev/roam), Earendil's app for working with coding agents, to make it feel like my
terminal setup: a command center over my Linear issues and agents, a darker theme, and small things I missed while using
it all day.

They are built for one person's setup and change often. Take what is useful; expect rough edges.

| Plugin | Folder | What it does |
| --- | --- | --- |
| Command | [`plugins/command`](plugins/command) | A board of what waits on you, today, your Linear issues and your agents' tasks: launch, message, stash, stop and clean up from the keyboard. A coordinator session dispatches work and hears the reports |
| Ask | [`plugins/ask`](plugins/ask) | Lets agents ask you things and wait: several questions in one form, yes or no, a pick, a written answer. Also **Add to chat**: select words in a conversation and press ⌘L |
| Pierre Dark | [`plugins/pierre-theme`](plugins/pierre-theme) | A near-black theme with Geist, a redone composer, makers' logos in the model picker, and Share on the tab row |

[`ui/`](ui) is the shadcn/ui kit Command and Ask are drawn with.

## Setup

You need Pi Roam 1.10 or later, running on macOS or Linux.

```sh
git clone https://github.com/jal-co/pi-roam-stuff
cd pi-roam-stuff
pi-roam plugin install "$PWD/plugins/pierre-theme"
pi-roam plugin install "$PWD/plugins/ask"
pi-roam plugin install "$PWD/plugins/command"
```

Each is a plugin of its own, so install only those you want, then reload the page. The server code of a plugin can reach
everything in your Pi: read it first. `pi-roam plugin remove <folder>` takes one out again.

### Command

Command works without either of these; the tabs that need them say what is missing.

- **Linear.** The server reads your issues with a personal API key it gets from [1Password's CLI](https://developer.1password.com/docs/cli/).
  Put a reference to it, never the key, in `~/.rex/linear.json`, with each team's repository folder if you like:

  ```json
  { "tokenRef": "op://Vault/Item/credential", "repositories": { "ENG": "/Users/you/dev/app" } }
  ```

- **Pull requests.** Their states come from the [GitHub CLI](https://cli.github.com): `gh auth login`.

Then open **Board** in the sidebar and press **Make the coordinator**. Its rules (`plugins/command/brief.ts`) are written
for me, by name: change them to yours.

## Changing things

Edit a plugin's files, then Apply on Pi's Plugins page (or `pi-roam apply`). After changing a component or a Tailwind
class, rebuild the kit first: `cd ui && npm install && npm run build`. [`AGENTS.md`](AGENTS.md) has the rest, for agents
and people alike.

## Credits

Much of this is other people's ideas, and some of it their work. [`CREDITS.md`](CREDITS.md) says whose.

## License

[MIT](LICENSE). The work of others listed in [`CREDITS.md`](CREDITS.md) keeps its own license.
