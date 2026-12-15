import type { Page } from '@playwright/test';

export class StudentsPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto('/students');
  }

  row = (name: string) => this.page.getByText(name);

  async search(text: string) {
    await this.page.getByTestId('student-search').fill(text);
  }
}
