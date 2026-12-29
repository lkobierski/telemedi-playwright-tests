import { expect, Locator, Page, Response } from '@playwright/test';
import { BasePage } from './BasePage';
import { testData } from '../config/testData';

export interface CreatedConsultationRef {
  id: string;
  apiOrigin: string;
  authHeader: string;
}

export interface PaidBookingResult extends CreatedConsultationRef {
  paymentRedirectUrl: string;
}

interface SlotHydrationTracker {
  paidTermsDone: Promise<number>;
  freeTermsDone: Promise<void>;
  doctorDone: Promise<void>;
  detach: () => void;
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

  private slotTracker: SlotHydrationTracker | null = null;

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

  /**
   * Podpina nasłuch na żądania terminów (/api/v2/terms/) i lekarza (/api/v2/doctors/)
   * PRZED wejściem na formularz recepty lub wyborem kategorii/wyszukiwarki.
   */
  startSlotHydrationTracking(): void {
    this.slotTracker?.detach();

    let resolvePaid!: (itemsCount: number) => void;
    let rejectPaid!: (err: Error) => void;
    const paidTermsDone = new Promise<number>((res, rej) => {
      resolvePaid = res;
      rejectPaid = rej;
    });

    let resolveFree!: () => void;
    let rejectFree!: (err: Error) => void;
    const freeTermsDone = new Promise<void>((res, rej) => {
      resolveFree = res;
      rejectFree = rej;
    });

    let resolveDoctor!: () => void;
    let rejectDoctor!: (err: Error) => void;
    const doctorDone = new Promise<void>((res, rej) => {
      resolveDoctor = res;
      rejectDoctor = rej;
    });

    let paidSettled = false;
    let freeSettled = false;
    let doctorSettled = false;

    const onResponse = async (res: Response) => {
      if (res.request().method() !== 'GET') {
        return;
      }
      const pathname = this.getPathname(res.url());

      if (pathname.startsWith(testData.api.termsPathPrefix)) {
        const urlObj = new URL(res.url());
        const freeParam = urlObj.searchParams.get('showFreePozTerms');

        if (freeParam === '0' && !paidSettled) {
          paidSettled = true;
          if (res.status() !== 200) {
            rejectPaid(new Error(`Błąd pobierania płatnych terminów: HTTP ${res.status()}`));
            return;
          }
          try {
            const payload = (await res.json()) as { items?: unknown[] };
            const count = payload.items?.length ?? 0;
            if (count === 0) {
              rejectDoctor(new Error('Brak dostępnych terminów w /api/v2/terms (showFreePozTerms=0)'));
            }
            resolvePaid(count);
          } catch {
            rejectPaid(new Error('Nieprawidłowy JSON z /api/v2/terms (showFreePozTerms=0)'));
          }
        } else if (freeParam === '1' && !freeSettled) {
          freeSettled = true;
          if (res.status() !== 200) {
            rejectFree(new Error(`Błąd pobierania terminów POZ: HTTP ${res.status()}`));
            return;
          }
          resolveFree();
        }
      } else if (pathname.startsWith(testData.api.doctorsPathPrefix) && !doctorSettled) {
        doctorSettled = true;
        if (res.status() !== 200) {
          rejectDoctor(new Error(`Błąd pobierania lekarza: HTTP ${res.status()}`));
          return;
        }
        resolveDoctor();
      }
    };

    this.page.on('response', onResponse);

    const detach = () => {
      this.page.off('response', onResponse);
    };

    this.slotTracker = { paidTermsDone, freeTermsDone, doctorDone, detach };
  }

