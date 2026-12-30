import { expect, Locator, Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { testData } from '../config/testData';

export interface ConsultationItem {
  id: string;
  status: string;
  type: string;
  cost?: string | number;
  is_payed?: boolean;
  drugNames?: string[];
}

export interface PlannedConsultationsSnapshot {
  items: ConsultationItem[];
  apiOrigin: string;
  authHeader: string;
}

export class ConsultationsPage extends BasePage {
  readonly bookButton: Locator;
  readonly prescriptionMenuOption: Locator;
  readonly remoteConsultationMenuOption: Locator;

  constructor(page: Page) {
    super(page);
    this.bookButton = page.getByRole('button', { name: 'Umów się' });
    this.prescriptionMenuOption = page.locator('[id="consultationNestedMenu:prescriptionHeader"]');
    this.remoteConsultationMenuOption = page.locator(
      '[id="consultationNestedMenu:remoteConsultationHeader"]'
    );
  }

  async startPrescriptionConsultation(): Promise<void> {
    await this.dismissUnexpectedDialogsIfVisible();
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });
    await this.bookButton.click();
    await expect(this.prescriptionMenuOption).toBeVisible({ timeout: 10_000 });
    await this.prescriptionMenuOption.click();
  }

  async startRemoteConsultation(): Promise<void> {
    await this.dismissUnexpectedDialogsIfVisible();
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });
    await this.bookButton.click();
    await expect(this.remoteConsultationMenuOption).toBeVisible({ timeout: 10_000 });
    await this.remoteConsultationMenuOption.click();
  }

  /**
   * Przechodzi na stronę "Konsultacje" (/pl) i weryfikuje poprawność odpowiedzi API GET /consultations?status=planned.
   */
  async openAndFetchPlannedConsultations(): Promise<PlannedConsultationsSnapshot> {
    const responsePromise = this.page.waitForResponse(
      (res) =>
        this.getPathname(res.url()) === testData.api.consultationsPath &&
        res.url().includes('status=planned') &&
        res.url().includes('limit=999') &&
        res.request().method() === 'GET',
      { timeout: 20_000 }
    );

    await this.goto('/pl');
    await expect(this.bookButton).toBeVisible({ timeout: 20_000 });
    await this.dismissUnexpectedDialogsIfVisible();

    const response = await responsePromise;
    expect(response.status()).toBe(200);
    const json = (await response.json()) as { items?: ConsultationItem[] };
    const authHeader =
      (await response.request().headerValue('x-authorization')) ??
      (await response.request().headerValue('authorization')) ??
      '';

    return {
      items: json.items ?? [],
      apiOrigin: new URL(response.url()).origin,
      authHeader,
    };
  }

  /**
   * Weryfikuje na stronie "Konsultacje" obecność konkretnej konsultacji po jej unikalnym ID i polach z API.
   */
  async verifyConsultationInPlannedList(
    consultationId: string,
    expectedDrugName: string
  ): Promise<void> {
    const { items } = await this.openAndFetchPlannedConsultations();
    const match = items.find((item) => item.id === consultationId);

    expect(
      match,
      `Konsultacja ${consultationId} powinna być obecna na liście zaplanowanych konsultacji`
    ).toBeDefined();
    expect(match!.status).toBe('Zarezerwowana');
    expect(match!.is_payed).toBe(false);
    expect(Number(match!.cost)).toBe(Number(testData.prescription.expectedPrice));

    if (Array.isArray(match!.drugNames)) {
      expect(match!.drugNames.some((drug) => drug.includes(expectedDrugName))).toBe(true);
    }

    await expect(this.page.getByText('Wkrótce', { exact: true })).toBeVisible();
  }

  /**
   * Bezpiecznie anuluje wyłącznie konsultację o wskazanym ID przez DELETE /api/v2/consultations/{id}
   * z wykorzystaniem przechwyconego nagłówka sesji (x-authorization) i pełnego URL API (.telemedi.co).
   */
  async cancelConsultationByApi(
    consultationId: string,
    apiOrigin: string,
    authHeader: string
  ): Promise<void> {
    if (!authHeader) {
      throw new Error(
        `Brak nagłówka autoryzacji do anulowania konsultacji ${consultationId}.`
      );
    }

    const headers = { 'x-authorization': authHeader };
    const consultationUrl = `${apiOrigin}${testData.api.consultationsPath}/${consultationId}`;

    const deleteRes = await this.page.request.delete(consultationUrl, { headers });
    expect(
      deleteRes.status(),
      `Anulowanie konsultacji ${consultationId} powinno zwrócić HTTP 200, otrzymano ${deleteRes.status()}`
    ).toBe(200);

    const plannedRes = await this.page.request.get(
      `${apiOrigin}${testData.api.consultationsPath}?sort=ASC&status=planned&limit=999&lang=pl`,
      { headers }
    );
    expect(plannedRes.status()).toBe(200);
    const plannedJson = (await plannedRes.json()) as { items?: ConsultationItem[] };
    const remainingIds = (plannedJson.items ?? []).map((item) => item.id);

    expect(
      remainingIds.includes(consultationId),
      `Konsultacja ${consultationId} nadal widnieje na liście planned po anulowaniu`
    ).toBe(false);
  }
}
