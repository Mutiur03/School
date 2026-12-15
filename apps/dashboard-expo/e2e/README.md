# E2E (Playwright on Expo web)

`pnpm --filter dashboard-expo test:e2e` (Postgres + Redis must be running). Filter with
`pnpm test:e2e specs/students`. `E2E_REUSE_BUILD=1` skips the web export, `TEST_LOGS=1` shows API logs.

```
e2e/
  support/    Node-side stack: stack.mjs (boot), seed.mjs (DB data), static-server.mjs, constants.mjs, constants.json
  fixtures/   `test`/`expect` for specs (adminPage, ...). Import from here, not @playwright/test
  pages/      one page object per screen: selectors + actions, no assertions about business rules
  specs/<feature>/<name>.spec.ts
```

Adding a test: put the spec under `specs/<feature>/`, reuse or add a page object, and use
`data-testid` (RN `testID`) selectors. New seed data goes in `support/seed.mjs`; specs that
mutate data create and clean up their own rows so they stay order-independent.
