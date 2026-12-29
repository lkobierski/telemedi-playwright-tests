import { expect, test } from '@playwright/test';
import { testData } from '../src/config/testData';
import { ConsultationsPage, LoginPage, PrescriptionPage } from '../src/pages';

test.describe('Telemedi - umawianie konsultacji z receptą', () => {
  let createdConsultationId: string | null = null;

  test.beforeEach(() => {
    createdConsultationId = null;
  });

  test.afterEach(async ({ page }) => {
    if (!createdConsultationId) {
      return;
    }
    const consultationsPage = new ConsultationsPage(page);
    await consultationsPage.cancelConsultationById(createdConsultationId);
    createdConsultationId = null;
  });

  test('opcja "Umów za 59.00 PLN" przekazuje płatność do operatora i tworzy aktywną konsultację (z anulowaniem po teście)', async ({
    page,
  }) => {
    const credentials = testData.getCredentials();
    const loginPage = new LoginPage(page);
    const consultationsPage = new ConsultationsPage(page);
    const prescriptionPage = new PrescriptionPage(page);

    await test.step('Logowanie na wspólne konto testowe', async () => {
      await loginPage.open();
      await loginPage.login(credentials);
      await expect(consultationsPage.bookButton).toBeVisible({ timeout: 20_000 });
    });

    await test.step('Przejście do formularza recepty i wybór leku', async () => {
      await consultationsPage.startPrescriptionConsultation();
      await prescriptionPage.selectDrugByCategory(
        testData.prescription.category,
        testData.prescription.drugName
      );
      await prescriptionPage.acceptAllAgreements();
    });

    await test.step('Wybór opcji "Umów za 59.00 PLN" i zatrzymanie na przekazaniu do Tpay', async () => {
      const booking = await prescriptionPage.bookPaidAndWaitForPaymentHandoff();
      createdConsultationId = booking.consultationId;
      expect(booking.paymentRedirectUrl).toContain(testData.payment.externalHostFragment);
    });

    await test.step('Weryfikacja aktywnej konsultacji na stronie "Konsultacje" i sprzątanie', async () => {
      await consultationsPage.expectConsultationActive(
        createdConsultationId!,
        testData.prescription.drugName
      );
      await consultationsPage.cancelConsultationById(createdConsultationId!);
      createdConsultationId = null;
    });
  });

  test('opcja "Umów za 0 PLN*" po potwierdzeniu danych wyświetla stronę błędu i nie tworzy konsultacji ani przekierowania do płatności', async ({
    page,
  }) => {
    const credentials = testData.getCredentials();
    const loginPage = new LoginPage(page);
    const consultationsPage = new ConsultationsPage(page);
    const prescriptionPage = new PrescriptionPage(page);

    let plannedIdsBefore: Set<string>;

    await test.step('Logowanie i zapisanie stanu aktywnych konsultacji przed testem', async () => {
      await loginPage.open();
      await loginPage.login(credentials);
      const plannedBefore = await consultationsPage.fetchPlannedConsultations();
      plannedIdsBefore = new Set(plannedBefore.map((item) => item.id));
    });

    await test.step('Wybór leku i uruchomienie opcji "Umów za 0 PLN*"', async () => {
      await consultationsPage.startPrescriptionConsultation();
      await prescriptionPage.selectDrugByCategory(
        testData.prescription.category,
        testData.prescription.drugName
      );
      await prescriptionPage.acceptAllAgreements();
    });

    await test.step('Potwierdzenie danych osobowych i weryfikacja strony błędu', async () => {
      await prescriptionPage.attemptFreePozBookingAndExpectError();
    });

    await test.step('Weryfikacja braku nowej aktywnej konsultacji na stronie "Konsultacje"', async () => {
      const plannedAfter = await consultationsPage.fetchPlannedConsultations();
      const newlyCreatedIds = plannedAfter
        .map((item) => item.id)
        .filter((id) => !plannedIdsBefore.has(id));

      expect(
        newlyCreatedIds,
        'Ścieżka "Umów za 0 PLN*" zakończona błędem nie może utworzyć nowej aktywnej konsultacji'
      ).toEqual([]);
    });
  });

  test('opcja "Anuluj" na podsumowaniu leku cofa do wyszukiwarki bez rezerwacji i płatności', async ({
    page,
  }) => {
    const credentials = testData.getCredentials();
    const loginPage = new LoginPage(page);
    const consultationsPage = new ConsultationsPage(page);
    const prescriptionPage = new PrescriptionPage(page);

    let plannedIdsBefore: Set<string>;

    await test.step('Logowanie i odczyt stanu konsultacji', async () => {
      await loginPage.open();
      await loginPage.login(credentials);
      const plannedBefore = await consultationsPage.fetchPlannedConsultations();
      plannedIdsBefore = new Set(plannedBefore.map((item) => item.id));
    });

    await test.step('Wybór leku przez wyszukiwarkę i anulowanie w podsumowaniu', async () => {
      await consultationsPage.startPrescriptionConsultation();
      await prescriptionPage.selectDrugViaSearch(
        testData.prescription.drugName,
        testData.prescription.drugSearchOptionPattern,
        testData.prescription.drugName
      );
      await prescriptionPage.cancelSummary();
      expect(page.url()).toContain('/pl/make-prescription-consultation');
      expect(page.url()).not.toContain(testData.payment.externalHostFragment);
    });

    await test.step('Weryfikacja braku nowej konsultacji na stronie "Konsultacje"', async () => {
      const plannedAfter = await consultationsPage.fetchPlannedConsultations();
      const newlyCreatedIds = plannedAfter
        .map((item) => item.id)
        .filter((id) => !plannedIdsBefore.has(id));
      expect(newlyCreatedIds).toEqual([]);
    });
  });
});
