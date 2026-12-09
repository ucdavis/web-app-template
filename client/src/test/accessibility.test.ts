import type { Page } from '@playwright/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkAccessibility } from '../../e2e/accessibility.ts';

const { analyze, attach } = vi.hoisted(() => ({
  analyze: vi.fn(),
  attach: vi.fn(),
}));

vi.mock('@axe-core/playwright', () => ({
  AxeBuilder: class {
    withTags() {
      return { analyze };
    }
  },
}));
vi.mock('@playwright/test', () => ({
  expect: { soft: expect },
  test: { info: () => ({ attach }) },
}));

const violations = [{ id: 'button-name', nodes: [{ target: ['#save'] }] }];
const screenshot = vi.fn<Page['screenshot']>();
const page = { screenshot } as unknown as Page;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('A11Y_REPORT_ONLY', 'true');
  vi.stubEnv('GITHUB_ACTIONS', undefined);
  vi.stubEnv('GITHUB_STEP_SUMMARY', undefined);
  analyze.mockResolvedValue({ incomplete: [], violations });
  screenshot.mockRejectedValue(
    new Error('Capture timed out\nCall log details')
  );
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('keeps both advisory scans and reports their findings when screenshots fail', async () => {
  for (const state of ['initial', 'edited']) {
    await checkAccessibility(page, state);
    expect(attach).toHaveBeenCalledWith(`${state}.json`, {
      body: JSON.stringify({ incomplete: [], state, violations }, null, 2),
      contentType: 'application/json',
    });
    expect(process.stderr.write).toHaveBeenCalledWith(
      `Screenshot unavailable for ${state}: Capture timed out\n`
    );
    expect(process.stderr.write).toHaveBeenCalledWith(
      `Warning: ${state}: button-name affects 1 element(s). Example selector: ["#save"]\n`
    );
  }
  expect(screenshot).toHaveBeenCalledWith({ timeout: 3000 });
  expect(attach).toHaveBeenCalledBefore(screenshot);
  expect(attach).toHaveBeenCalledTimes(2);
});

it('still reports the strict-mode violation when its screenshot fails', async () => {
  vi.stubEnv('A11Y_REPORT_ONLY', 'false');
  await expect(checkAccessibility(page, 'strict')).rejects.toThrow(
    'button-name'
  );
});

it('leaves annotations to the GitHub summary reporter', async () => {
  vi.stubEnv('GITHUB_ACTIONS', 'true');
  vi.stubEnv('GITHUB_STEP_SUMMARY', '/tmp/job-summary.md');
  const image = Buffer.from('example');
  screenshot.mockResolvedValue(image);

  await checkAccessibility(page, 'initial');

  expect(attach).toHaveBeenCalledWith('initial.png', {
    body: image,
    contentType: 'image/png',
  });
  expect(process.stderr.write).not.toHaveBeenCalled();
});
