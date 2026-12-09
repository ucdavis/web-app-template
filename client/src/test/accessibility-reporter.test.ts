import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AccessibilityReporter from '../../e2e/accessibility-reporter.ts';

function attachment(
  state: string,
  violations: unknown[] = [],
  incomplete: unknown[] = []
) {
  return {
    body: Buffer.from(JSON.stringify({ incomplete, state, violations })),
    contentType: 'application/json',
    name: `${state}.json`,
  };
}

const contrast = { id: 'color-contrast', nodes: [{}, {}] };
const review = { id: 'aria-input-field-name', nodes: [{}] };
const error = {
  error: { message: 'Scan failed | missing context\nStack trace' },
  id: 'label',
};
let directory: string;
const summary = () => readFileSync(join(directory, 'summary.md'), 'utf8');

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'accessibility-reporter-'));
  vi.stubEnv('GITHUB_STEP_SUMMARY', join(directory, 'summary.md'));
  vi.stubEnv('A11Y_REPORT_ONLY', 'true');
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(directory, { recursive: true });
});

it('summarizes every state in order and emits one advisory warning across more than ten findings', async () => {
  const reporter = new AccessibilityReporter();
  const screens = [1, 2, 3, 4, 5, 6];
  const states = screens.map((screen) =>
    attachment(
      `screen-${screen}`,
      [
        { id: `secondary-${screen}`, nodes: [{}, {}] },
        {
          id: `primary-${screen}`,
          nodes: Array.from({ length: screen }, () => ({})),
        },
      ],
      [review]
    )
  );
  reporter.onTestEnd({
    outcome: () => 'expected',
    results: [{ attachments: [...states.reverse(), attachment('clean')] }],
    title: 'all screens',
  });

  await reporter.onEnd({ status: 'passed' });

  const report = summary();
  expect(report).toContain('Run outcome: **passed**');
  expect(report).toContain('Scanned states: 7');
  expect(report).toContain('Violated rule occurrences: 12');
  expect(report).toContain('Affected element occurrences: 33');
  const expectedRows = [
    'clean | — | — | —',
    ...screens.map(
      (screen) =>
        `screen-${screen} | primary-${screen} (${screen}), secondary-${screen} (2) | aria-input-field-name | —`
    ),
  ];
  expect(report).toContain(expectedRows.join('\n'));
  expect(process.stdout.write).toHaveBeenCalledTimes(1);
  expect(process.stdout.write).toHaveBeenCalledWith(
    expect.stringContaining('::warning::')
  );
});

it('keeps partial scan results, distinguishes rule exceptions and lists the failed journey', async () => {
  const reporter = new AccessibilityReporter();
  reporter.onTestEnd({
    outcome: () => 'unexpected',
    results: [
      { attachments: [attachment('menu | open', [contrast], [error, review])] },
    ],
    title: 'keyboard navigation',
  });

  await reporter.onEnd({ status: 'failed' });

  expect(summary()).toContain(
    'menu &#124; open | color-contrast (2) | aria-input-field-name | label (Scan failed &#124; missing context)'
  );
  expect(summary()).toContain('Rule errors: 1');
  expect(summary()).toContain('Manual-review rule occurrences: 1');
  expect(summary()).not.toContain('Stack trace');
  expect(summary()).toContain('- keyboard navigation');
  expect(process.stdout.write).not.toHaveBeenCalled();
});

it('reports a setup failure before the first scan', async () => {
  await new AccessibilityReporter().onEnd({ status: 'failed' });
  expect(summary()).toContain('Run outcome: **failed**');
  expect(summary()).toContain('No states captured.');
  expect(process.stdout.write).not.toHaveBeenCalled();
});

it('lists manual checks on a successful run without a violation warning', async () => {
  const reporter = new AccessibilityReporter();
  reporter.onTestEnd({
    outcome: () => 'expected',
    results: [{ attachments: [attachment('home', [], [review])] }],
    title: 'home page',
  });
  await reporter.onEnd({ status: 'passed' });
  expect(summary()).toContain('home | — | aria-input-field-name | —');
  expect(process.stdout.write).not.toHaveBeenCalled();
});

it('falls back to totals and the artifact when multibyte text exceeds the byte limit', async () => {
  const reporter = new AccessibilityReporter();
  const longState = '界'.repeat(335_000);
  reporter.onTestEnd({
    outcome: () => 'expected',
    results: [{ attachments: [attachment(longState, [contrast])] }],
    title: 'large report',
  });
  await reporter.onEnd({ status: 'passed' });
  expect(summary()).toContain('Scanned states: 1');
  expect(summary()).toContain('Affected element occurrences: 2');
  expect(summary()).toContain('Playwright report artifact');
  expect(summary()).not.toContain(longState);
});
