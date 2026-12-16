import { expect, test } from "@playwright/test";

/** Los términos son públicos (sin sesión): nombran a la empresa, hablan de WhatsApp y de la IA, y enlazan a la política de privacidad. */
test("«Términos del servicio» abre sin sesión y enlaza a la política de privacidad", async ({ page, baseURL }) => {
  const respuesta = await page.goto(`${baseURL ?? process.env.E2E_BASE_URL}/terminos`);
  expect(respuesta?.status()).toBe(200);
  await expect(page).toHaveURL(/\/terminos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Términos del servicio" })).toBeVisible();
  await expect(page.getByText(/REDZILLA AGENCIA IA - DIGITAL MARKETING S\.A\.S/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /WhatsApp y otros canales de Meta/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /inteligencia artificial/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/privacidad");
});
