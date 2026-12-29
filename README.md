# Telemedi E2E — Konsultacja z receptą (Playwright + TS)

Testy E2E w Playwright + TypeScript w lekkim wzorcu POM dla przepływu umawiania konsultacji z receptą w aplikacji `https://testyautomatyczne.telemedi.com/pl`.

## Zawartość projektu
- `src/config/testData.ts` — centralne dane testowe oraz odczyt poświadczeń z `.env` (walidacja przed logowaniem).
- `src/pages/` — klasy POM (`BasePage`, `LoginPage`, `ConsultationsPage`, `PrescriptionPage`) obsługujące Shadow DOM (`#telemedico-widget`) i synchronizację po API.
- `tests/l_kobierski_test.spec.ts` — testy wszystkich 3 opcji po wyborze leku: `Umów za 59.00 PLN` (stop na przekazaniu do Tpay + automatyczne anulowanie), `Umów za 0 PLN*` (weryfikacja `403` na `/api/v2/vpoz/declarations`, strony błędu i braku nowej konsultacji) oraz `Anuluj`.
- `playwright.config.ts` — `workers: 1`, `retries: 0` (ochrona wspólnego konta przed blokadą po 5 błędnych logowaniach).

## Instalacja i uruchomienie
```bash
git clone <url-repozytorium> && cd telemedi-playwright-tests
cp .env.example .env   # uzupełnij TELEMEDI_EMAIL i TELEMEDI_PASSWORD
npm install            # instaluje zależności oraz przeglądarkę Chromium (postinstall)
npm test               # uruchamia testy (npx playwright test)
```

## Weryfikacja i stabilność CI
- Sprzątanie i odporność: konsultacje tworzone w teście `59.00 PLN` są identyfikowane po `id` z `POST /api/v2/consultations` i automatycznie anulowane także w `afterEach`; ścieżka `0 PLN*` porównuje listę zaplanowanych ID sprzed i po teście.
- Weryfikacja błędnymi wartościami: sprawdzono celowo niepoprawne oczekiwania (host płatności `invalid-payment-gateway.test`, status POZ `200` zamiast `403`, nazwa leku `NieistniejącyLek123`) — wszystkie 3 testy poprawnie zgłosiły błąd, a `afterEach` posprzątał rezerwację.
