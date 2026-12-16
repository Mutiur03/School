import { ADMIN, expect, test } from '../../fixtures';
import { LoginPage } from '../../pages/login.page';

test('wrong password shows an error and stays on login', async ({ page }) => {
  const login = new LoginPage(page);
  await login.submit(ADMIN.username, 'not-the-password');
  await expect(page.getByText("Those details didn't match")).toBeVisible();
  await expect(login.screen()).toBeVisible();
  await expect(page).toHaveURL(/login/);
});

test('admin signs in and lands on the dashboard overview', async ({ adminPage }) => {
  await expect(adminPage.getByTestId('kpi-strip')).toBeVisible();
  await expect(new LoginPage(adminPage).screen()).toHaveCount(0);
});
