# 0015 — Return to the blank desk after completion

Accepted on 23 December 2026.

Reload restores the selected file. A visitor returning for a second demonstration needs an explicit way back to arrival. **Play again** appears under **Collect certificate** on completed files. It clears the current selection, restores the default journey and focuses **Mark as done**. A pending command takes precedence.

Replay invalidates in-flight reads and stops polling the old file. A background read in a different tab cannot write its old selection back. The session, admission limits, signed record, certificate and score history stay intact. The UI has no file history picker, so visitors should print a certificate before leaving it.

The next explicit intake creates a new application through the existing command handler. Replay itself issues no command and needs no reset endpoint, database mutation or workflow cancellation.
