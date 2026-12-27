# Privacy

The game reports to its owner only through play analytics and error reports. Both are off in the shipped configuration. Saved games and settings stay on the device.

## Play analytics

If the owner sets both `VITE_ANALYTICS_URL` (the base URL of a self-hosted Umami server) and `VITE_ANALYTICS_SITE` (its website ID), the game posts a few play events to that server's `/api/send` address. If either is unset, or the browser reports that automation software controls it, the game sends no analytics request.

Each event contains only these fields.

- The website ID, the host name the game is served from, the fixed page path `/`, and the event name.
- The event data in this table. No other event is sent.

| Event | When | Data |
| --- | --- | --- |
| `game-start` | The player leaves the title screen. This happens once per page load. | None |
| `case-start` | A case opens: it has loaded and its storm begins. This includes when a saved game continues it. A load that fails sends nothing, so a retried load counts once. | The case ID |
| `deduction` | The player submits a deduction. | The case ID, the number of clues found in that case, and the result, `correct` or `wrong` |
| `case-solved` | A deduction is correct. | The case ID and the play time in whole seconds since the case opened in this page load. Only time in the storm, investigation and deduction screens counts, while the game is not paused, Settings is closed and the tab is visible. The notebook and dialogues are part of the investigation. |
| `settings-change` | A setting changes. | The setting's name, such as `textSize`, `volumes.music` or `keyBindings`, never its value. Each name is sent once per page load. |

A sample request body:

```json
{
  "type": "event",
  "payload": {
    "website": "5f2c9a4e-0b1d-4c3e-9a7f-2d6b8e1c4f30",
    "hostname": "game.example.com",
    "url": "/",
    "name": "deduction",
    "data": { "case": "pump-house", "clues": 3, "result": "correct" }
  }
}
```

The game sends at most 200 events per page load. It sets no cookie and stores no identifier for analytics. The event body has no referrer, page title, screen size or language field. Requests omit credentials and the `Referer` header. Because the body is JSON, the browser can first send an empty CORS check request to the same address.

As with any web request, the analytics server can see the connection's IP address and the headers the browser adds on its own. These include the user agent, the game's `Origin`, and `Accept-Language`, which can list the player's preferred languages. A default Umami server uses the IP address and user agent to count visitors and to report browsers, operating systems and countries. The game adds nothing to these headers.

## Error reports and crash recovery

The game writes errors to the browser console. After an uncaught error, unhandled promise rejection, startup error, or lost WebGL context, it stores a flag in local storage so the next load can show a recovery note. The game reads and clears this flag separately from your saved progress.

If the owner sets `VITE_ERROR_DSN`, the Sentry browser SDK sends error events to the configured GlitchTip server. The game reports each distinct fault once per session and sends at most 10 reports per session. Faults are distinct when their kind, exception name, message, current screen, or first stack frame differ. Each report contains these fields.

- The game build ID, the current screen (such as `title` or `investigate`), and the kind of fault (error, unhandled rejection, startup failure, hang, or lost WebGL context).
- The exception name and message. A hang message includes the frame gap in milliseconds. When a stack is available, each frame can include the function name, script filename, line, and column.
- A random event ID, the time of the event, the time it was sent, the event item type, the JavaScript platform, and the error severity.
- Sentry's SDK and package names and versions, its empty integration list, and its setting that asks the receiver to skip IP inference.

The ingestion URL contains the destination project ID, public project key, protocol version, and SDK client identification. As with any web request, the receiving server can see the connection's IP address and standard browser headers. The reporter omits credentials and the referrer. Saved games, settings, and the recovery flag stay on the device.
