import fs from 'fs';
import os from 'os';
import path from 'path';

const RUN_ID_ENV = 'TELEMEDI_RUN_ID';

export function getRunId(): string {
  const existing = process.env[RUN_ID_ENV]?.trim();
  if (existing) {
    return existing;
  }
  const generated = `${Date.now()}-${process.pid}`;
  process.env[RUN_ID_ENV] = generated;
  return generated;
}

export function getLoginLockFilePath(runId = getRunId()): string {
  return path.join(os.tmpdir(), `telemedi-pw-login-failed-${runId}.lock`);
}

export function hasLoginFailedInCurrentRun(): boolean {
  return fs.existsSync(getLoginLockFilePath());
}

export function getLoginFailureReason(): string {
  try {
    return fs.readFileSync(getLoginLockFilePath(), 'utf8').trim();
  } catch {
    return 'nieznany błąd logowania';
  }
}

export function assertLoginAllowed(): void {
  if (hasLoginFailedInCurrentRun()) {
    throw new Error(
      `Przerwano test (circuit breaker logowania): w bieżącym przebiegu (${getRunId()}) ` +
        `logowanie na konto wspólne już raz zakończyło się błędem [${getLoginFailureReason()}]. ` +
        'Kolejne próby są blokowane, aby nie przekroczyć limitu 5 nieudanych prób.'
    );
  }
}

export function markLoginFailedInCurrentRun(reason: string): void {
  const lockPath = getLoginLockFilePath();
  if (!fs.existsSync(lockPath)) {
    fs.writeFileSync(lockPath, reason, 'utf8');
  }
}

export function clearLoginFailureMarker(runId = getRunId()): void {
  const lockPath = getLoginLockFilePath(runId);
  if (fs.existsSync(lockPath)) {
    fs.rmSync(lockPath, { force: true });
  }
}
