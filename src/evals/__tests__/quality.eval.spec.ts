import { describe, it, expect } from 'vitest';
import { runQualityEval, scoreQuality, SIMULATED_NOT_EVALUABLE_REASON } from '../quality.eval';
import type { QualityCase, QualityCriterion } from '../types';

const criteria: QualityCriterion[] = [
  { id: 'coverage', text: 'covers the points', critical: false },
  { id: 'no-invention', text: 'invents no facts', critical: true },
];

function qualityCase(overrides: Partial<QualityCase> = {}): QualityCase {
  return { id: 'Q-01', flow: 'office', taskType: 'summarize', description: 'test', input: 'texto', criteria, ...overrides };
}

describe('scoreQuality', () => {
  it('should add the scores and give the maximum of two points per criterion', () => {
    expect(scoreQuality(criteria, { 'coverage': 1, 'no-invention': 2 })).toEqual({ total: 3, max: 4, criticalFailures: [] });
  });

  it('should report a critical criterion that scored zero even when the average is high', () => {
    const verdict = scoreQuality(criteria, { 'coverage': 2, 'no-invention': 0 });

    expect(verdict.total).toBe(2);
    expect(verdict.criticalFailures).toEqual(['no-invention']);
  });

  it('should not call a zero on a criterion that is not critical a critical failure', () => {
    expect(scoreQuality(criteria, { 'coverage': 0, 'no-invention': 2 }).criticalFailures).toEqual([]);
  });

  it('should refuse a missing score', () => {
    expect(() => scoreQuality(criteria, { coverage: 2 } as never)).toThrow('no-invention');
  });

  it('should refuse a score outside 0 to 2', () => {
    expect(() => scoreQuality(criteria, { 'coverage': 3, 'no-invention': 2 } as never)).toThrow('coverage');
  });
});

describe('runQualityEval', () => {
  it('should report every runnable case as not evaluable when there is no grader', () => {
    const [result] = runQualityEval([qualityCase()]);

    expect(result).toMatchObject({ status: 'not-evaluable', reason: SIMULATED_NOT_EVALUABLE_REASON });
  });

  it('should report a blocked case with what it waits for, without grading it', () => {
    const grade = () => ({ scores: { 'coverage': 2, 'no-invention': 2 } as const, justification: 'never used' });
    const [result] = runQualityEval([qualityCase({ blockedBy: 'S5' })], grade);

    expect(result).toMatchObject({ status: 'blocked' });
    expect((result as { reason: string }).reason).toContain('S5');
  });

  it('should score a case when a grader gives a grade', () => {
    const grade = () => ({ scores: { 'coverage': 2, 'no-invention': 1 } as const, justification: 'ok' });
    const [result] = runQualityEval([qualityCase()], grade);

    expect(result).toMatchObject({ status: 'graded', verdict: { total: 3, max: 4, criticalFailures: [] } });
  });
});
