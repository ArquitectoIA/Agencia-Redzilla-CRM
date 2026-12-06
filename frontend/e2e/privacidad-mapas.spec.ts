import { expect, test } from "@playwright/test";

/** La política pública (sin sesión) nombra al proveedor de mapas y dice qué viaja: solo la dirección y la ciudad escritas. */
test("«Con quién se comparten» nombra a Google Maps y qué se le manda", async ({ page, baseURL }) => {
  await page.goto(`${baseURL ?? process.env.E2E_BASE_URL}/privacidad`);
  const seccion = page.locator("section").filter({ has: page.getByRole("heading", { name: /Con quién se comparten/ }) });
  await expect(seccion.getByText(/Google Maps/)).toBeVisible();
  await expect(seccion.getByText(/solo la dirección y la ciudad/i)).toBeVisible();
});
