import { expect, test } from '@playwright/test';

test('long-form practice hides English until passing and restores segment progress after reload', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/long-form');
  await expect(page.getByText('6 complete lessons available · 0 completed')).toBeVisible();
  await page.getByRole('link', { name: /Start lesson/i }).first().click();

  const firstAnswer = 'In today’s interview, I would like to present Linh’s career journey. She is a software engineer with six years of experience. She began at a small company, where people had to learn many roles and work closely together.';
  const secondAnswer = 'During her first year, Linh fixed interface bugs and wrote simple features in Java. She often asked colleagues about the release process and noted questions she did not yet understand so she could study them after work.';
  await expect(page.getByText('Segment 1 of 15')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(firstAnswer);
  await page.getByRole('tab', { name: 'Writing' }).click();
  await page.getByLabel('Type the English translation').fill(firstAnswer);
  await page.getByRole('button', { name: /Check segment/i }).click();
  await expect(page.getByText('Segment passed')).toBeVisible();
  await expect(page.locator('body')).toContainText(firstAnswer);
  await page.getByRole('button', { name: /Continue to next segment/i }).click();
  await expect(page.getByText('Segment 2 of 15')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(secondAnswer);

  await page.reload();
  await expect(page.getByText('Segment 2 of 15')).toBeVisible();
  await expect(page.locator('body')).toContainText(firstAnswer);
  await expect(page.locator('body')).not.toContainText(secondAnswer);
});
