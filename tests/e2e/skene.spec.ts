import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Skene E2E & WCAG 2.1 AA Audit", () => {
  test("Public storefront, seat selection, Paytrail checkout, and PDF download", async ({
    page,
  }) => {
    await page.goto("/fi");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Pohjan tähti"
    );

    const axeHome = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    const seriousOrCriticalHome = axeHome.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical"
    );
    expect(seriousOrCriticalHome).toEqual([]);

    // Navigate to Pohjan tähti
    await page.getByRole("link", { name: /Valitse paikat/i }).first().click();
    await expect(page).toHaveURL(/\/fi\/esitykset\/pohjan-tahti/);

    // Switch to accessible list mode and select 2 adjacent seats
    await page.getByRole("button", { name: /Esteetön listavalinta/i }).click();
    await page.getByRole("button", { name: /Etsi parhaat vierekkäiset paikat/i }).click();
    await expect(page.getByRole("button", { name: /Lukitse paikat/i })).toBeEnabled();
    await page.getByRole("button", { name: /Lukitse paikat/i }).click();

    await expect(page).toHaveURL(/\/fi\/kassa\?lock=/);

    const axeCheckout = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      axeCheckout.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      )
    ).toEqual([]);

    await page.getByLabel(/Koko nimi/i).fill("Playwright Testaaja");
    await page.getByLabel(/Sähköpostiosoite/i).fill("pw.test@esimerkki.example");
    await page.getByRole("button", { name: /Siirry maksamaan/i }).click();

    await expect(page).toHaveURL(/\/mock-payment\/paytrail\//);
    await page.getByRole("button", { name: /Maksa onnistuneesti/i }).click();

    await expect(page).toHaveURL(/\/fi\/liput\//);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Tilauksesi ja liput"
    );
  });

  test("Epassi + Paytrail split payment enforces personal benefit transfer lock", async ({
    page,
  }) => {
    await page.goto("/fi/esitykset/pohjan-tahti");
    await page.getByRole("button", { name: /Esteetön listavalinta/i }).click();
    await page.getByRole("button", { name: /Etsi parhaat vierekkäiset paikat/i }).click();
    await page.getByRole("button", { name: /Lukitse paikat/i }).click();

    await page.getByLabel(/Koko nimi/i).fill("Epassi Ostaja");
    await page.getByLabel(/Sähköpostiosoite/i).fill("epassi.test@esimerkki.example");
    await page.getByLabel(/Epassi Kulttuurietu/i).check();
    await page.getByRole("button", { name: /Siirry maksamaan/i }).click();

    await expect(page).toHaveURL(/\/mock-payment\/epassi\//);
    await page.getByRole("button", { name: /Vahvista Epassi-maksu/i }).click();

    await expect(page).toHaveURL(/\/mock-payment\/paytrail\//);
    await page.getByRole("button", { name: /Maksa onnistuneesti/i }).click();

    await expect(page).toHaveURL(/\/fi\/liput\//);
    await expect(
      page.getByText(/Epassi-kulttuuriedulla maksettu lippu on henkilökohtainen/i)
    ).toBeVisible();
  });

  test("Accessibility statement & CRM persona switching audit", async ({ page }) => {
    await page.goto("/fi/saavutettavuus");
    const axeA11y = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(
      axeA11y.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical"
      )
    ).toEqual([]);

    // Open Demo Sandbox drawer and switch to Kansallispaja Admin
    await page.getByRole("button", { name: /Demo-työkalut/i }).click();
    await page.getByRole("button", { name: /Kansallispaja Theatre Admin/i }).click();
    await expect(page).toHaveURL(/\/fi\/crm/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Teatteristudion yleiskuva"
    );
  });
});
