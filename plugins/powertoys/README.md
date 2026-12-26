# PowerToys

Small extras for sessions, panes and the sidebar. Turn each on or off in **Your preferences, PowerToys**.

| Extra | What it does |
| --- | --- |
| Timing | A pane that draws every turn as a waterfall: model calls, tools, nested calls and subagents |
| System meters | Processor, memory, disk and graphics of the machine Pi runs on, in the sidebar, for owners. Press them for the details |
| Pane buttons | Zoom, split and move, on the tab bar of a wide screen. `Shift+Mod+Enter` zooms too |
| Files in terminals | Drop files or paste an image: they are saved with the session's uploads and their paths typed, without Enter |
| Browser tab | Names the session and pane, and shows whether it is working |
| Images from files | Small pictures for the image files a message names. Off at first |
| Invite people | Hides that button above the message box while you are alone in a session |

## Install

```sh
pi-roam plugin install "$PWD/plugins/powertoys"
```

## What it reads

Timing keeps when things started and ended, and how many arguments a tool got, never what they said. The meters are read only
while an owner has them in view. Images come through Files, with your own access: nothing is fetched from the web.

## For agents

`jalco__powertoys__system_metrics`, and `jalco__powertoys__timing__read`, `__open` and `__close`.

## Where it comes from

A changed copy of PowerToys by [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins), version 0.7.5. What measures, records
and lays out the timing is his. What it looks like is new, made with the kit in `ui/`. Left out: previews of web links, the
filter of the model picker and the message box you can resize.
