# Contributing to See My Trackers

Thanks for wanting to help. This page says how changes get in and what a change needs before it can be merged.

## How changes get in

1. Fork the repository and create a branch from `main`.
2. Make your change, with tests.
3. Open a pull request against `main`. Nobody pushes to `main` directly, including the maintainer.
4. The automated checks must pass and the maintainer must approve before it is merged.

For anything larger than a small fix, open an issue first and describe what you want to change. That saves you from building something that won't be accepted.

## What every change needs

```bash
npm ci
npm test            # unit tests: must pass
npm run typecheck   # must be clean
npm run build       # must build all three browser packages
npx web-ext lint --source-dir dist/firefox --self-hosted   # 0 errors, 0 warnings
```

- **Tests come with the change.** Logic in `src/core/` needs unit tests in `tests/unit/`. A bug fix needs a test that fails without the fix.
- **Behavior changes need the end-to-end tests run locally**, because CI does not run them. The commands are in [AGENTS.md](AGENTS.md). Say in the pull request which browsers you ran them in.
- **Docs change with behavior.** If users would notice the change, update the README, and `LIMITATIONS.md` or `PRIVACY.md` where they apply.
- **One topic per pull request.** Small pull requests get reviewed sooner.

## What will not be merged

These are promises the extension makes to its users. They are listed in full under "Invariants" in [AGENTS.md](AGENTS.md).

- Any network request made by the extension itself: no telemetry, analytics, remote configuration or remotely loaded code.
- Storing or exporting raw identifiers. Values go through the existing hashing.
- Trusting the page. Anything a page can imitate must not decide how a consent message is read.
- Wording that states a legal conclusion. Findings say what was observed.
- New bundled data or dependencies without a license that fits (code is GPL-3.0-or-later; the tracker data is CC BY-NC-SA 4.0, non-commercial).
- GitHub Actions that are not pinned to a commit hash.

## Adding a consent banner or a finding

[AGENTS.md](AGENTS.md) has step-by-step lists for both. Check a banner's real behavior against its published code before writing an adapter, and include a fixture page.

## Reporting a security problem

Do not open a public issue. Use the private form described in [SECURITY.md](SECURITY.md).

## License of your contribution

By opening a pull request you agree that your contribution is licensed under GPL-3.0-or-later, the same as the rest of the code.
