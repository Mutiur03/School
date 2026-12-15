/**
 * Import `test` and `expect` from here, never from '@playwright/test', so every spec gets the
 * same fixtures. Add new ones (e.g. teacherPage) by extending `test` below.
 */
import { expect, test as base, type Page } from '@playwright/test';
import constants from '../support/constants.json';
import { LoginPage } from '../pages/login.page';

export const { admin: ADMIN, students: STUDENTS } = constants;

export const test = base.extend<{ adminPage: Page }>({
  /** A page already signed in as the seeded school admin. */
  adminPage: async ({ page }, provide) => {
    await new LoginPage(page).signIn(ADMIN.username, ADMIN.password);
    await provide(page);
  },
});

export { expect };
