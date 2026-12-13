import { expect, sesionDe, test } from "./fixtures";

/**
 * La sesión no se pierde por un corte de red al renovarla; solo se cierra cuando el servidor dice que ya no sirve.
 * La renovación se simula: nada de esto toca la cookie ni la sesión real.
 */
test.describe("Renovar la sesión", () => {
  test("si la red falla al abrir la app, la sesión no se cierra y se recupera sola cuando vuelve", async ({ app }) => {
    test.setTimeout(60_000);
    let intentos = 0;
    await app.route("**/api/auth/refresh", (route) => {
      intentos++;
      // Los tres primeros intentos (la primera renovación completa) se caen; después vuelve la señal.
      return intentos <= 3 ? route.abort("connectionfailed") : route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("gerente") });
    });
    await app.goto("/bandeja?vista=todas");
    await expect(app.locator("main").first()).toBeVisible({ timeout: 30_000 });
    expect(intentos).toBeGreaterThan(3);
    await expect(app).not.toHaveURL(/\/login/);
  });

  test("un error del servidor (503) tampoco cierra la sesión: se reintenta", async ({ app }) => {
    test.setTimeout(60_000);
    let intentos = 0;
    await app.route("**/api/auth/refresh", (route) => {
      intentos++;
      return intentos === 1 ? route.fulfill({ status: 503, body: "" }) : route.fulfill({ status: 200, contentType: "application/json", body: sesionDe("gerente") });
    });
    await app.goto("/bandeja?vista=todas");
    await expect(app.locator("main").first()).toBeVisible({ timeout: 30_000 });
    await expect(app).not.toHaveURL(/\/login/);
  });

  test("si el servidor dice que la sesión ya no sirve (401), sí se va a «Entrar»", async ({ app }) => {
    await app.route("**/api/auth/refresh", (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "Tu sesión venció" }) }));
    await app.goto("/bandeja?vista=todas");
    await expect(app).toHaveURL(/\/login/);
  });
});
