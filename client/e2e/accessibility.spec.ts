import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  checkAccessibility,
  openPage,
  signInAsSampleUser,
} from './accessibility.ts';

test('public About page', { tag: '@public' }, async ({ page }) => {
  await openPage(page, '/about');
  await expect(page).toHaveURL('/about');
  await expect(
    page.getByRole('heading', { level: 1, name: /About Us/ })
  ).toBeVisible();
  await checkAccessibility(page, 'public-about');
});

test('Sample User home', async ({ page }) => {
  await signInAsSampleUser(page, '/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Hello Sample User!' })
  ).toBeVisible();
  await checkAccessibility(page, 'sample-user-home');
});

test('form validation associates the error and allows keyboard recovery', async ({
  page,
}) => {
  await signInAsSampleUser(page, '/form');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Form Example' })
  ).toBeVisible();
  const email = page.getByRole('textbox', { name: 'Email Address' });
  const role = page.getByRole('combobox', { name: 'Role' });
  await expect(email).toBeVisible();
  await checkAccessibility(page, 'form-initial');

  await email.fill('invalid');
  await email.press('Tab');
  await expect(role).toBeFocused();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription(
    /Please enter a valid email address/
  );
  await checkAccessibility(page, 'form-validation-error');

  await page.keyboard.press('Shift+Tab');
  await expect(email).toBeFocused();
  await email.fill('sample@example.test');
  await email.press('Tab');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription('');
});

test('weather table supports keyboard sorting, filtering and clearing', async ({
  page,
}) => {
  await signInAsSampleUser(page, '/table-export');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Weather forecast with export',
    })
  ).toBeVisible();
  const table = page.getByRole('table');
  await expect(
    table.getByRole('cell').first(),
    'The weather table requires data. Use the seeded Docker sandbox or enable DevelopmentData__SeedOnStartup=true with an empty development database.'
  ).toHaveText(/\S/);
  const rows = table.getByRole('row');
  const initialRows = await rows.allTextContents();
  await checkAccessibility(page, 'table-populated');

  const search = page.getByRole('textbox', { name: 'Search table' });
  await search.fill(randomUUID());
  await expect(table.getByRole('cell')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Export filtered' })
  ).toBeVisible();
  await search.press('Tab');
  const clear = page.getByRole('button', { name: 'Clear table search' });
  await expect(clear).toBeFocused();
  await checkAccessibility(page, 'table-empty-results');

  await page.keyboard.press('Enter');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(clear).toHaveCount(0);
  await expect(rows).toHaveText(initialRows);
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { exact: true, name: 'Export' })
  ).toBeFocused();
  await page.keyboard.press('Tab');
  const dateHeader = table.getByRole('columnheader', { name: 'Date' });
  await expect(dateHeader.getByRole('button')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dateHeader).toHaveAttribute('aria-sort', 'ascending');
  await page.keyboard.press('Space');
  await expect(dateHeader).toHaveAttribute('aria-sort', 'descending');
  await checkAccessibility(page, 'table-sorted');
});
