import type { FullConfig } from '@playwright/test';
import crypto from 'crypto';
import { clearLoginFailureMarker } from './loginCircuitBreaker';

export default async function globalSetup(config: FullConfig): Promise<() => Promise<void>> {
  if (config.workers > 1) {
    throw new Error(
      `Niedozwolona konfiguracja workers=${config.workers}. ` +
        'Testy korzystają ze wspólnego konta i muszą działać sekwencyjnie (workers=1), ' +
        'aby uniknąć kolizji sesji, wyścigów rezerwacji i ryzyka blokady konta.'
    );
  }

  const runId = `${Date.now()}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  process.env.TELEMEDI_RUN_ID = runId;
  clearLoginFailureMarker(runId);

  return async () => {
    clearLoginFailureMarker(runId);
  };
}
