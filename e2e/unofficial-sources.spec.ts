import { expect, test } from "@playwright/test";
import { acceptConfirm, admin, login, toast, USERS } from "./helpers";

const ORG = "00000000-0000-4000-a000-000000000001";
const NAME = "Apify e2e";
const LINKED = "Apify ligada e2e";
const FIGURE = "Figura Pública E2E";
const ADMIN_ID = "00000000-0000-4000-d000-000000000001";

async function cleanUp() {
  const db = admin();
  const { data: sources } = await db.from("sources").select("id").eq("org_id", ORG).in("name", [NAME, LINKED]);
  const ids = (sources ?? []).map((s) => s.id);
  if (ids.length) {
    await db.from("mentions").delete().in("source_id", ids);
    await db.from("sources").delete().in("id", ids);
  }
  await db.from("authors").delete().eq("org_id", ORG).eq("platform", "x").eq("handle", "radar_e2e");
  await db.from("verified_authors").delete().eq("org_id", ORG).eq("handle", "radar_e2e");
}

test.describe("fuentes no oficiales", () => {
  test.beforeEach(cleanUp);
  test.afterEach(cleanUp);

  test("comunicación no puede conectar fuentes no oficiales", async ({ page }) => {
    await login(page, USERS.comunicacion, "/configuracion/fuentes");
    await page.getByRole("button", { name: "Conectar fuente" }).click();
    await page.getByRole("combobox", { name: "Tipo" }).click();
    await expect(page.getByRole("option", { name: "Apify (no oficial)" })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByRole("option", { name: "Puente RSS (no oficial)" })).toHaveAttribute("aria-disabled", "true");
  });

  test("administración conecta una tarea de Apify, marcada como no oficial", async ({ page }) => {
    // Apify is answered by the local mock; a preview would call the real one.
    test.skip(!process.env.APIFY_API_URL || Boolean(process.env.E2E_BASE_URL), "Sólo con el simulador local.");
    await login(page, USERS.admin, "/configuracion/fuentes");
    await page.getByRole("button", { name: "Conectar fuente" }).click();
    await page.getByRole("combobox", { name: "Tipo" }).click();
    await page.getByRole("option", { name: "Apify (no oficial)" }).click();
    await expect(page.getByRole("note")).toContainText("Fuente no oficial");
    await page.getByLabel("Nombre").fill(NAME);
    await page.locator("#source-task").fill("radar/instagram-e2e");
    await page.getByRole("combobox", { name: "Red" }).click();
    await page.getByRole("option", { name: "Instagram" }).click();
    await page.getByText("Guardar sólo lo que coincida con alguna consulta activa").click();
    await page.getByRole("button", { name: "Conectar fuente" }).last().click();
    await expect(toast(page, /Fuente conectada/)).toBeVisible();

    const item = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: NAME }) });
    await expect(item.getByText("No oficial", { exact: true })).toBeVisible();
    await expect(item.getByText("Instagram · tarea radar~instagram-e2e")).toBeVisible();
    await item.getByRole("button", { name: "Probar" }).click();
    await expect(toast(page, /Conexión correcta: 1 elementos/)).toBeVisible();
    await expect(item.getByText(/Apify e2e: fuga de agua/)).toBeVisible();

    // Deleting asks in the app's own dialog (not the browser's, which freezes the page).
    await item.getByRole("button", { name: `Eliminar ${NAME}` }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(item).toBeVisible();
    await item.getByRole("button", { name: `Eliminar ${NAME}` }).click();
    await acceptConfirm(page, "Eliminar");
    await expect(page.getByRole("heading", { name: NAME })).toHaveCount(0);
  });

  test("una tarea de Apify ligada a un autor verificado le atribuye sus publicaciones", async ({ page }) => {
    test.skip(!process.env.APIFY_API_URL || Boolean(process.env.E2E_BASE_URL), "Sólo con el simulador local.");
    const db = admin();
    const { data: entry, error } = await db
      .from("verified_authors")
      .insert({
        org_id: ORG,
        platform: "x",
        handle: "radar_e2e",
        kind: "public_figure",
        display_name: FIGURE,
        evidence: "Prueba e2e: figura pública ficticia.",
        verified_by: ADMIN_ID,
        verified_by_name: "Administración",
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    await login(page, USERS.admin, "/configuracion/fuentes");
    await page.getByRole("button", { name: "Conectar fuente" }).click();
    await page.getByRole("combobox", { name: "Tipo" }).click();
    await page.getByRole("option", { name: "Apify (no oficial)" }).click();
    await page.getByLabel("Nombre").fill(LINKED);
    await page.locator("#source-task").fill("radar~instagram-e2e");
    await page.getByRole("combobox", { name: "Red" }).click();
    await page.getByRole("option", { name: "X", exact: true }).click();
    await page.getByRole("combobox", { name: "Autor verificado" }).click();
    await page.getByRole("option", { name: `${FIGURE} · X · radar_e2e` }).click();
    await page.getByText("Guardar sólo lo que coincida con alguna consulta activa").click();
    await page.getByRole("button", { name: "Conectar fuente" }).last().click();
    await expect(toast(page, /Fuente conectada/)).toBeVisible();

    const item = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: LINKED }) });
    await expect(item.getByText(`autor: ${FIGURE}`)).toBeVisible();
    await item.getByRole("button", { name: "Ejecutar ahora" }).click();

    // The captured post is linked to the catalog entry (its name shows in the inbox and the dashboard).
    await expect
      .poll(async () => {
        const { data: source } = await db.from("sources").select("id").eq("org_id", ORG).eq("name", LINKED).single();
        const { data } = await db.from("mentions").select("authors(verified_author_id)").eq("source_id", source!.id);
        return (data ?? []).map((m) => (m.authors as unknown as { verified_author_id: string | null } | null)?.verified_author_id);
      }, { timeout: 30_000 })
      .toEqual([entry!.id]);
  });
});
