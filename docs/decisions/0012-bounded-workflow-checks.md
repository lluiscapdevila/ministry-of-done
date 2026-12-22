# 0012 — Bound workflow concurrency and isolate timing samples

Accepted for local and CI checks on 22 December 2026.

The P13 aggregate took 918 seconds locally against a 900-second CI job budget. Departments took 264 seconds. Desk, clerk and playable tests together took roughly 250 seconds. Most of that time was spent waiting for real workflow events.

Keep one runner and one database. Run departments alongside the serial desk, clerk and playable suites. Each test still starts its own worker, Dev Server and schema. Both groups must settle before shared cleanup or the next stage. A failure in either fails the gate. Keep database plan checks, release packaging and the journey suite outside that overlap. The journey records database-wide counters and tests different paths for restart, signal loss, replay, visual queue behavior and prompt visitors.

Share only the test lifecycle. Preserve per-case setup, fault injection, real waits, teardown, scenario definitions and all existing time limits. CI installs the Chromium headless shell used by every browser launch, along with system dependencies. A future headed or browser-channel test will require a matching install.
