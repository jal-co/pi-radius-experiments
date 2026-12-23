# Close tab

Cmd+W closes the tab or split you're in, also while you're clicked into a widget.

Pi Roam already has the command, **Close the pane**, on Cmd+; then W. Cmd+W is a setting away, except inside a widget:
keys pressed there never reach the page. This plugin passes that one on.

- The focus moves to what is left.
- The chat itself never closes, and from the chat Cmd+W closes nothing beside it.
- Closing a tab stops nothing. A subagent or a terminal's program in it runs on, and the tab can be opened again.

## Set it up

1. Install the plugin.
2. Add the key, in Settings, **Keyboard shortcuts**, **Close the pane**, or for everyone in `keybindings.json` beside
   the Pi's `pi.json`:

   ```json
   { "pi.layout.close": { "add": ["mod+w"] } }
   ```

3. In the Mac app, Cmd+W is File, **Close**, which closes the window, and a page never sees a key the menu has. Give
   Close another one: System Settings, Keyboard, Keyboard Shortcuts, **App Shortcuts**, **+**, choose Pi Roam, type
   `Close` and press Shift+Cmd+W. Then quit and reopen the app.

Chrome and Firefox keep Cmd+W for their own tabs, so there use Cmd+; then W. Off a Mac `mod+w` is Ctrl+W: a terminal
keeps that for itself, and this plugin leaves it alone.

## How it works

`web.tsx` puts a listener into each widget's frame, through the bridge Pi Roam has there to run code (`frame.ts`). On
Cmd+W it moves the focus to the widget's tab and presses the key again on the page. A widget that handles Cmd+W itself
keeps it. That bridge is not a published API: `test/close.browser.test.ts` fails if a new Pi Roam changes it, and then
only Cmd+W inside widgets stops working. Pages and PDFs shown by Files are frames too, and keep their keys.
