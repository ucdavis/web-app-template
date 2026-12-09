import type { AxeBuilder } from '@axe-core/playwright';
import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';
import { appendFile } from 'node:fs/promises';

type Scan = Pick<
  Awaited<ReturnType<AxeBuilder['analyze']>>,
  'violations' | 'incomplete'
> & { state: string };

type Journey = Pick<TestCase, 'title' | 'outcome'> & {
  results: Pick<TestResult, 'attachments'>[];
};

function readScans(test: Journey) {
  // A retry can revisit a state or fail before reaching a previously scanned one.
  const states = new Map<string, Scan>();
  for (const result of test.results) {
    for (const attachment of result.attachments) {
      if (attachment.contentType !== 'application/json' || !attachment.body) {
        continue;
      }
      const scan: Scan = JSON.parse(attachment.body.toString('utf8'));
      if (
        typeof scan?.state === 'string' &&
        attachment.name === `${scan.state}.json` &&
        Array.isArray(scan.violations) &&
        Array.isArray(scan.incomplete)
      ) {
        states.set(scan.state, scan);
      }
    }
  }
  return [...states.values()];
}

function markdownText(text: string) {
  return text
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[&*<>[\\\]_`|~]/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function ruleList(rules: string[]) {
  return rules.sort().map(markdownText).join(', ') || '—';
}

export default class AccessibilityReporter implements Reporter {
  private readonly journeys = new Set<Journey>();

  onTestEnd(test: Journey) {
    this.journeys.add(test);
  }

  async onEnd({ status }: Pick<FullResult, 'status'>) {
    const path = process.env.GITHUB_STEP_SUMMARY;
    if (!path) {
      return;
    }

    const journeys = [...this.journeys];
    const failed = journeys
      .filter((test) => test.outcome() === 'unexpected')
      .map((test) => test.title)
      .sort();
    const states = journeys.flatMap(readScans);
    states.sort((a, b) => a.state.localeCompare(b.state, 'en'));

    let violations = 0;
    let affectedElements = 0;
    let manualChecks = 0;
    let ruleErrors = 0;
    const rows = states.map((scan) => {
      const violated = scan.violations.map(({ id, nodes }) => {
        affectedElements += nodes.length;
        return `${id} (${nodes.length})`;
      });
      const review = scan.incomplete.filter((rule) => !rule.error);
      const errors = scan.incomplete.filter((rule) => rule.error);
      violations += violated.length;
      manualChecks += review.length;
      ruleErrors += errors.length;
      return [
        markdownText(scan.state),
        ruleList(violated),
        ruleList(review.map((rule) => rule.id)),
        ruleList(
          errors.map(({ error, id }) => {
            const message = error?.message?.split(/[\n\r]/, 1)[0];
            return message ? `${id} (${message})` : id;
          })
        ),
      ].join(' | ');
    });

    const totals = [
      '## Accessibility',
      '',
      `Run outcome: **${status}**`,
      '',
      `Scanned states: ${states.length} · Violated rule occurrences: ${violations} · Affected element occurrences: ${affectedElements} · Manual-review rule occurrences: ${manualChecks} · Rule errors: ${ruleErrors} · Failed journeys: ${failed.length}`,
    ];
    const details = rows.length
      ? [
          'State | Violated rules (affected elements) | Needs manual review | Rule errors',
          '--- | --- | --- | ---',
          ...rows,
        ]
      : ['No states captured.'];
    if (failed.length) {
      details.push(
        '',
        '### Failed journeys',
        '',
        ...failed.map((title) => `- ${markdownText(title)}`)
      );
    }
    const artifact =
      'See the Playwright report artifact for scan evidence and test details.';
    let summary = [...totals, '', ...details, '', artifact, ''].join('\n');
    if (Buffer.byteLength(summary) > 1_000_000) {
      summary = [
        ...totals,
        '',
        'The full findings exceed the summary size limit.',
        artifact,
        '',
      ].join('\n');
    }
    await appendFile(path, summary);
    if (
      status === 'passed' &&
      violations &&
      process.env.A11Y_REPORT_ONLY === 'true'
    ) {
      process.stdout.write(
        '::warning::Accessibility violations found. Open the run summary for the affected states and rules.\n'
      );
    }
  }
}
