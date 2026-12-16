import { expect, type Page } from '@playwright/test';

export class LoginPage {
  constructor(private readonly page: Page) {}

  screen = () => this.page.getByTestId('login-screen');

  async goto() {
    await this.page.goto('/login');
  }

  async submit(identifier: string, password: string) {
    await this.goto();
    await this.page.getByTestId('login-identifier').fill(identifier);
    await this.page.getByTestId('login-password').fill(password);
    await this.page.getByTestId('login-submit').click();
  }

  /** Submits valid credentials and waits until the app has left the login screen. */
  async signIn(identifier: string, password: string) {
    await this.submit(identifier, password);
    await expect(this.page).not.toHaveURL(/login/);
  }
}
