import { ADMIN, expect, test } from '../../fixtures';
import { LoginPage } from '../../pages/login.page';

test('wrong password shows an error and stays on login', async ({ page }) => {
  const login = new LoginPage(page);
  await login.submit(ADMIN.username, 'not-the-password');
  await expect(login.screen()).toBeVisible();
  await expect(page).toHaveURL(/login/);
});

test('admin signs in and reaches the dashboard', async ({ adminPage }) => {
  await expect(new LoginPage(adminPage).screen()).toHaveCount(0);
});
