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
    this.genericVoucherError = page.getByText(testData.remoteConsultation.genericVoucherErrorText, {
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
   * Rozwija sekcję "Dodaj kod rabatowy", wpisuje kod i wysyła POST /api/v2/assign-voucher.
   */
  async submitVoucherCode(code: string): Promise<number> {
    await this.addVoucherTrigger.click();
    await expect(this.voucherInput).toBeVisible({ timeout: 10_000 });
    await expect(this.voucherInput).toBeEnabled({ timeout: 10_000 });
    await this.voucherInput.fill(code);
    await expect(this.voucherInput).toHaveValue(code);
    await expect(this.applyVoucherButton).toBeEnabled({ timeout: 10_000 });

    const assignResponsePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()) === testData.api.assignVoucherPath &&
        res.request().method() === 'POST',
      { timeout: 20_000 }
    );

    await this.applyVoucherButton.click();
    const assignRes = await assignResponsePromise;
    return assignRes.status();
  }
}
