import type { QualityCase, QualityCriterion } from './types';

export type CriterionScore = 0 | 1 | 2;

// A grade of one answer: a score per criterion and why. It comes from a person or from a grader, never from this file.
export type QualityGrade = { scores: Record<string, CriterionScore>, justification: string };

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

// Why no case is graded today: the simulated adapter is given the type and the size of the request, never its content,
// and answers with a fixed sentence. An answer that cannot depend on the input has no quality to score.
export const SIMULATED_NOT_EVALUABLE_REASON =
  'O adapter simulado não recebe o conteúdo do pedido e responde sempre com a mesma frase: não há resposta a pontuar.';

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

// Runs the quality cases. `grade` is the seam for a real provider and its grader: it returns the grade of a case, or
// null when the case cannot be graded. With no grader, as today, every case that can run is reported as not evaluable.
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

    return { case: qualityCase, status: 'graded', grade: given, verdict: scoreQuality(qualityCase.criteria, given.scores) };
  });
}
