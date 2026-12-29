import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { AccountCredentials } from '../config/testData';

export class LoginPage extends BasePage {
  readonly heading: Locator;
  readonly usernameInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;

  constructor(page: Page) {
    super(page);
    this.heading = page.getByRole('heading', { name: 'Zaloguj się' });
    this.usernameInput = page.locator('#username');
    this.passwordInput = page.locator('#password');
    this.submitButton = page.locator('form button[type="submit"]');
  }

  async open(): Promise<void> {
    await this.goto('/pl');
    await expect(this.heading).toBeVisible();
    await this.acceptCookiesIfVisible();
  }

  async login(credentials: AccountCredentials): Promise<void> {
    await expect(this.usernameInput).toBeVisible();
    await this.usernameInput.fill(credentials.email);
    await this.passwordInput.fill(credentials.password);

    await Promise.all([
      this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 30_000 }),
      this.submitButton.click(),
    ]);
  }
}
