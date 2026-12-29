import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { testData } from '../config/testData';

export interface ConsultationItem {
  id: string;
  status: string;
  type: string;
  cost?: string;
}

export class ConsultationsPage extends BasePage {
  readonly bookButton: Locator;
  readonly prescriptionMenuOption: Locator;
  readonly consultationsNavLink: Locator;
  readonly confirmCancelButton: Locator;

  constructor(page: Page) {
    super(page);
    this.bookButton = page.getByRole('button', { name: 'Umów się' });
    this.prescriptionMenuOption = page.locator('[id="consultationNestedMenu:prescriptionHeader"]');
    this.consultationsNavLink = page.getByRole('link', { name: 'Konsultacje' });
    this.confirmCancelButton = page.getByRole('button', { name: 'Tak, odwołuję' });
  }

  async open(): Promise<void> {
    await this.goto('/pl');
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });
  }

  async startPrescriptionConsultation(): Promise<void> {
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });
    await this.bookButton.click();
    await expect(this.prescriptionMenuOption).toBeVisible({ timeout: 10_000 });
    await this.prescriptionMenuOption.click();
  }

  /**
   * Pobiera listę aktywnych (zaplanowanych) konsultacji z API aplikacji z użyciem bieżącej sesji.
   */
  async fetchPlannedConsultations(): Promise<ConsultationItem[]> {
    const responsePromise = this.page.waitForResponse(
      (res) =>
        res.url().includes(testData.api.consultationsPath) &&
        res.url().includes('status=planned') &&
        res.url().includes('limit=999') &&
        res.request().method() === 'GET',
      { timeout: 20_000 }
    );

    await this.goto('/pl');
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });

    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const json = (await response.json()) as { items?: ConsultationItem[] };
    return json.items ?? [];
  }

  /**
   * Weryfikuje, że dana konsultacja widnieje jako aktywna na stronie "Konsultacje".
   */
  async expectConsultationActive(consultationId: string, expectedDrugName?: string): Promise<void> {
    const planned = await this.fetchPlannedConsultations();
    const match = planned.find((item) => item.id === consultationId);
    expect(
      match,
      `Konsultacja ${consultationId} powinna być obecna na liście zaplanowanych konsultacji`
    ).toBeDefined();

    await expect(this.page.getByText('Wkrótce', { exact: true })).toBeVisible();
    await expect(this.page.getByText('Nieopłacona', { exact: true }).first()).toBeVisible();
    if (expectedDrugName) {
      await expect(this.page.getByText(new RegExp(expectedDrugName)).first()).toBeVisible();
    }
  }

  /**
   * Anuluje wyłącznie konsultację o wskazanym ID na stronie "Konsultacje"
   * (bezpieczne dla środowiska współdzielonego z innymi kandydatami).
   */
  async cancelConsultationById(consultationId: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const planned = await this.fetchPlannedConsultations();
      const targetIndex = planned.findIndex((item) => item.id === consultationId);
      if (targetIndex === -1) {
        return;
      }

      const cancelButtons = this.page.getByRole('button', { name: 'Anuluj' });
      await expect(cancelButtons.first()).toBeVisible({ timeout: 15_000 });
      const btnCount = await cancelButtons.count();
      expect(
        targetIndex,
        `Nie znaleziono przycisku Anuluj dla konsultacji ${consultationId} (indeks ${targetIndex}, liczba przycisków ${btnCount})`
      ).toBeLessThan(btnCount);

      const deletePromise = this.page.waitForResponse(
        (res) =>
          res.url().includes(`${testData.api.consultationsPath}/`) &&
          res.request().method() === 'DELETE',
        { timeout: 20_000 }
      );

      await cancelButtons.nth(targetIndex).click();
      await expect(this.confirmCancelButton).toBeVisible({ timeout: 10_000 });
      await this.confirmCancelButton.click();

      const deleteRes = await deletePromise;
      expect(deleteRes.status()).toBe(200);

      if (deleteRes.url().includes(consultationId)) {
        break;
      }
    }

    const remaining = await this.fetchPlannedConsultations();
    expect(remaining.some((item) => item.id === consultationId)).toBe(false);
  }
}
