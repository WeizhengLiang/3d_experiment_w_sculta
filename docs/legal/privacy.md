# Error reports and crash recovery

Error reporting is off in the shipped configuration. The game writes errors to the browser console. After an uncaught error, unhandled promise rejection, startup error, or lost WebGL context, it stores a flag in local storage so the next load can show a recovery note. The game reads and clears this flag separately from your saved progress.

If the owner sets `VITE_ERROR_DSN`, the Sentry browser SDK sends error events to the configured GlitchTip server. The game reports each distinct fault once per session and sends at most 10 reports per session. Faults are distinct when their kind, exception name, message, current screen, or first stack frame differ. Each report contains these fields.

- The game build ID, the current screen (such as `title` or `investigate`), and the kind of fault (error, unhandled rejection, startup failure, hang, or lost WebGL context).
- The exception name and message. A hang message includes the frame gap in milliseconds. When a stack is available, each frame can include the function name, script filename, line, and column.
- A random event ID, the time of the event, the time it was sent, the event item type, the JavaScript platform, and the error severity.
- Sentry's SDK and package names and versions, its empty integration list, and its setting that asks the receiver to skip IP inference.

The ingestion URL contains the destination project ID, public project key, protocol version, and SDK client identification. As with any web request, the receiving server can see the connection's IP address and standard browser headers. The reporter omits credentials and the referrer. Saved games, settings, and the recovery flag stay on the device.
