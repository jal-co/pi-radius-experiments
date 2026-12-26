# pi-roam-stuff

Plugins I made or use (with modifications) for [Pi Roam](https://pi.dev/roam), Earendil's app for working with coding
agents, to make it feel like my terminal setup: a command center over my Linear issues and agents, a darker theme, and
small things I missed while using it all day.

They are built for one person's setup and change often. Take what is useful; expect rough edges.

**Made here**

| Plugin | What it does |
| --- | --- |
| [Command](plugins/command) | One board for what waits on you: questions to answer in place, pull requests to merge, your Linear issues and every agent task. A coordinator chat dispatches work and hears the reports |
| [Home page](plugins/home-page) | A calm page to start from: what waits for you, what works now, your last sessions, and how much of your plans is used |
| [Ask](plugins/ask) | Agents stop and ask you: several questions in one form, a yes or no, a pick, a written answer. Also **Add to chat**: select words and press Cmd+L |
| [Agent messages](plugins/agent-messages) | What agents write to each other, as one line each in the chat: a report, a request, a reply. What needs you stands out |
| [Pierre Dark](plugins/pierre-theme) | A near-black theme with Geist, its own composer controls and model picker, and Share on the tab row |
| [Desktop alerts](plugins/alerts) | macOS notifications when an agent needs you, fails or finishes. Click one to open the chat |
| [Close tab](plugins/close-tab) | Cmd+W closes the split you're in, also while you're clicked into a widget |
| [Guardrails](plugins/guardrails) | A small model checks commits, pushes, deletes and the like against what you asked for. What you didn't ask for waits for your yes |
| [Hide secrets](plugins/hide-secrets) | API keys, tokens and passwords are hidden before a chat stores them or a model reads them |
| [Claude relay](plugins/claude-relay) | Several Anthropic sign-ins as one model provider, in your order. One at its limit waits for its reset while the next answers |

**Changed copies of other people's**, for Pi Roam 1.10 and in the same look

| Plugin | What it does | Original |
| --- | --- | --- |
| [jalco-sidebar](plugins/jalco-sidebar) | The sidebar as one list: sessions by repository, where each stands, its pull requests, Stash and Clean up | Based on [Threads](https://github.com/dbachelder/pi-roam-threads) by Dan Bachelder |
| [GitHub](plugins/github) | A session's pull request beside its chat: checks, reviews, open threads. Watch it and the agent hears of changes | [Pepijn Senders](https://github.com/PepijnSenders/pi-roam-plugins) |
| [Roam Secrets](plugins/roam-secrets) | An agent asks for a password or token and uses it without seeing it | [haytham](https://github.com/haytham818/pi-roam-plugins) |
| [Autocompact](plugins/autocompact) | Summarizes long chats in the background, earlier than Pi does | [andornaut](https://github.com/andornaut/pi-roam-context-autocompact) |
| [Claude (pool)](plugins/claude-pool) | Several Claude subscriptions as one model provider: sessions take turns, and one whose limit is reached hands the request to the next | [Daniel Griesser](https://github.com/HazAT/pi-roam-plugins) |
| [Subscriptions](plugins/subscriptions) | How much of each provider's plan or credit is used, as one line in the sidebar. A press shows when it starts over and whether it lasts | [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins) |
| [Office](plugins/office) | Word documents, spreadsheets, slides and CSV files open in Files, and agents read and write them | [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins) |
| [PowerToys](plugins/powertoys) | How long each turn, tool and subagent took, meters of the machine in the sidebar, pane buttons, and files dropped into terminals | [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins) |
| [Usage](plugins/usage) | Tokens, cost and prompt cache of the last 7 or 30 days, by model | [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins) |
| [System Map](plugins/systemmap) | Maps of how services connect, which people and agents read and change together | [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins) |

[`ui/`](ui) is the shadcn/ui kit they are all drawn with.

## Setup

You need Pi Roam 1.10 or later, running on macOS or Linux.

```sh
git clone https://github.com/jal-co/pi-roam-stuff
cd pi-roam-stuff
pi-roam plugin install "$PWD/plugins/pierre-theme"
pi-roam plugin install "$PWD/plugins/ask"
pi-roam plugin install "$PWD/plugins/command"
# and any of: agent-messages, alerts, close-tab, guardrails, hide-secrets, home-page, jalco-sidebar, github, roam-secrets, autocompact, claude-pool, claude-relay
```

Each is a plugin of its own, so install only those you want, then reload the page. The server code of a plugin can reach
everything in your Pi: read it first. `pi-roam plugin remove <folder>` takes one out again.

### Update

```sh
bin/roam update   # Pi Roam and these plugins, on this machine and those in ~/.config/roam/hosts
bin/roam status   # what runs, and what is newer
bin/roam open box # box's Pi Roam in your browser, signed in, over ssh
```

On Linux, `bin/roam setup` installs Pi Roam as a service of yours that starts with the machine (it needs
[mise](https://mise.jdx.dev)). An update there keeps a copy of your Pi's data and goes back to the version before if the
new one doesn't start. On a Mac the Pi Roam app updates itself. `~/.config/roam/hosts` has an ssh name a line, with the
checkout's folder there if it isn't `~/dev/pi-roam-stuff`.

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
