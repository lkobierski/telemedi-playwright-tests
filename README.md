# Telemedi E2E — Konsultacja z receptą (Playwright + TS)

Testy E2E w Playwright `1.66.1` + TypeScript (lekki wzorzec POM, Node `>=20`) dla umawiania konsultacji z receptą w `https://testyautomatyczne.telemedi.com/pl`.

## Zawartość projektu
- `src/config/` — `testData.ts` (dane i odczyt `.env`/CI), `globalSetup.ts` (blokada `--workers > 1`, `RUN_ID`), `loginCircuitBreaker.ts` (blokada kolejnych prób po 1. błędzie logowania).
- `src/pages/` — klasy POM (`BasePage`, `LoginPage`, `ConsultationsPage`, `PrescriptionPage`) obsługujące Shadow DOM, modale, synchronizację slotów/lekarza i cleanup przez `DELETE`.
- `tests/l_kobierski_test.spec.ts` — testy opcji: `Umów za 59.00 PLN` (stop na `tpay.com` `commit` + weryfikacja API i cleanup), `Umów za 0 PLN*` (status `>= 400`, komunikat błędu, brak wywołań rezerwacji) oraz `Anuluj`.
- `playwright.config.ts` — `workers: 1`, `retries: 0`, `timezoneId: 'Europe/Warsaw'`.

## Instalacja i uruchomienie
```bash
git clone <url-repozytorium> && cd telemedi-playwright-tests
cp .env.example .env    # Linux/macOS/PowerShell (cmd.exe: copy .env.example .env); w CI ustaw zmienne środowiskowe TELEMEDI_EMAIL i TELEMEDI_PASSWORD
npm ci                  # lub npm install (postinstall instaluje Chromium)
npm test                # uruchamia testy (npx playwright test)
```
- **Czysty Linux (bez Dockera):** jednorazowo zainstaluj zależności OS: `npm run deps:linux` (`npx playwright install-deps chromium`).
- **Docker Playwright:** użyj obrazu `mcr.microsoft.com/playwright` o tagu zgodnym z `package-lock.json` (`1.66.1` — `postinstall` wykryje gotowe Chromium) lub uruchom `npm ci --ignore-scripts`.

## Weryfikacja błędnymi wartościami
Sprawdzono celowo błędne oczekiwania we wszystkich 3 scenariuszach: inny host płatności w `59.00 PLN` (z poprawnym cleanupem w `afterEach`), oczekiwanie `200` zamiast `>= 400` w `0 PLN*` oraz brak powrotu do wyszukiwarki po `Anuluj` — wszystkie 3 testy poprawnie wykazały błąd.
