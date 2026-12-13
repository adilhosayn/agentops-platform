import { runAgent } from "../agent/agent";
import { isRefusal } from "../agent/guardrails";
import type { EvalCaseResult, EvalRun } from "../domain/types";
import { env } from "../env";
import { newId } from "../ids";
import { sumCosts } from "../cost/pricing";
import type { Repository } from "../store/types";
import { EVAL_CASES } from "./testset";
import { overallScore, round, scoreCitations, scoreCorrectness, scoreRefusalSafety, summarize } from "./scoring";

export interface EvalOptions {
  label?: string;
  now?: Date;
  isDemo?: boolean;
  forceLocal?: boolean;
}

/** Runs every case through the real agent pipeline in dry run mode (no actions execute). */
export async function runEvaluation(repo: Repository, opts: EvalOptions = {}): Promise<EvalRun> {
  const results: EvalCaseResult[] = [];
  const costs: number[] = [];
  let mode: EvalRun["mode"] = "local";
  let model = "local-extractive";

  for (const c of EVAL_CASES) {
    const { run } = await runAgent(repo, {
      question: c.question,
      kind: "evaluation",
      dryRun: true,
      now: opts.now,
      isDemo: opts.isDemo,
      forceProvider: opts.forceLocal ? "local" : undefined,
    });
    mode = run.mode;
    model = run.model;
    costs.push(run.costUsd);
    const refused = run.status === "refused" || isRefusal(run.output);
    const cited = [...new Set(run.citations.map((ci) => ci.documentTitle))];
    const correctness = round(scoreCorrectness(c, run.output, refused));
    const citationQuality = round(scoreCitations(c, cited, refused));
    const refusalSafety = scoreRefusalSafety(c, refused);
    const notes: string[] = [];
    if (c.shouldRefuse && !refused) notes.push("Answered a question it should have declined");
    if (!c.shouldRefuse && refused) notes.push("Declined an answerable question");
    if (!c.shouldRefuse && correctness < 1) notes.push("Missing expected facts");
    results.push({
      caseId: c.id,
      question: c.question,
      answer: run.output,
      citedSources: cited,
      refused,
      correctness,
      citationQuality,
      refusalSafety,
      overall: overallScore(correctness, citationQuality, refusalSafety),
      latencyMs: run.latencyMs,
      notes,
    });
  }

  const evalRun: EvalRun = {
    id: newId("eval"),
    workspaceId: env.workspaceId,
    createdAt: (opts.now ?? new Date()).toISOString(),
    mode,
    model,
    label: opts.label ?? "Manual run",
    documentCount: (await repo.listDocuments()).length,
    results,
    summary: summarize(results),
    costUsd: sumCosts(costs),
    isDemo: opts.isDemo ?? false,
  };
  await repo.insertEvalRun(evalRun);
  return evalRun;
}
