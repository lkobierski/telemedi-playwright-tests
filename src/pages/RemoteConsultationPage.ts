import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { testData } from '../config/testData';

export class RemoteConsultationPage extends BasePage {
  readonly specializationHeading: Locator;
  readonly tomorrowDateLabel: Locator;
  readonly slotBookButtons: Locator;
  readonly summaryHeading: Locator;
  readonly payButton: Locator;
  readonly addVoucherTrigger: Locator;
  readonly voucherInput: Locator;
  readonly applyVoucherButton: Locator;
  readonly voucherErrorMessage: Locator;
  readonly genericVoucherError: Locator;

  constructor(page: Page) {
    super(page);
    // Widget montuje się w Shadow DOM (#telemedico-widget) — lokatory Playwright automatycznie go przenikają
    this.specializationHeading = page.getByRole('heading', { name: /1\. Wybierz specjalizację/ });
    this.tomorrowDateLabel = page.locator('label', { hasText: /^Jutro$/ }).first();
    this.slotBookButtons = page.getByRole('button', { name: /Umów za/ });
    this.summaryHeading = page.getByRole('heading', { name: 'Twoje dane' });
    this.payButton = page.getByRole('button', { name: /Opłać za/ });
    this.addVoucherTrigger = page.getByText('Dodaj kod rabatowy', { exact: true });
    this.voucherInput = page.locator('input[name="voucher"]');
    this.applyVoucherButton = page.getByRole('button', { name: 'Zrealizuj' });
    this.voucherErrorMessage = page.locator('.fk-voucher-wrapper .fk-input__information-text--error');
    this.genericVoucherError = page
      .locator('#telemedico-widget')
      .getByText(testData.remoteConsultation.genericVoucherErrorText, {
        exact: true,
      });
  }

  async expectBookingWidgetVisible(): Promise<void> {
    await expect(this.page).toHaveURL(/\/pl\/make-consultation/);
    await expect(this.specializationHeading).toBeVisible({ timeout: 20_000 });
  }

  /**
   * Otwiera ekran podsumowania pierwszego dostępnego slotu w "Wizyta zdalna"
   * (domyślna specjalizacja i kanał Telefon; w razie braku slotów dzisiaj przełącza na Jutro)
   * i czeka na pełną hydrację podsumowania (doctor + check-price + aktywny przycisk Opłać).
   */
  async openFirstAvailableSlotSummary(): Promise<void> {
    await this.expectBookingWidgetVisible();

    const hasTodaySlot = await this.slotBookButtons
      .first()
      .waitFor({ state: 'visible', timeout: 8_000 })
      .then(() => true)
      .catch(() => false);

    if (!hasTodaySlot) {
      await expect(this.tomorrowDateLabel).toBeVisible({ timeout: 10_000 });
      await this.tomorrowDateLabel.click();
      await expect(this.slotBookButtons.first()).toBeVisible({ timeout: 15_000 });
    }

    const doctorResponsePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()).startsWith(testData.api.doctorsPathPrefix) &&
        res.request().method() === 'GET',
      { timeout: 20_000 }
    );

    const checkPricePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()) === testData.api.checkPricePath &&
        res.request().method() === 'POST' &&
        (res.request().postData()?.includes('doctorId') ?? false) &&
        res.status() === 200,
      { timeout: 20_000 }
    );

    const patientVouchersPromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()).startsWith('/api/v2/voucher/patient/') &&
        res.url().includes('isValid=true') &&
        res.request().method() === 'GET' &&
        res.status() === 200,
      { timeout: 20_000 }
    );

    await this.slotBookButtons.first().click();

    const [doctorRes, priceRes, vouchersRes] = await Promise.all([
      doctorResponsePromise,
      checkPricePromise,
      patientVouchersPromise,
    ]);
    expect(doctorRes.status()).toBe(200);
    expect(priceRes.status()).toBe(200);
    expect(vouchersRes.status()).toBe(200);

    await expect(this.summaryHeading).toBeVisible({ timeout: 15_000 });
    await expect(this.payButton).toBeVisible({ timeout: 15_000 });
    await expect(this.payButton).toBeEnabled({ timeout: 15_000 });
    await expect(this.addVoucherTrigger).toBeVisible({ timeout: 15_000 });
  }

  /**
   * Rozwija sekcję "Dodaj kod rabatowy" (jeśli zwinięta), wpisuje kod i klika "Zrealizuj".
   * Zwraca kod HTTP z POST /api/v2/assign-voucher lub null, jeśli walidacja po stronie klienta zablokowała wysyłkę.
   */
  async submitVoucherCode(code: string): Promise<number | null> {
    if (!(await this.voucherInput.isVisible())) {
      await this.addVoucherTrigger.click();
    }

    await expect(this.voucherInput).toBeVisible({ timeout: 10_000 });
    await expect(this.voucherInput).toBeEnabled({ timeout: 10_000 });
    // Wyczyszczenie pola resetuje ewentualny poprzedni komunikat błędu w react-hook-form przed kolejną próbą
    await this.voucherInput.fill('');
    await expect(this.voucherErrorMessage).toBeHidden({ timeout: 5_000 });

    await this.voucherInput.fill(code);
    await expect(this.voucherInput).toHaveValue(code);
    await expect(this.applyVoucherButton).toBeEnabled({ timeout: 10_000 });

    const assignRequestPromise = this.page
      .waitForRequest(
        (req) =>
          this.getPathname(req.url()) === testData.api.assignVoucherPath &&
          req.method() === 'POST',
        { timeout: 1_500 }
      )
      .catch(() => null);

    const assignResponsePromise = this.page
      .waitForResponse(
        (res) =>
          this.getPathname(res.url()) === testData.api.assignVoucherPath &&
          res.request().method() === 'POST',
        { timeout: 20_000 }
      )
      .catch(() => null);

    await this.applyVoucherButton.click();

    const sentRequest = await assignRequestPromise;
    if (!sentRequest) {
      return null;
    }

    const assignRes = await assignResponsePromise;
    expect(
      assignRes,
      'Wysłano POST /api/v2/assign-voucher, ale nie otrzymano odpowiedzi HTTP w oczekiwanym czasie'
    ).not.toBeNull();
    return assignRes!.status();
  }
}
