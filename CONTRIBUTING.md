# Contributing to the Ministry of Done

A good change keeps the visitor's job simple. The Ministry handles the paperwork.

- [Report a bug or suggest a feature](https://github.com/lluiscapdevila/ministry-of-done/issues/new/choose).
- [Report security issues privately](SECURITY.md). Keep credentials, cookies and private records out of public reports.

## Make a change

1. Fork the repository and create a branch from `main`. Follow the [local setup](README.md#run-locally). You can run the game and tests without Cloud credentials.
2. Keep the change focused. Add a regression test for a bug and update the relevant documentation. For changes to workflow behavior, read the [architecture agreements](docs/design/architecture-agreements.md) and [upstream standards](docs/design/upstream-standards.md).
3. Run `pnpm check` with local fixtures. Report any checks you could not run. Never use the hosted game or production credentials for automated tests.
4. Open a pull request against `main`. Use a descriptive title such as `fix(desk): restore focus after replay`. Explain the user-visible result and how you checked it.

## Review and merge

GitHub requests a review from the maintainer when a contribution is ready. A maintainer reviews external workflow changes before approving CI runs. Pin GitHub Actions to full commit SHAs and include the release tag in a comment.

Changes to `main` go through a pull request. The GitHub Actions check named `local` must pass against the latest base and all review conversations must be resolved. The sole maintainer can merge their own passing changes without a second reviewer. Merging does not deploy the hosted game.
