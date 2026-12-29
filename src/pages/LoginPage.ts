import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { AccountCredentials, testData } from '../config/testData';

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

    const loginResponsePromise = this.page.waitForResponse(
      (res) => res.url().includes(testData.api.loginPath) && res.request().method() === 'POST',
      { timeout: 25_000 }
    );

    await this.submitButton.click();

    const loginResponse = await loginResponsePromise;
    expect(
      loginResponse.status(),
      `Oczekiwano poprawnego logowania (HTTP 200), otrzymano ${loginResponse.status()}`
    ).toBe(200);

    await this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
  }
}
