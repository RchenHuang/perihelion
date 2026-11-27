# Durable evaluation jobs and release gates

The evaluation runner keeps execution state in SQLite and evaluates immutable Lab experiment exports. A passing synthetic fixture demonstrates the gate implementation, not an improvement in writing or motion quality.

## Durable jobs

`PlatformJobs` is in `server/platform-jobs.ts`; browser-safe contracts are in `src/observability/platform-runner-types.ts`. Opening the store does not start a model task. `start()` opts into worker processing; `runOnce()` performs one claim for a separate worker. `stop()` pauses this worker and interrupts its active attempt. `cancel(id)` permanently cancels a job, while `resume(id)` resumes an interrupted/failed job only within its original budget.

```ts
const jobs = new PlatformJobs({
  dir: '/private/project-data/evaluation-queue',
  executor: async (job, context) => {
    // The bridge creates/reuses a QualityLab experiment using externalJobId=job.id.
    // Checkpoint the experiment identity BEFORE awaiting its result.
    return executePlatformEvaluation(lab, job, context);
  },
});
jobs.enqueue({
  kind: 'evaluation',
  input: { datasetId: immutableDataset.id, split: 'validation', mode: 'live', arms: ['combined'], repetitions: 2 },
  idempotencyKey: 'release-17:strategy-4:validation-v1',
  maxAttempts: 3,
  maxDurationMs: 600_000,
});
jobs.start();
```

The executor receives `{signal, jobId, attempt, fencingToken, remainingDurationMs, checkpoint, heartbeat}`. `job.result.experimentId` contains any previous checkpoint. `checkpoint()` rejects replacing that identity on retry. A unique external job identity covers the crash window between experiment creation and checkpointing. It is the adapter's responsibility to reuse that identity rather than launch another independent model experiment.

SQLite `BEGIN IMMEDIATE` makes claims atomic across processes. Healthy leases cannot be stolen; only expired leases are recovered. Heartbeats renew leases, and every checkpoint/final write is fenced by owner, token and expiry. Cancellation or stop revokes the lease immediately. An executor that ignores abort cannot publish a late job result. The adapter must also pass the abort signal to its model/render calls; fencing a queue record cannot kill an arbitrary external service process.

Attempts, errors, backoff and elapsed active time survive restart. Crash recovery charges through the previous lease expiry, not the entire time the computer was off. Retry backoff is bounded exponential backoff. Stop/resume cannot reset attempt or duration budgets. Exhausted jobs need a new, explicitly budgeted request and idempotency key. Financial/token/trial budgets stay in the reused Lab experiment, including prior attempts; queue retries never reset them. Unknown cost/token accounting remains visible and cannot satisfy an explicit corresponding Lab budget.

`state()` returns jobs and local worker state, `get(id)` returns one persisted job, `recoverExpired()` performs lease recovery, and `close()` stops the worker and closes SQLite. A standalone process using `start()` stays alive until stop/close; a host application remains responsible for orderly shutdown.

## Versioned gate inputs

Exports use this envelope:

```ts
{
  schemaVersion: 1,
  label: 'live', // or 'historical', or 'synthetic'; never mix labels
  experiment: lab.experiment(id),
  metadata: {
    gitCommit: '40-character-commit-SHA',
    codeVersion: 'actual-working-source-content-SHA256',
    evaluator: { id: 'independent-rubric', version: 'protected-evaluator-version', rubricHash },
    cohort: { modelConfigHash, contextPolicy: 'frozen-input;learning=false', seedPolicy: 'paired-repetitions' },
    datasetReleaseId: 'immutable-release-id',
  },
}
```

Provenance is recorded when an experiment is created. Exporting an old experiment must not stamp today's code/evaluator version onto yesterday's result. `local-uncommitted` is an explicit allowed commit marker for a working copy only when `codeVersion` contains an actual source SHA-256. `gateRubricHash(dataset)` computes the shared hash over sample IDs and their complete rules/rubrics. Production provenance also hashes the protected evaluator implementation/prompt. Trials preserve actual generator and independent evaluator model evidence. Live comparisons require observed session models or an explicit frozen model configuration for both; unresolved CLI defaults do not count as a controlled experiment.

Missing provenance produces a failed report. It does not silently acquire invented metadata. Git revisions may differ between baseline and candidate, but dataset release, dataset content, scoring definition, model configuration, context policy, split, arms and repetition count must be compatible.

