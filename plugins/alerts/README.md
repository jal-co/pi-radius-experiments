# Desktop alerts

macOS notifications from Pi Roam.

| Alert | When |
| --- | --- |
| **Needs you** | an agent asks something you can answer |
| **Failed** | a chat's run ended without an answer (not one you stopped) |
| **Finished** | a chat's run ended with an answer |

A chat you're looking at gives none, unless you've left the Mac for two minutes. Each chat keeps only its latest
Finished or Failed. Click an alert to open its chat in the Pi Roam app. Looking at a chat, or answering its request
anywhere, removes its alerts. They go to the owner of the Pi.

## Set it up

Install the plugin, then allow **Pi Alerts** when macOS asks. Sound, banners and Focus are in System Settings,
Notifications, Pi Alerts. It needs macOS 13 and Xcode's command line tools (`xcode-select --install`).

## A Pi on another machine

Its alerts show on your Mac too. Install the plugin on both, put the machine's ssh name in `~/.config/roam/hosts` on the
Mac, and apply the plugin there. The Mac reads them over ssh, so it needs a key that signs in by itself, and Pi Roam
running on the Mac. While the Mac sleeps they wait: it gets the newest 20 once it is back.

## How it works

macOS shows notifications only for an app, so the server builds a small one with your own Swift compiler
(`helper-source.ts`, about 100 lines) into Pi Roam's cache folder, and runs it while it runs (`helper.ts`). Nothing
leaves your machines.

`worker.ts` says how each run ended. `server.ts` follows the owner's request inbox and decides. `web.tsx` says which
chat has the focus and opens the one clicked.

Tests run a real server with a stand-in for the Mac app (`test/fake-helper.ts`), so nothing shows on the screen.
