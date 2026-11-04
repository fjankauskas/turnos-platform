// Playwright. Requiere web y api levantados y un negocio "demo" con un servicio: ver docs/test-plan.md
import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 390, height: 844 } });  // teléfono
test('un cliente reserva desde el celular y ve su turno pendiente', async ({ page }) => {
  await page.goto('/n/demo');
  await page.getByRole('button', { name: /min/ }).first().click();
  await page.locator('input[type=date]').fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  await page.locator('button[aria-pressed]').filter({ hasText: /\d{2}:\d{2}/ }).first().click();
  await page.getByPlaceholder('Nombre').fill('Cliente E2E'); await page.getByPlaceholder('Teléfono').fill('1155550000');
  await page.getByRole('button', { name: 'Reservar turno' }).click();
  await expect(page.getByText(/Estado:/)).toBeVisible();
});