## Criteria graph and separate evidence

The graph checks provenance → immutable paired cohort → completed hash-verified outputs. Required critical facts/authorization rules, actual model cohort, independent judge coverage and timing/cost/token coverage are separate criteria. Quality depends on the critical rules, model cohort and independent coverage criteria. A failed prerequisite blocks dependent criteria; blocked criteria do not count as passing.

- Every expected sample × arm × repetition must exist exactly once on each side. Missing, duplicate or unexpected trials fail the cohort.
- Input snapshot data, dataset snapshot and output hashes are checked against actual content.
- Deterministic rules are recomputed from outputs. A forged stored `passed: true`, a missing result, or a critical violation fails the gate. A higher quality mean cannot conceal a factual or authorization failure.
- Every required scoring dimension must meet coverage. A duplicate, missing, out-of-range score or empty evidence does not count as a judge result. Scores are compared per paired task and dimension; improvement elsewhere cannot conceal an individual regression.
- Latency includes retried attempt duration. Missing duration is unknown rather than zero. Costs and tokens report known amounts, coverage and a nullable complete total. User preference ratings stay separate from independent quality scores.

Default policy is one or more pairs, full independent judge coverage, no per-pair quality regression, and no more than 1.25× mean latency. Default financial/token coverage thresholds are zero because local CLI models may not report them. Set a positive threshold when cost completeness is required; an unknown total never becomes a free model call.

Policy JSON can contain `minPairs`, `minJudgeCoverage`, `minCostCoverage`, `minTokenCoverage`, `maxQualityDrop`, `maxMeanDurationRatio`, `minimumScores: {rubricId: score}`, and `requireLive`. `requireLive: true` blocks historical/synthetic evidence from a model-release decision. Historical replay is useful for rule regression and rejudging existing artifacts; it cannot establish the causal effect of a candidate or a memory ablation.

## CLI and reports

```sh
node --import tsx scripts/quality-gate.ts \
  --baseline baseline.json --candidate candidate.json \
  --policy policy.json --require-live --out reports/release-17
```

The command writes `report.json`, `junit.xml` and a standalone `report.html`. The HTML escapes untrusted text and forbids scripts/network via Content Security Policy. Exit status is `0` for a passing gate, `1` for failed/blocked criteria, and `2` for invalid inputs/configuration.

Run an isolated engineering demonstration without any model calls:

```sh
node --import tsx scripts/quality-gate.ts --synthetic-fixture --out reports/synthetic-demo
```

It labels all inputs/results as synthetic and exports the corresponding fixtures. Adding `--require-live` makes this demonstration fail, by design. The demo has no real model effect or fabricated user votes.

## GitHub CI

The workflow source is `.github/workflows/quality-platform.yml`. The actual repository root is one directory above `motion-playground/`; install the workflow under the repository root's `.github/workflows/`, with the application as its `working-directory`. A workflow left inside `motion-playground/.github/` is not discovered by GitHub.

It runs deterministic Lab contracts, queue/gate adversarial tests, the application build and a visibly synthetic gate report. Pull requests receive no production model credentials and do not start paid models or publish strategies. Model quality validation remains a trusted, explicitly configured run against approved immutable data. Synthetic CI passes cannot authorize strategy adoption.

Actions are pinned to official commit SHAs, verified on 2026-11-06:

- [actions/checkout 11bd719](https://github.com/actions/checkout/commit/11bd71901bbe5b1630ceea73d27597364c9af683)
- [actions/setup-node 49933ea](https://github.com/actions/setup-node/commit/49933ea5288caeca8642d1e84afbd3f7d6820020)
- [actions/upload-artifact ea165f8](https://github.com/actions/upload-artifact/commit/ea165f8d65b6e75b540449e92b4886f43607fa02)

## Verification

`node --import tsx --test server/platform-jobs.test.ts server/quality-gates.test.ts` covers atomic duplicate claims, a real child-process `SIGKILL` and lease recovery, stale completions, abort-ignoring executors, cancellation/stop races, persistent budgets, idempotency conflicts, exponential backoff, missing/duplicate paired results, forged hard-rule passes, masked individual regressions, evaluator/model/snapshot changes, unknown costs, report escaping and CLI exit codes. These are engineering tests with isolated fixtures, not model benchmarks.
