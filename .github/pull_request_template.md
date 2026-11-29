## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## How it was checked

- [ ] `npm test` passes
- [ ] `npm run typecheck` is clean
- [ ] `npm run build` and `npx web-ext lint --source-dir dist/firefox --self-hosted` are clean
- [ ] New or changed behavior has tests
- [ ] End-to-end tests run locally (say which browsers), or not needed because:
- [ ] Docs updated (README, LIMITATIONS, PRIVACY) or not needed

## Promises to users

- [ ] The extension still makes no network requests of its own
- [ ] No raw identifiers are stored or exported
- [ ] Nothing a page can imitate decides how a consent message is read
