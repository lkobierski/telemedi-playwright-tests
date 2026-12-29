import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface AccountCredentials {
  email: string;
  password: string;
}

export const testData = {
  baseUrl: process.env.BASE_URL || 'https://testyautomatyczne.telemedi.com',

  /**
   * Pobiera dane logowania do wspólnego konta testowego z pliku .env.
   * Rzuca jawny błąd przed próbą logowania, aby uniknąć nieudanych prób (limit 5 prób blokuje konto).
   */
  getCredentials(): AccountCredentials {
    const email = process.env.TELEMEDI_EMAIL?.trim() ?? '';
    const password = process.env.TELEMEDI_PASSWORD?.trim() ?? '';

    if (!email || !password) {
      throw new Error(
        'Brak TELEMEDI_EMAIL lub TELEMEDI_PASSWORD w pliku .env. ' +
          'Uzupełnij dane wspólnego konta w .env przed uruchomieniem testów.'
      );
    }

    return { email, password };
  },

  prescription: {
    category: 'Alergia',
    drugName: 'Allertec',
    drugSearchOptionPattern: /Allertec, Cetirizini dihydrochloridum, 10 mg, 30 tabl\./,
    expectedPriceText: '59.00 PLN',
    paidOptionLabel: 'Umów za 59.00 PLN',
    freeOptionLabel: 'Umów za 0 PLN*',
    cancelOptionLabel: 'Anuluj',
    summaryHeading: 'Twoja konsultacja z e-receptą',
    pozOnboardingHeading: 'Zapisz się do naszej przychodni',
    pozPersonalDataHeading: 'Uzupełnij dane',
    genericErrorText: 'Przepraszamy, coś poszło nie tak.',
  },

  payment: {
    externalHostFragment: 'tpay.com',
  },

  api: {
    loginPath: '/login-password-grant',
    checkPricePath: '/api/v2/consultations/check-price',
    consultationsPath: '/api/v2/consultations',
    vpozDeclarationsPath: '/api/v2/vpoz/declarations',
    termsPath: '/api/v2/terms/',
    doctorsPath: '/api/v2/doctors/',
  },
} as const;
