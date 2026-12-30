# Telemedi E2E — Konsultacja z receptą i regresja (Playwright + TS)

Testy E2E w Playwright `1.66.1` + TypeScript (lekki wzorzec POM, Node `>=20`) dla `https://testyautomatyczne.telemedi.com/pl`.

## Zawartość projektu
- `src/config/` — `testData.ts` (dane i `.env`/CI), `globalSetup.ts` (blokada `--workers > 1`), `loginCircuitBreaker.ts` (ochrona konta wspólnego).
- `src/pages/` — klasy POM (`BasePage`, `LoginPage`, `ConsultationsPage`, `PrescriptionPage`, `RemoteConsultationPage`).
- `tests/l_kobierski_test.spec.ts` — 3 testy ścieżki receptowej (`59.00 PLN`, `0 PLN*`, `Anuluj`) oraz 1 test regresyjny `@known-bug` dla `Wizyta zdalna`.
- `playwright.config.ts` — `workers: 1`, `retries: 0`, `timezoneId: 'Europe/Warsaw'`.

## Instalacja i uruchomienie
```bash
git clone <url-repozytorium> && cd telemedi-playwright-tests
cp .env.example .env    # Linux/macOS/PowerShell (cmd.exe: copy .env.example .env); w CI ustaw TELEMEDI_EMAIL i TELEMEDI_PASSWORD
npm ci                  # lub npm install (postinstall instaluje Chromium)
npm test                # uruchamia wszystkie testy (test @known-bug ma prawo failować!)
```
- **Czysty Linux / Docker:** na czystym Linuksie uruchom `npm run deps:linux`; w Dockerze użyj `mcr.microsoft.com/playwright` w wersji `1.66.1` (lub `npm ci --ignore-scripts`).

## Znany błąd (`@known-bug` — ma prawo failować)
Test `@known-bug nieistniejący kod rabatowy powinien pokazać walidację kodu zamiast ogólnego błędu` w `tests/l_kobierski_test.spec.ts` celowo **świeci na czerwono** do czasu naprawy obsługi HTTP `400` z `/api/v2/assign-voucher` (obecnie zamiast walidacji kodu pokazuje `"Coś poszło nie tak, spróbuj ponownie później."`). Po poprawce zaświeci na zielono. Aby uruchomić wyłącznie zieloną regresję: `npx playwright test --grep-invert @known-bug`.
