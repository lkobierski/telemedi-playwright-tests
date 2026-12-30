import { expect, Page, Request, Response, test } from '@playwright/test';
import { testData } from '../src/config/testData';
import {
  ConsultationsPage,
  CreatedConsultationRef,
  LoginPage,
  PrescriptionPage,
  RemoteConsultationPage,
} from '../src/pages';

interface UnexpectedBookingGuard {
  assertNoBookingCalls: () => void;
  detach: () => void;
}

function getSafePathname(rawUrl: string): string {
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl;
  }
}

function attachUnexpectedBookingGuard(
  page: Page,
  onUnexpectedConsultationCreated: (ref: CreatedConsultationRef) => void
): UnexpectedBookingGuard {
  const unexpectedCalls: string[] = [];

  const onRequest = (req: Request) => {
    const rawUrl = req.url();
    const pathname = getSafePathname(rawUrl);
    const method = req.method();

    if (method === 'POST' && pathname === testData.api.consultationsPath) {
      unexpectedCalls.push(`POST ${pathname}`);
    } else if (method === 'POST' && pathname === testData.api.eprescriptionAddPath) {
      unexpectedCalls.push(`POST ${pathname}`);
    } else if (
      rawUrl.includes(testData.api.paymentPathFragment) ||
      rawUrl.includes(testData.payment.externalHostFragment)
    ) {
      unexpectedCalls.push(`${method} ${rawUrl}`);
    }
  };

  const onResponse = async (res: Response) => {
    const req = res.request();
    if (
      req.method() === 'POST' &&
      getSafePathname(res.url()) === testData.api.consultationsPath &&
      res.status() === 201
    ) {
      try {
        const body = (await res.json()) as { id?: string };
        const authHeader =
          (await req.headerValue('x-authorization')) ??
          (await req.headerValue('authorization')) ??
          '';
        if (body.id && authHeader) {
          onUnexpectedConsultationCreated({
            id: body.id,
            apiOrigin: new URL(res.url()).origin,
            authHeader,
          });
        }
      } catch {
        // ignore parse errors in fallback cleanup guard
      }
    }
  };

  page.on('request', onRequest);
  page.on('response', onResponse);

  return {
    assertNoBookingCalls: () => {
      expect(
        unexpectedCalls,
        'Nie oczekiwano żadnych wywołań tworzenia konsultacji, e-recepty ani płatności w tej ścieżce'
      ).toEqual([]);
    },
    detach: () => {
      page.off('request', onRequest);
      page.off('response', onResponse);
    },
  };
}

