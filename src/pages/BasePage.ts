import { Locator, Page } from '@playwright/test';

export abstract class BasePage {
  protected readonly page: Page;
  protected readonly acceptCookiesButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.acceptCookiesButton = page.getByRole('button', { name: 'Akceptuję' });
  }

  async goto(path = ''): Promise<void> {
    await this.page.goto(path, { waitUntil: 'domcontentloaded' });
  }

  /**
   * Akceptuje baner cookies, jeśli jest widoczny (bez błędu, gdy został już zaakceptowany).
   */
  async acceptCookiesIfVisible(): Promise<void> {
    const isVisible = await this.acceptCookiesButton
      .waitFor({ state: 'visible', timeout: 3000 })
      .then(() => true)
      .catch(() => false);

    if (isVisible) {
      await this.acceptCookiesButton.click();
      await this.acceptCookiesButton.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
    }
  }
}
