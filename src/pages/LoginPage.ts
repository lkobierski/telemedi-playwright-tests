import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { AccountCredentials, testData } from '../config/testData';
import {
  assertLoginAllowed,
  markLoginFailedInCurrentRun,
} from '../config/loginCircuitBreaker';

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
    assertLoginAllowed();
    await this.registerUnexpectedDialogHandler();
    await this.goto('/pl');
    await expect(this.heading).toBeVisible();
    await this.acceptCookiesIfVisible();
  }

  async login(credentials: AccountCredentials): Promise<void> {
    assertLoginAllowed();
    await expect(this.usernameInput).toBeVisible();
    await this.usernameInput.fill(credentials.email);
    await this.passwordInput.fill(credentials.password);

    const loginResponsePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()).endsWith(testData.api.loginPath) &&
        res.request().method() === 'POST',
      { timeout: 25_000 }
    );

    try {
      await this.submitButton.click();

      const loginResponse = await loginResponsePromise;
      if (loginResponse.status() !== 200) {
        markLoginFailedInCurrentRun(`HTTP ${loginResponse.status()} z ${testData.api.loginPath}`);
      }
      expect(
        loginResponse.status(),
        `Oczekiwano poprawnego logowania (HTTP 200), otrzymano ${loginResponse.status()}`
      ).toBe(200);

      await this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 25_000 });
      await this.dismissUnexpectedDialogsIfVisible();
    } catch (error) {
      markLoginFailedInCurrentRun(error instanceof Error ? error.message : 'Błąd logowania');
      throw error;
    }
  }
}
