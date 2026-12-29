import { Locator, Page } from '@playwright/test';

export abstract class BasePage {
  protected readonly page: Page;
  protected readonly acceptCookiesButton: Locator;
  private unexpectedDialogHandlerRegistered = false;

  constructor(page: Page) {
    this.page = page;
    this.acceptCookiesButton = page.getByRole('button', { name: 'Akceptuję' });
  }

  protected getPathname(rawUrl: string): string {
    try {
      return new URL(rawUrl).pathname;
    } catch {
      return rawUrl;
    }
  }

  async goto(path = ''): Promise<void> {
    await this.page.goto(path, { waitUntil: 'domcontentloaded' });
  }

  /**
   * Akceptuje baner cookies, jeśli jest widoczny (bez błędu, gdy został już zaakceptowany).
   */
  async acceptCookiesIfVisible(): Promise<void> {
    const isVisible = await this.acceptCookiesButton
      .waitFor({ state: 'visible', timeout: 2500 })
      .then(() => true)
      .catch(() => false);

    if (isVisible) {
      await this.acceptCookiesButton.click();
      await this.acceptCookiesButton.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
    }
  }

  /**
   * Rejestruje obsługę nieoczekiwanych okien modalnych na wspólnym koncie (np. ComingNearestConsultationPopup),
   * które mogą pojawić się po zalogowaniu lub między akcjami i przysłaniać interfejs.
   */
  async registerUnexpectedDialogHandler(): Promise<void> {
    if (this.unexpectedDialogHandlerRegistered) {
      return;
    }
    this.unexpectedDialogHandlerRegistered = true;

    const unexpectedDialog = this.page
      .locator('.MuiDialog-root [role="dialog"]')
      .filter({ hasNotText: /Anulowanie konsultacji/ })
      .first();

    await this.page.addLocatorHandler(unexpectedDialog, async () => {
      await this.closeDialog(unexpectedDialog);
    });
  }

  async dismissUnexpectedDialogsIfVisible(): Promise<void> {
    const unexpectedDialog = this.page
      .locator('.MuiDialog-root [role="dialog"]')
      .filter({ hasNotText: /Anulowanie konsultacji/ })
      .first();

    if (await unexpectedDialog.isVisible().catch(() => false)) {
      await this.closeDialog(unexpectedDialog);
    }
  }

  private async closeDialog(dialog: Locator): Promise<void> {
    const closeBtn = dialog
      .locator('button[title="Zamknij"], button[aria-label="close"], button[aria-label="Zamknij"]')
      .or(dialog.getByRole('button', { name: /Zamknij|Później|Rozumiem/i }))
      .first();

    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click();
    } else {
      await this.page.keyboard.press('Escape');
    }

    await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
  }
}
