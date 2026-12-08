import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

export async function openPage(page: Page, path: string) {
  const url = new URL(path, test.info().project.use.baseURL).href;
  const message = `Could not open ${url}. Start the app or set A11Y_BASE_URL to a running instance.`;
  const response = await page
    .goto(url, { waitUntil: 'domcontentloaded' })
    .catch((error: unknown) => {
      throw new Error(message, { cause: error });
    });
  expect(response?.ok(), `${message} HTTP status: ${response?.status()}.`).toBe(
    true
  );
}

export async function signInAsSampleUser(page: Page, returnUrl: string) {
  await openPage(page, `/login?returnUrl=${encodeURIComponent(returnUrl)}`);
  const signIn = page.getByRole('button', { name: /Sign in as Sample User/ });
  await expect(
    signIn,
    'Use the Docker sandbox or start the Development backend with Auth__UseLocal=true. The full suite requires the local Sample User sign-in form.'
  ).toBeVisible();
  await signIn.click();
  await expect(page).toHaveURL(returnUrl);
}

export async function checkAccessibility(page: Page, state: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const { incomplete, testEngine, timestamp, url, violations } = result;
  await test.info().attach(`${state}.json`, {
    body: JSON.stringify(
      { incomplete, state, testEngine, timestamp, url, violations },
      null,
      2
    ),
    contentType: 'application/json',
  });

  const summary = `WCAG 2.1 A/AA violations for ${state}: ${violations.length}`;
  if (process.env.A11Y_REPORT_ONLY === 'true' && violations.length > 0) {
    const prefix =
      process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : 'Warning: ';
    process.stderr.write(`${prefix}${summary}\n`);
    return;
  }

  process.stdout.write(`${summary}\n`);
  const descriptions = violations.map(({ id, nodes }) => ({
    rule: id,
    targets: nodes.map(({ target }) => target),
  }));
  expect.soft(descriptions, summary).toEqual([]);
}
