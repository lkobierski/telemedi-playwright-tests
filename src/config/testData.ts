import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface AccountCredentials {
  email: string;
  password: string;
}

export const testData = {
  /**
   * Pobiera dane logowania do wspólnego konta testowego z pliku .env lub zmiennych środowiskowych CI.
   * Rzuca jawny błąd przed próbą logowania, aby uniknąć nieudanych prób (limit 5 prób blokuje konto).
   */
  getCredentials(): AccountCredentials {
    const email = process.env.TELEMEDI_EMAIL?.trim() ?? '';
    const password = process.env.TELEMEDI_PASSWORD?.trim() ?? '';

    if (!email || !password) {
      throw new Error(
        'Brak TELEMEDI_EMAIL lub TELEMEDI_PASSWORD w pliku .env / zmiennych środowiskowych. ' +
          'Uzupełnij dane wspólnego konta przed uruchomieniem testów.'
      );
    }

    return { email, password };
  },

  prescription: {
    category: 'Alergia',
    drugName: 'Allertec',
    drugSearchOptionPattern: /Allertec, Cetirizini dihydrochloridum, 10 mg, 30 tabl\./,
    expectedPrice: '59.00',
    paidOptionLabel: 'Umów za 59.00 PLN',
    freeOptionLabel: 'Umów za 0 PLN*',
    cancelOptionLabel: 'Anuluj',
    summaryHeading: 'Twoja konsultacja z e-receptą',
    pozOnboardingHeading: 'Zapisz się do naszej przychodni',
    pozPersonalDataHeading: 'Uzupełnij dane',
    genericErrorText: 'Przepraszamy, coś poszło nie tak.',
  },

  patientProfileFallback: [
    { selector: 'input[name="firstName"]', value: 'Test' },
    { selector: 'input[name="lastName"]', value: 'Tester' },
    { selector: 'input[name="address[street]"]', value: 'Testowa 32' },
    { selector: 'input[name="address[houseNumber]"]', value: '3' },
    { selector: 'input[name="address[postalCode]"]', value: '00-000' },
    { selector: 'input[name="address[city]"]', value: 'Testowa' },
  ],

  remoteConsultation: {
    whitespaceVoucherCode: '   ',
    invalidVoucherCode: 'QA-NONEXISTENT-VOUCHER',
    genericVoucherErrorText: 'Coś poszło nie tak, spróbuj ponownie później.',
    expectedVoucherValidationPattern:
      /niepoprawn|nie istnieje|błędn|nieprawidłow|nieaktywn|nieważn|zły kod|wymagan|wpisz|podaj|puste/i,
  },

  payment: {
    externalHostFragment: 'tpay.com',
  },

  api: {
    loginPath: '/login-password-grant',
    checkPricePath: '/api/v2/consultations/check-price',
    consultationsPath: '/api/v2/consultations',
    eprescriptionAddPath: '/api/v2/eprescription/add',
    assignVoucherPath: '/api/v2/assign-voucher',
    paymentPathFragment: '/payment/',
    vpozDeclarationsPath: '/api/v2/vpoz/declarations',
    patientsPathPrefix: '/api/v2/patients/',
    termsPathPrefix: '/api/v2/terms/',
    doctorsPathPrefix: '/api/v2/doctors/',
  },
} as const;
