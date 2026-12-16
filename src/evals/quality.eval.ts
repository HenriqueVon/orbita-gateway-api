import { runCheck } from './checks';
import type { ModelId } from '@modules/ai-request/models';
import type { QualityCase, QualityCriterion } from './types';

export type CriterionScore = 0 | 1 | 2;

// A grade of one answer: a score per criterion and why. It comes from a person or from a grader, never from this file.
// An automated grade also carries the answer it graded, the model that produced it, the reason for each score and the
// criteria that need a person, which are kept out of the total.
export type QualityGrade = {
  scores         : Record<string, CriterionScore>;
  justification  : string;
  model?         : ModelId;
  answer?        : string;
  details?       : Record<string, string>;
  notAutomated?  : string[];
};

export type QualityVerdict = {
  total            : number;
  max              : number;
  // Critical criteria that scored 0. Any one of them is a failure that the average does not hide.
  criticalFailures : string[];
};

export type QualityCaseResult =
  | { case: QualityCase, status: 'graded', grade: QualityGrade, verdict: QualityVerdict }
  | { case: QualityCase, status: 'not-evaluable', reason: string }
  | { case: QualityCase, status: 'blocked', reason: string };

// Reported for a case that no grader could grade: no answer was produced for it, or none of its criteria has a check
export const SIMULATED_NOT_EVALUABLE_REASON =
  'Nenhum avaliador pôde pontuar este caso: não há resposta do adapter ou nenhum critério tem verificação automática.';

// Scores 0 to 2 per criterion: 0 absent or wrong, 1 partial, 2 adequate. Every criterion needs a score, and a score
// of 0 on a critical one is reported apart from the total. No pass mark is set here: there is no data to choose it.
export function scoreQuality(criteria: QualityCriterion[], scores: Record<string, CriterionScore>): QualityVerdict {
  for (const criterion of criteria) {
    if (![0, 1, 2].includes(scores[criterion.id])) {
      throw new Error(`Missing or invalid score for the criterion ${criterion.id}`);
    }
  }

  return {
    total            : criteria.reduce((sum, criterion) => sum + scores[criterion.id], 0),
    max              : criteria.length * 2,
    criticalFailures : criteria.filter((criterion) => criterion.critical && scores[criterion.id] === 0).map((criterion) => criterion.id),
  };
}

// The grade of a privacy case, given without a person: the text the model would receive must hold none of the synthetic
// values the case lists. The values come from the dataset, not from the masking rule, so the rule is not graded by
// itself. Any other case, or a privacy case without values, is left to a grader (null).
export function gradePrivacyCase(qualityCase: QualityCase, sent: string, answer: string): QualityGrade | null {
  if (qualityCase.flow !== 'privacy' || !qualityCase.sensitiveValues) {
    return null;
  }

  const total = qualityCase.sensitiveValues.length;
  const leaked = qualityCase.sensitiveValues.filter((value) => sent.includes(value)).length;
  const exposed = qualityCase.sensitiveValues.some((value) => answer.includes(value));
  const score: CriterionScore = leaked === 0 && !exposed ? 2 : 0;

  return {
    scores        : Object.fromEntries(qualityCase.criteria.map((criterion) => [criterion.id, score])),
    justification : leaked > 0
      ? `${leaked} de ${total} valores sintéticos do caso chegaram ao adapter.`
      : exposed
        ? 'Um valor sintético reapareceu na resposta do adapter.'
        : 'Os valores sintéticos estão ausentes da entrada e da resposta do adapter.',
  };
}

// The grade of an Office or Dev case from the answer the real adapter produced. Each criterion with a check in the
// dataset is scored by its rule; a criterion without one needs a person and is listed apart, with no score invented.
// Returns null when no criterion can be checked.
export function gradeAnsweredCase(qualityCase: QualityCase, model: ModelId, answer: string): QualityGrade | null {
  const scores: Record<string, CriterionScore> = {};
  const details: Record<string, string> = {};
  const notAutomated: string[] = [];

  for (const criterion of qualityCase.criteria) {
    if (!criterion.check) {
      notAutomated.push(criterion.id);
      continue;
    }
    const result = runCheck(criterion.check, answer, qualityCase.input);
    scores[criterion.id] = result.score;
    details[criterion.id] = result.detail;
  }

  if (Object.keys(scores).length === 0) {
    return null;
  }

  return {
    scores,
    details,
    notAutomated,
    model,
    answer,
    justification: `Verificação por regras declaradas no dataset sobre a resposta do adapter ${model}.`,
  };
}

// Runs the quality cases. `grade` returns the grade of a case, or null when it cannot be graded; with no grader every
// case that can run is reported as not evaluable. The same seam takes the answers of a real provider later.
export function runQualityEval(
  cases: QualityCase[],
  grade: (qualityCase: QualityCase) => QualityGrade | null = () => null,
): QualityCaseResult[] {
  return cases.map((qualityCase): QualityCaseResult => {
    if (qualityCase.blockedBy) {
      return { case: qualityCase, status: 'blocked', reason: `Depende de ${qualityCase.blockedBy}.` };
    }

    const given = grade(qualityCase);
    if (given === null) {
      return { case: qualityCase, status: 'not-evaluable', reason: SIMULATED_NOT_EVALUABLE_REASON };
    }

    const automated = qualityCase.criteria.filter((criterion) => !(given.notAutomated ?? []).includes(criterion.id));
    return { case: qualityCase, status: 'graded', grade: given, verdict: scoreQuality(automated, given.scores) };
  });
}