test.describe('Telemedi - E2E i regresja', () => {
  let createdConsultation: CreatedConsultationRef | null = null;

  test.beforeEach(() => {
    createdConsultation = null;
  });

  test.afterEach(async ({ page }) => {
    if (!createdConsultation) {
      return;
    }
    const { id, apiOrigin, authHeader } = createdConsultation;
    createdConsultation = null;
    const consultationsPage = new ConsultationsPage(page);
    await consultationsPage.cancelConsultationByApi(id, apiOrigin, authHeader);
  });

  test.describe('Konsultacja z receptą', () => {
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
        prescriptionPage.startSlotHydrationTracking();
        await consultationsPage.startPrescriptionConsultation();
        await prescriptionPage.selectDrugByCategory(
          testData.prescription.category,
          testData.prescription.drugName
        );
        await prescriptionPage.acceptAllAgreements();
      });

      await test.step('Wybór opcji "Umów za 59.00 PLN" i zatrzymanie na przekazaniu do Tpay', async () => {
        const booking = await prescriptionPage.bookPaidAndWaitForPaymentHandoff((ref) => {
          createdConsultation = ref;
        });
        expect(booking.paymentRedirectUrl).toContain(testData.payment.externalHostFragment);
      });

      await test.step('Weryfikacja aktywnej konsultacji na "Konsultacje" i bezpieczne anulowanie po ID', async () => {
        await consultationsPage.verifyConsultationInPlannedList(
          createdConsultation!.id,
          testData.prescription.drugName
        );
        await consultationsPage.cancelConsultationByApi(
          createdConsultation!.id,
          createdConsultation!.apiOrigin,
          createdConsultation!.authHeader
        );
        createdConsultation = null;
      });
    });

    test('opcja "Umów za 0 PLN*" po potwierdzeniu danych wyświetla stronę błędu i nie tworzy konsultacji ani przekierowania do płatności', async ({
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

      const guard = attachUnexpectedBookingGuard(page, (ref) => {
        createdConsultation = ref;
      });

      try {
        await test.step('Wybór leku i uruchomienie opcji "Umów za 0 PLN*"', async () => {
          prescriptionPage.startSlotHydrationTracking();
          await consultationsPage.startPrescriptionConsultation();
          await prescriptionPage.selectDrugByCategory(
            testData.prescription.category,
            testData.prescription.drugName
          );
          await prescriptionPage.acceptAllAgreements();
        });

        await test.step('Potwierdzenie danych osobowych i weryfikacja strony błędu', async () => {
          await prescriptionPage.attemptFreePozBookingAndExpectError();
          guard.assertNoBookingCalls();
        });

        await test.step('Weryfikacja poprawnego działania strony "Konsultacje"', async () => {
          await consultationsPage.openAndFetchPlannedConsultations();
        });
      } finally {
        guard.detach();
      }
    });

    test('opcja "Anuluj" na podsumowaniu leku cofa do wyszukiwarki bez rezerwacji i płatności', async ({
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

      const guard = attachUnexpectedBookingGuard(page, (ref) => {
        createdConsultation = ref;
      });

      try {
        await test.step('Wybór leku przez wyszukiwarkę i anulowanie w podsumowaniu', async () => {
          prescriptionPage.startSlotHydrationTracking();
          await consultationsPage.startPrescriptionConsultation();
          await prescriptionPage.selectDrugViaSearch(
            testData.prescription.drugName,
            testData.prescription.drugSearchOptionPattern,
            testData.prescription.drugName
          );
          await prescriptionPage.cancelSummary();
          expect(getSafePathname(page.url())).toBe('/pl/make-prescription-consultation');
          expect(page.url()).not.toContain(testData.payment.externalHostFragment);
          guard.assertNoBookingCalls();
        });

        await test.step('Weryfikacja poprawnego działania strony "Konsultacje"', async () => {
          await consultationsPage.openAndFetchPlannedConsultations();
        });
      } finally {
        guard.detach();
      }
    });
  });

  test.describe('Wizyta zdalna', () => {
    test('@known-bug błędny lub nieistniejący kod rabatowy powinien pokazać walidację kodu zamiast 500 i błędu ogólnego', async ({
      page,
    }) => {
      const credentials = testData.getCredentials();
      const loginPage = new LoginPage(page);
      const consultationsPage = new ConsultationsPage(page);
      const remoteConsultationPage = new RemoteConsultationPage(page);

      const unhandledVoucherErrors: string[] = [];
      const onConsole = (msg: { type: () => string; text: () => string }) => {
        if (msg.type() !== 'error') {
          return;
        }
        const text = msg.text();
        // Ignorujemy "Assign voucher failure - invalid code:", ponieważ widget.js loguje ten wariant
        // również przy obsłużonym błędzie walidacji ("Niepoprawny kod vouchera" -> wq).
        if (text.includes('Assign voucher failure:') || text.includes('AssignVoucherFailureError')) {
          unhandledVoucherErrors.push(text);
        }
      };
      page.on('console', onConsole);

      const guard = attachUnexpectedBookingGuard(page, (ref) => {
        createdConsultation = ref;
      });

      try {
        await test.step('Logowanie na konto testowe', async () => {
          await loginPage.open();
          await loginPage.login(credentials);
          await expect(consultationsPage.bookButton).toBeVisible({ timeout: 20_000 });
        });

        await test.step('Przejście do podsumowania usługi w "Wizyta zdalna"', async () => {
          await consultationsPage.startRemoteConsultation();
          await remoteConsultationPage.openFirstAvailableSlotSummary();
        });

        await test.step('Wysłanie kodu z samych spacji i weryfikacja braku HTTP 500 oraz błędu ogólnego', async () => {
          const status = await remoteConsultationPage.submitVoucherCode(
            testData.remoteConsultation.whitespaceVoucherCode
          );
          // Dziś POST /api/v2/assign-voucher zwraca HTTP 500; po poprawce dopuszczalna jest walidacja klienta (null) lub status 4xx (400/404/422)
          if (status !== null) {
            expect(status, 'Kod rabatowy złożony ze spacji nie powinien powodować błędu 5xx ani 2xx').toBeGreaterThanOrEqual(400);
            expect(status, 'Kod rabatowy złożony ze spacji nie powinien zwracać HTTP 500').toBeLessThan(500);
          }

          await expect(
            remoteConsultationPage.genericVoucherError,
            'Zamiast komunikatu walidacji kodu wyświetlono ogólny błąd systemowy'
          ).toBeHidden({ timeout: 5_000 });
          await expect(remoteConsultationPage.voucherErrorMessage).toBeVisible({ timeout: 5_000 });
          await expect(remoteConsultationPage.voucherErrorMessage).toHaveText(
            testData.remoteConsultation.expectedVoucherValidationPattern
          );
        });

        await test.step('Wysłanie nieistniejącego kodu rabatowego i weryfikacja komunikatu walidacji', async () => {
          const status = await remoteConsultationPage.submitVoucherCode(
            testData.remoteConsultation.invalidVoucherCode
          );
          expect(status, 'Nieistniejący kod powinien zostać zweryfikowany przez API').not.toBeNull();
          expect(status!, 'Nieistniejący kod powinien zwrócić błąd klienta 4xx').toBeGreaterThanOrEqual(400);
          expect(status!, 'Nieistniejący kod nie powinien zwracać błędu serwera 5xx').toBeLessThan(500);

          await expect(
            remoteConsultationPage.genericVoucherError,
            'Zamiast komunikatu walidacji kodu wyświetlono ogólny błąd systemowy'
          ).toBeHidden({ timeout: 5_000 });
          await expect(remoteConsultationPage.voucherErrorMessage).toBeVisible({ timeout: 5_000 });
          await expect(remoteConsultationPage.voucherErrorMessage).toHaveText(
            testData.remoteConsultation.expectedVoucherValidationPattern
          );
          expect(unhandledVoucherErrors).toEqual([]);
          guard.assertNoBookingCalls();
        });
      } finally {
        page.off('console', onConsole);
        guard.detach();
      }
    });
  });
});
