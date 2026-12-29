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
    paidOptionLabel: 'Umów za 59.00 PLN',
    freeOptionLabel: 'Umów za 0 PLN*',
    cancelOptionLabel: 'Anuluj',
    genericErrorText: 'Przepraszamy, coś poszło nie tak.',
  },
} as const;
