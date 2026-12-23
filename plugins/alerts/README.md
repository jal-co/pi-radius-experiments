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

### Without the plugin on the Mac

macOS can read the other machine's alerts by itself, from login on, whether or not a Pi runs on the Mac. In a checkout of this
repository on the Mac, with the machine in `~/.config/roam/hosts`:

```sh
node plugins/alerts/mac.ts install     # again after an update or a change to the hosts
node plugins/alerts/mac.ts uninstall
```

It needs Node 24 or later. A click opens the chat in the Pi Roam app when its Pi is at Radius. The app finds
that Pi through the Mac's own, so keep that one signed in to Radius. Without the app, or at a host name, the chat opens in
your browser. Don't run it
beside the plugin on a Pi on the same Mac: both would show each alert. Its log is `~/Library/Logs/Pi Alerts.log`.

## How it works

macOS shows notifications only for an app, so the server builds a small one with your own Swift compiler
(`helper-source.ts`, about 100 lines) into Pi Roam's cache folder, and runs it while it runs (`helper.ts`). Nothing
leaves your machines.

`worker.ts` says how each run ended. `server.ts` follows the owner's request inbox and decides. `web.tsx` says which
chat has the focus and opens the one clicked.

Tests run a real server with a stand-in for the Mac app (`test/fake-helper.ts`), so nothing shows on the screen.
