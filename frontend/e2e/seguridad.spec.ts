import { expect, test } from "@playwright/test";
import { abrir, esperarRespuesta, fixture, preguntar, simularApi } from "./ayudas";

test("la política de contenido no bloquea nada en un recorrido completo", async ({ page }) => {
  const bloqueos: string[] = [];
  page.on("console", (m) => {
    if (/content security policy|refused to/i.test(m.text())) bloqueos.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      console.error(`Content Security Policy: ${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  await simularApi(page, ["larga"]);
  await abrir(page);
  await preguntar(page, fixture("larga").pregunta);
  await esperarRespuesta(page, "larga");
  await page.getByRole("link", { name: "Créditos" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Créditos" })).toBeVisible();
  // El logo y las fuentes se cargaron: de lo contrario habría una violación registrada
  await expect(page.getByAltText("Politécnico Grancolombiano").first()).toBeVisible();
  expect(bloqueos).toEqual([]);
});

test("las respuestas llevan los encabezados de seguridad", async ({ request }) => {
  const r = await request.get("/");
  const h = r.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  const csp = h["content-security-policy"];
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("connect-src 'self' http://localhost:3210");
});
