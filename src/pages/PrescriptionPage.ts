import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { testData } from '../config/testData';

export interface PaidBookingResult {
  consultationId: string;
  paymentRedirectUrl: string;
}

export class PrescriptionPage extends BasePage {
  readonly searchHeading: Locator;
  readonly drugSearchInput: Locator;
  readonly summaryHeading: Locator;
  readonly selectAllAgreementsLabel: Locator;
  readonly paidOptionButton: Locator;
  readonly freeOptionButton: Locator;
  readonly cancelOptionButton: Locator;
  readonly pozOnboardingHeading: Locator;
  readonly pozPersonalDataHeading: Locator;
  readonly firstOrSecondPozRadioLabel: Locator;
  readonly confirmPersonalDataButton: Locator;
  readonly genericErrorHeading: Locator;

  constructor(page: Page) {
    super(page);
    // Widget montuje się w Shadow DOM (#telemedico-widget) — lokatory Playwright automatycznie go przenikają
    this.searchHeading = page.getByRole('heading', { name: 'Wyszukaj lek' });
    this.drugSearchInput = page.locator('input[role="combobox"]');
    this.summaryHeading = page.getByRole('heading', { name: testData.prescription.summaryHeading });
    this.selectAllAgreementsLabel = page.getByText('Zaznacz wszystkie', { exact: true });
    this.paidOptionButton = page.getByRole('button', { name: testData.prescription.paidOptionLabel });
    this.freeOptionButton = page.getByRole('button', { name: testData.prescription.freeOptionLabel });
    this.cancelOptionButton = page.getByRole('button', { name: testData.prescription.cancelOptionLabel });
    this.pozOnboardingHeading = page.getByText(testData.prescription.pozOnboardingHeading);
    this.pozPersonalDataHeading = page.getByRole('heading', { name: testData.prescription.pozPersonalDataHeading });
    this.firstOrSecondPozRadioLabel = page.getByText('Po raz pierwszy lub drugi', { exact: true });
    this.confirmPersonalDataButton = page.getByRole('button', { name: 'Potwierdź poprawność danych' });
    this.genericErrorHeading = page.getByRole('heading', { name: testData.prescription.genericErrorText });
  }

  async expectSearchStepVisible(): Promise<void> {
    await expect(this.page).toHaveURL(/\/pl\/make-prescription-consultation/);
    await expect(this.searchHeading).toBeVisible({ timeout: 20_000 });
  }

  private async confirmDrugSelectionAndWaitForSummary(
    selectAction: () => Promise<void>,
    drugName: string
  ): Promise<void> {
    const checkPricePromise = this.page.waitForResponse(
      (res) => res.url().includes(testData.api.checkPricePath) && res.request().method() === 'POST',
      { timeout: 15_000 }
    );

    await selectAction();

    const checkPriceRes = await checkPricePromise;
    expect(checkPriceRes.status()).toBe(200);
    const pricePayload = (await checkPriceRes.json()) as { fullPrice?: string };
    expect(pricePayload.fullPrice).toBe('59.00');

    await this.expectSummaryOptionsVisible(drugName);
  }

  async selectDrugByCategory(category: string, drugName: string): Promise<void> {
    await this.expectSearchStepVisible();
    await this.page.getByText(category, { exact: true }).click();
    const drugCard = this.page.getByText(drugName, { exact: true });
    await expect(drugCard).toBeVisible({ timeout: 15_000 });

    await this.confirmDrugSelectionAndWaitForSummary(() => drugCard.click(), drugName);
  }

  async selectDrugViaSearch(query: string, optionPattern: RegExp, expectedDrugName: string): Promise<void> {
    await this.expectSearchStepVisible();
    await this.drugSearchInput.click();
    await this.drugSearchInput.fill(query);
    const option = this.page.getByRole('option', { name: optionPattern });
    await expect(option).toBeVisible({ timeout: 15_000 });

    await this.confirmDrugSelectionAndWaitForSummary(() => option.click(), expectedDrugName);
  }

