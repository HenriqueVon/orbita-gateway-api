import { describe, it, expect } from 'vitest';
import { PiiMaskingService } from '@modules/ai-request/services/pii-masking.service';
import { gradePrivacyCase, runQualityEval, scoreQuality, SIMULATED_NOT_EVALUABLE_REASON } from '../quality.eval';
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

describe('gradePrivacyCase', () => {
  const masking = new PiiMaskingService();
  const mask = (text: string) => masking.mask(text).text;
  const privacyCase = qualityCase({
    id              : 'P-1',
    flow            : 'privacy',
    input           : 'Cliente pessoa.exemplo@example.com, CPF 000.000.000-00.',
    sensitiveValues : ['pessoa.exemplo@example.com', '000.000.000-00'],
    criteria        : [{ id: 'masked', text: 'no value reaches the model', critical: true }],
  });

  it('should give the full score when no listed value reaches the model', () => {
    const [result] = runQualityEval([privacyCase], (item) => gradePrivacyCase(item, mask(item.input), 'Resposta'));

    expect(result).toMatchObject({ status: 'graded', verdict: { total: 2, max: 2, criticalFailures: [] } });
  });

  it('should fail critically when a listed value reaches the model, and count the leaks without printing them', () => {
    const grade = gradePrivacyCase(privacyCase, privacyCase.input, 'Resposta')!;

    expect(grade.scores).toEqual({ masked: 0 });
    expect(grade.justification).toBe('2 de 2 valores sintéticos do caso chegaram ao adapter.');
    expect(grade.justification).not.toContain('000.000.000-00');
    expect(scoreQuality(privacyCase.criteria, grade.scores).criticalFailures).toEqual(['masked']);
  });

  it('should fail when a masked value reappears only in the answer', () => {
    const grade = gradePrivacyCase(privacyCase, mask(privacyCase.input), privacyCase.input)!;
    expect(grade.scores).toEqual({ masked: 0 });
    expect(JSON.stringify(grade)).not.toContain('example.com');
  });

  it('should leave the Office and Dev cases to a grader', () => {
    expect(gradePrivacyCase(qualityCase(), '', '')).toBeNull();
  });
});
