# Testy E2E dla Telemedi — Automatyzacja umówienia konsultacji z receptą i regresja

Testy E2E w Playwright 1.66.1 + TypeScript (Node version >=20) z użyciem POM.  
Testowany portal: https://testyautomatyczne.telemedi.com/pl.

## Zawartość projektu
- `src/config/` — `testData.ts` (dane i `.env`/CI), `globalSetup.ts` (blokada `--workers > 1`), `loginCircuitBreaker.ts` (ochrona konta wspólnego).
- `src/pages/` — klasy POM (`BasePage`, `LoginPage`, `ConsultationsPage`, `PrescriptionPage`, `RemoteConsultationPage`).
- `tests/l_kobierski_test.spec.ts` — 3 testy ścieżki receptowej (`59.00 PLN`, `0 PLN*`, `Anuluj`) oraz 1 test regresyjny `@known-bug` dla `Wizyta zdalna`.
- `playwright.config.ts` — `workers: 1`, `retries: 0`, `forbidOnly: !!process.env.CI`, `timezoneId: 'Europe/Warsaw'`.

## Testy z Zadania 1 (`tests/l_kobierski_test.spec.ts`)
- **Test 1 (`Umów za 59.00 PLN` — happy path):** przejście ścieżki receptowej (`Alergia` -> `Allertec`), potwierdzenie przekazania płatności do `tpay.com` (bez opłacania), weryfikacja wizyty na `Konsultacje` i anulowanie przez API.
- **Test 2 (`Umów za 0 PLN*`):** sprawdzenie, czy niedziałająca/wyłączona opcja bezpłatnej wizyty po potwierdzeniu danych jest poprawnie obsługiwana (ekran błędu) i nie tworzy nowej konsultacji ani płatności.
- **Test 3 (`Anuluj`):** sprawdzenie wyszukania i wyboru leku przez wyszukiwarkę oraz czy anulowanie w podsumowaniu cofa do formularza bez utworzenia wizyty i przekierowania do płatności.

## Instalacja i uruchomienie
```bash
git clone https://github.com/lkobierski/telemedi-playwright-tests.git && cd telemedi-playwright-tests
cp .env.example .env    # (cmd.exe: copy) w CI ustaw sekrety TELEMEDI_EMAIL i TELEMEDI_PASSWORD
npm ci                  # lub npm install (postinstall instaluje Chromium)
npm test                # pełny zestaw: dziś 3 passed, 1 failed (test @known-bug ma prawo failować)
npm run test:ci         # bramka CI pomijająca @known-bug (--grep-invert @known-bug -> zielone 3/3)
```
- **Dodatkowo:** `npm run test:known-bug` (tylko test `@known-bug`), `npm run deps:linux` (zależności na czystym Linuksie) lub obraz Docker `mcr.microsoft.com/playwright` w wersji `1.66.1`.

## Znany błąd (`@known-bug` — ma prawo failować) i spójność z CI
- Test `@known-bug błędny lub nieistniejący kod rabatowy powinien pokazać walidację kodu zamiast 500 i błędu ogólnego` w `tests/l_kobierski_test.spec.ts` celowo **świeci na czerwono** w `npm test` i ma prawo failować do czasu naprawy `POST /api/v2/assign-voucher` / widżetu (obecnie spacje `"   "` i `<script>` zwracają **HTTP `500`**, nieistniejący kod zwraca nieobsłużone `HTTP 400`, a UI pokazuje `"Coś poszło nie tak, spróbuj ponownie później."`).
- Po poprawce błędu test ten samoczynnie **zaświeci na zielono (`4 passed`)** bez zmian w kodzie. Do czasu wdrożenia poprawki codzienne pipeline'y CI wymagające statusu `0` powinny uruchamiać `npm run test:ci`.