  async expectSummaryOptionsVisible(drugName: string): Promise<void> {
    await expect(this.summaryHeading).toBeVisible({ timeout: 15_000 });
    await expect(this.page.getByText(drugName).first()).toBeVisible();
    // Czeka aż widget zakończy pobieranie terminów i przypisze lekarza (zapobiega wysłaniu date: "Invalid date")
    await expect(this.page.getByText(/Ten lekarz zostanie przypisany/).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(this.paidOptionButton).toBeVisible();
    await expect(this.freeOptionButton).toBeVisible();
    await expect(this.cancelOptionButton).toBeVisible();
  }

  async acceptAllAgreements(): Promise<void> {
    await expect(this.selectAllAgreementsLabel).toBeVisible();
    await this.selectAllAgreementsLabel.click();
  }

  async cancelSummary(): Promise<void> {
    await this.cancelOptionButton.click();
    await expect(this.searchHeading).toBeVisible({ timeout: 15_000 });
  }

  /**
   * Wybiera płatną opcję "Umów za 59.00 PLN", weryfikuje utworzenie konsultacji przez API
   * i zatrzymuje się dokładnie w momencie przekazania do zewnętrznego operatora płatności (Tpay).
   */
  async bookPaidAndWaitForPaymentHandoff(): Promise<PaidBookingResult> {
    const createConsultationPromise = this.page.waitForResponse(
      (res) =>
        res.url().endsWith(testData.api.consultationsPath) &&
        res.request().method() === 'POST',
      { timeout: 25_000 }
    );

    const navigationPromise = this.page.waitForURL(
      (url) => url.hostname.includes(testData.payment.externalHostFragment),
      { timeout: 30_000, waitUntil: 'domcontentloaded' }
    );

    await this.paidOptionButton.click();

    const createRes = await createConsultationPromise;
    expect(
      createRes.status(),
      `Tworzenie konsultacji powinno zwrócić 201, otrzymano ${createRes.status()}`
    ).toBe(201);
    const created = (await createRes.json()) as { id?: string; status?: string };
    expect(created.id).toBeTruthy();

    await navigationPromise;

    return {
      consultationId: created.id!,
      paymentRedirectUrl: this.page.url(),
    };
  }

  /**
   * Przechodzi ścieżkę "Umów za 0 PLN*" aż do potwierdzenia danych osobowych
   * i weryfikuje wystąpienie błędu oraz brak przekazania do operatora płatności.
   */
  async attemptFreePozBookingAndExpectError(): Promise<void> {
    let consultationCreateCalled = false;
    const onRequest = (req: { url: () => string; method: () => string }) => {
      if (req.url().endsWith(testData.api.consultationsPath) && req.method() === 'POST') {
        consultationCreateCalled = true;
      }
    };
    this.page.on('request', onRequest);

    try {
      await this.freeOptionButton.click();
      await expect(this.pozOnboardingHeading).toBeVisible({ timeout: 15_000 });

      const visibleDalejButton = this.page
        .getByRole('button', { name: 'Dalej' })
        .locator('visible=true');
      await expect(visibleDalejButton).toBeVisible();
      await visibleDalejButton.click();

      await expect(this.pozPersonalDataHeading).toBeVisible({ timeout: 15_000 });
      await this.firstOrSecondPozRadioLabel.click();
      await expect(this.confirmPersonalDataButton).toBeVisible();

      const declarationResponsePromise = this.page.waitForResponse(
        (res) =>
          res.url().includes(testData.api.vpozDeclarationsPath) &&
          res.request().method() === 'POST',
        { timeout: 25_000 }
      );

      await this.confirmPersonalDataButton.click();

      const declarationRes = await declarationResponsePromise;
      expect(declarationRes.status()).toBe(403);

      await expect(this.genericErrorHeading).toBeVisible({ timeout: 15_000 });
      expect(this.page.url()).toContain('/pl/make-prescription-consultation');
      expect(this.page.url()).not.toContain(testData.payment.externalHostFragment);
      expect(consultationCreateCalled).toBe(false);
    } finally {
      this.page.off('request', onRequest);
    }
  }
}
