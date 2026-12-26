# System Map

Maps of how services connect, which people and agents read and change together.

In a session, **+**, **New…**, **System Map**. Start from one of five examples, or paste a map as JSON.

- Press a card to see what it touches, or a path above the map to follow it.
- Drag to move, scroll to zoom, **Fit** for the whole map. The download button saves it as an SVG.
- **Map spec** edits the JSON. If someone saved first, your draft stays.
- **Send to agent** sends what you selected and a note. While an agent works on the map, you see its pointer and callouts.

A map holds up to 20 zones, 64 cards and 100 connections.

## Install

```sh
pi-roam plugin install "$PWD/plugins/systemmap"
```

## Chart scripts

A script reads one HTTPS address or one file of the workspace every few seconds or hours, and updates cards and charts. An
agent can write one, but it starts turned off: only an owner of the Pi can give it a token, test it or turn it on.

A script runs apart from the server, without network, files or processes of its own. It gets what was read for it and can only
change cards and charts that exist. The address must answer without redirects, in 64 KB at most. Tokens are kept with Pi's
secrets, and an agent never gets one.

## For agents

`jalco__systemmap__map__make`, `__read`, `__view`, `__write`, `__change`, `__sample`, `__sources`, `__script`, `__point`,
`__highlight`, `__annotate` and `__clear`.

## Where it comes from

A changed copy of System Map by [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins), version 0.1.5. The map, its routing
and the scripts are his. The controls and panels are new, made with the kit in `ui/`. Maps made with his plugin don't open in
this one: copy their JSON over.