  private async waitForSlotAndDoctorHydrated(): Promise<void> {
    if (!this.slotTracker) {
      return;
    }

    const timeoutError = (label: string) =>
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout oczekiwania na ${label}`)), 15_000)
      );

    try {
      const [paidSlotsCount] = await Promise.all([
        Promise.race([this.slotTracker.paidTermsDone, timeoutError('płatne terminy (/api/v2/terms)')]),
        Promise.race([this.slotTracker.freeTermsDone, timeoutError('terminy POZ (/api/v2/terms)')]),
        Promise.race([this.slotTracker.doctorDone, timeoutError('dane lekarza (/api/v2/doctors)')]),
      ]);

      expect(
        paidSlotsCount,
        'API /api/v2/terms nie zwróciło żadnego wolnego terminu (grozi wysłaniem date: "Invalid date")'
      ).toBeGreaterThan(0);
    } finally {
      this.slotTracker.detach();
      this.slotTracker = null;
    }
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
      (res) =>
        this.getPathname(res.url()) === testData.api.checkPricePath &&
        res.request().method() === 'POST',
      { timeout: 15_000 }
    );

    await selectAction();

    const checkPriceRes = await checkPricePromise;
    expect(checkPriceRes.status()).toBe(200);
    const pricePayload = (await checkPriceRes.json()) as { fullPrice?: string };
    expect(pricePayload.fullPrice).toBe(testData.prescription.expectedPrice);

    await this.waitForSlotAndDoctorHydrated();
    await this.expectSummaryOptionsVisible(drugName);
  }

  async selectDrugByCategory(category: string, drugName: string): Promise<void> {
    if (!this.slotTracker) {
      this.startSlotHydrationTracking();
    }
    await this.expectSearchStepVisible();
    await this.page.getByText(category, { exact: true }).click();

    const drugCard = this.page
      .locator('.category-item-medicine')
      .filter({
        has: this.page.locator('.item-name', { hasText: new RegExp(`^${drugName}$`) }),
      })
      .first();
    await expect(drugCard).toBeVisible({ timeout: 15_000 });

    await this.confirmDrugSelectionAndWaitForSummary(() => drugCard.click(), drugName);
  }

  async selectDrugViaSearch(
    query: string,
    optionPattern: RegExp,
    expectedDrugName: string
  ): Promise<void> {
    if (!this.slotTracker) {
      this.startSlotHydrationTracking();
    }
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
    // Czeka aż widget zakończy przypisanie lekarza w UI (dodatkowa weryfikacja obok odpowiedzi /terms i /doctors)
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

    await expect(this.page.locator('#checkAll')).toBeChecked();
    await expect(this.page.locator('#additionalAgreement1')).toBeChecked();
    await expect(this.page.locator('#additionalAgreement2')).toBeChecked();
    await expect(this.page.locator('#additionalAgreement3')).toBeChecked();
  }

  async cancelSummary(): Promise<void> {
    await this.cancelOptionButton.click();
    await expect(this.searchHeading).toBeVisible({ timeout: 15_000 });
  }

  /**
   * Wybiera płatną opcję "Umów za 59.00 PLN", zapisuje ID konsultacji natychmiast po odpowiedzi 201,
   * weryfikuje POST /api/v2/eprescription/add (200) oraz redirect 302 do tpay.com i zatrzymuje się na commit.
   */
  async bookPaidAndWaitForPaymentHandoff(
    onConsultationCreated?: (ref: CreatedConsultationRef) => void
  ): Promise<PaidBookingResult> {
    const tpayUrlMatcher = (url: URL) => url.hostname.includes(testData.payment.externalHostFragment);
    const blockExternalTpaySubresources = async (route: {
      request: () => { resourceType: () => string };
      abort: () => Promise<void>;
      continue: () => Promise<void>;
    }) => {
      if (route.request().resourceType() !== 'document') {
        await route.abort();
        return;
      }
      await route.continue();
    };

    await this.page.route(tpayUrlMatcher, blockExternalTpaySubresources);

    try {
      const createConsultationPromise = this.page.waitForResponse(
        (res) =>
          this.getPathname(res.url()) === testData.api.consultationsPath &&
          res.request().method() === 'POST',
        { timeout: 25_000 }
      );

      const eprescriptionPromise = this.page.waitForResponse(
        (res) =>
          this.getPathname(res.url()) === testData.api.eprescriptionAddPath &&
          res.request().method() === 'POST',
        { timeout: 25_000 }
      );

      const paymentRedirectPromise = this.page.waitForResponse(
        (res) =>
          res.url().includes(testData.api.paymentPathFragment) &&
          res.status() >= 300 &&
          res.status() < 400,
        { timeout: 25_000 }
      );

      const navigationPromise = this.page.waitForURL(
        (url) => url.hostname.includes(testData.payment.externalHostFragment),
        { timeout: 30_000, waitUntil: 'commit' }
      );

      await this.paidOptionButton.click();

      const createRes = await createConsultationPromise;
      expect(
        createRes.status(),
        `Tworzenie konsultacji powinno zwrócić 201, otrzymano ${createRes.status()}`
      ).toBe(201);

      const created = (await createRes.json()) as { id?: string };
      expect(created.id).toBeTruthy();

      const apiOrigin = new URL(createRes.url()).origin;
      const authHeader =
        (await createRes.request().headerValue('x-authorization')) ??
        (await createRes.request().headerValue('authorization')) ??
        '';
      expect(authHeader, 'Brak nagłówka autoryzacji na żądaniu POST /consultations').toBeTruthy();

      // Rejestrujemy ID zanim zaczniemy czekać na kolejne kroki / Tpay, aby afterEach zawsze posprzątał
      const ref: CreatedConsultationRef = {
        id: created.id!,
        apiOrigin,
        authHeader,
      };
      onConsultationCreated?.(ref);

      const eprescriptionRes = await eprescriptionPromise;
      expect(
        eprescriptionRes.status(),
        `Dodanie e-recepty powinno zwrócić 200, otrzymano ${eprescriptionRes.status()}`
      ).toBe(200);

      const redirectRes = await paymentRedirectPromise;
      const redirectLocation = await redirectRes.headerValue('location');
      expect(redirectLocation).toContain(testData.payment.externalHostFragment);

      await navigationPromise;

      return {
        ...ref,
        paymentRedirectUrl: this.page.url(),
      };
    } finally {
      await this.page.unroute(tpayUrlMatcher, blockExternalTpaySubresources);
    }
  }

  private async ensureRequiredEditableProfileFieldsFilled(): Promise<void> {
    for (const field of testData.patientProfileFallback) {
      const input = this.page.locator(field.selector);
      await expect(input).toBeVisible();
      if (await input.isEnabled()) {
        const currentValue = (await input.inputValue()).trim();
        if (!currentValue) {
          await input.fill(field.value);
        }
      }
    }
  }

  /**
   * Przechodzi ścieżkę "Umów za 0 PLN*" aż do potwierdzenia danych osobowych
   * i weryfikuje PATCH /patients/{id}, błąd (>= 400) na /vpoz/declarations oraz brak przekierowania do płatności.
   */
  async attemptFreePozBookingAndExpectError(): Promise<void> {
    await this.freeOptionButton.click();
    await expect(this.pozOnboardingHeading).toBeVisible({ timeout: 15_000 });

    const visibleDalejButton = this.page
      .getByRole('button', { name: 'Dalej' })
      .locator('visible=true')
      .first();
    await expect(visibleDalejButton).toBeVisible();
    await visibleDalejButton.click();

    await expect(this.pozPersonalDataHeading).toBeVisible({ timeout: 15_000 });
    await this.ensureRequiredEditableProfileFieldsFilled();

    await this.firstOrSecondPozRadioLabel.click();
    await expect(this.page.locator('#firstOption')).toBeChecked();
    await expect(this.confirmPersonalDataButton).toBeVisible();

    const patchPatientPromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()).startsWith(testData.api.patientsPathPrefix) &&
        res.request().method() === 'PATCH',
      { timeout: 25_000 }
    );

    const declarationResponsePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()) === testData.api.vpozDeclarationsPath &&
        res.request().method() === 'POST',
      { timeout: 25_000 }
    );

    await this.confirmPersonalDataButton.click();

    const patchRes = await patchPatientPromise;
    expect(patchRes.status()).toBe(200);

    const declarationRes = await declarationResponsePromise;
    expect(declarationRes.status()).toBeGreaterThanOrEqual(400);

    await expect(this.genericErrorHeading).toBeVisible({ timeout: 15_000 });
    expect(this.getPathname(this.page.url())).toBe('/pl/make-prescription-consultation');
    expect(this.page.url()).not.toContain(testData.payment.externalHostFragment);
  }
}
