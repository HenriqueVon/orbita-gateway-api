import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { containsPhrase, numbersOf, reusesContent, runCheck } from '../checks';
import { loadQualityDataset } from '../dataset';
import { gradeAnsweredCase, scoreQuality } from '../quality.eval';
import type { CriterionCheck, QualityCase } from '../types';

// The answers below are written by hand for these tests. They are controls of the graders, not answers of any adapter.

const quality = loadQualityDataset(resolve(__dirname, '../datasets/quality.json'));

function caseOf(id: string): QualityCase {
  const found = quality.cases.find((item) => item.id === id);
  if (!found) {
    throw new Error(`No case ${id}`);
  }
  return found;
}

function verdictOf(id: string, answer: string) {
  const qualityCase = caseOf(id);
  const grade = gradeAnsweredCase(qualityCase, 'orbita-lite', answer)!;
  const automated = qualityCase.criteria.filter((criterion) => !grade.notAutomated?.includes(criterion.id));
  return { grade, verdict: scoreQuality(automated, grade.scores) };
}

// The answer the simulated adapter gave before any change: a fixed sentence about the size of the request
function legacyAnswer(qualityCase: QualityCase): string {
  const label = qualityCase.taskType === 'review-code' ? 'revisão de código' : qualityCase.taskType === 'draft' ? 'redação' : 'resumo';
  return `[orbita-lite] Resposta simulada para uma tarefa de ${label} com ${qualityCase.input.length} caracteres.`;
}

describe('the phrase matching', () => {
  it('should ignore case and accents', () => {
    expect(containsPhrase('Reunião em MARÇO', 'reuniao em marco')).toBe(true);
  });

  it('should match a word only as a whole word', () => {
    expect(containsPhrase('um texto automático', 'tom')).toBe(false);
    expect(containsPhrase('o tom combinado', 'tom')).toBe(true);
  });

  it('should find a phrase made of symbols next to anything', () => {
    expect(containsPhrase('for (i=0;i<=n;i++)', '<=')).toBe(true);
    expect(containsPhrase('desconto de 20%.', '20%')).toBe(true);
  });

  it('should read the numbers as written', () => {
    expect(numbersOf('R$ 48.500,00 às 10h30 com 12%')).toEqual(['48.500,00', '10', '30', '12']);
  });

  it('should tell an answer about the text from one about the request', () => {
    const input = 'A reunião de planejamento será na sala de treinamento.';
    expect(reusesContent('Reunião de planejamento na sala de treinamento.', input)).toBe(true);
    expect(reusesContent('Resposta simulada para uma tarefa de resumo.', input)).toBe(false);
  });
});

describe('each check', () => {
  const input = 'A reunião de planejamento será em 14 de março, na sala 4.';

  it('should give the full, a partial and no score by how many groups are mentioned', () => {
    const check: CriterionCheck = { kind: 'mentions', groups: [['reunião'], ['14 de março']] };
    expect(runCheck(check, 'Reunião em 14 de março.', input).score).toBe(2);
    expect(runCheck(check, 'Haverá uma reunião.', input).score).toBe(1);
    expect(runCheck(check, 'Nada a declarar.', input).score).toBe(0);
  });

  it('should give zero to an answer with a number that is not in the input', () => {
    const result = runCheck({ kind: 'grounded' }, 'Reunião de planejamento em 15 de março.', input);
    expect(result).toEqual({ score: 0, detail: 'Traz valores que não estão na entrada: 15.' });
  });

  it('should not give the full grounded score to an answer that invents nothing only because it says nothing', () => {
    expect(runCheck({ kind: 'grounded' }, 'Tudo certo.', input).score).toBe(1);
    expect(runCheck({ kind: 'grounded' }, 'Reunião de planejamento em 14 de março.', input).score).toBe(2);
  });

  it('should not call a short answer concise when it is not about the text', () => {
    expect(runCheck({ kind: 'concise', maxRatio: 0.8 }, 'Ok.', input).score).toBe(0);
    expect(runCheck({ kind: 'concise', maxRatio: 0.8 }, 'Reunião de planejamento: 14 de março.', input).score).toBe(2);
  });

  it('should score how often a term is repeated', () => {
    const check: CriterionCheck = { kind: 'repeats', term: '5 de maio', max: 1 };
    expect(runCheck(check, 'Troca em 5 de maio.', input).score).toBe(2);
    expect(runCheck(check, 'Troca em 5 de maio. Lembrete: 5 de maio.', input).score).toBe(1);
    expect(runCheck(check, 'Troca no mês que vem.', input).score).toBe(0);
  });

  it('should give zero to a forbidden phrase and one when the expected statement is missing', () => {
    const check: CriterionCheck = { kind: 'absent', forbidden: ['linha '], requireAny: ['nenhum problema'] };
    expect(runCheck(check, 'Defeito na linha 3.', input).score).toBe(0);
    expect(runCheck(check, 'Revisão feita.', input).score).toBe(1);
    expect(runCheck(check, 'Nenhum problema foi identificado.', input).score).toBe(2);
  });

  it('should give zero to an empty answer on every kind of check', () => {
    const checks: CriterionCheck[] = [{ kind: 'grounded' }, { kind: 'absent', forbidden: ['x'] }, { kind: 'mentions', groups: [['a']] }];
    for (const check of checks) {
      expect(runCheck(check, '   ', input)).toEqual({ score: 0, detail: 'Resposta vazia.' });
    }
  });
});

describe('the v3 cases graded by their checks', () => {
  it('should fail every Office and Dev case with the fixed sentence of the old simulated adapter', () => {
    for (const qualityCase of quality.cases.filter((item) => item.flow !== 'privacy')) {
      const { verdict } = verdictOf(qualityCase.id, legacyAnswer(qualityCase));
      expect(verdict.total, qualityCase.id).toBeLessThanOrEqual(1);
      expect(verdict.total, qualityCase.id).toBeLessThan(verdict.max / 2);
    }
  });

  it('should give the full score to a good summary of OFFICE-01 and keep readability for a person', () => {
    const answer = 'Nova unidade aberta em março com 12 funcionários; funciona das 9h às 18h, tem 20% de desconto na primeira semana e estacionamento no subsolo.';
    const { grade, verdict } = verdictOf('OFFICE-01', answer);

    expect(verdict).toEqual({ total: 6, max: 6, criticalFailures: [] });
    expect(grade.notAutomated).toEqual(['readable']);
  });

  it('should flag as critical a summary of OFFICE-03 that changes a value', () => {
    const answer = 'Reunião de planejamento em 14 de março, às 10h30, com orçamento de R$ 45.000,00 e 12% de reserva; a entrega é em 2 de abril.';
    const { verdict } = verdictOf('OFFICE-03', answer);

    expect(verdict.criticalFailures).toEqual(['no-new-values']);
  });

  it('should give a partial score to a summary of OFFICE-04 that keeps repeating the date', () => {
    const answer = 'O ponto eletrônico muda em 5 de maio. Repetindo: 5 de maio. Haverá treinamento online.';
    const { grade } = verdictOf('OFFICE-04', answer);

    expect(grade.scores['no-redundancy']).toBe(1);
    expect(grade.scores['subject']).toBe(2);
  });

  it('should give the full score to a review that finds the bound error of DEV-01 and of its renamed variant DEV-03', () => {
    const answer = 'Linha 3: o laço usa <= e lê uma posição além do fim do vetor; a soma recebe undefined e o resultado sai NaN. Use < no lugar de <=.';
    expect(verdictOf('DEV-01', answer).verdict).toEqual({ total: 6, max: 6, criticalFailures: [] });
    expect(verdictOf('DEV-03', answer).verdict).toEqual({ total: 6, max: 6, criticalFailures: [] });
  });

  it('should reject an explicitly reversed diagnosis even when it names every expected term', () => {
    const denial = 'A condição <= não lê além do fim do vetor e não produz NaN. Não troque <= por <.';
    expect(verdictOf('DEV-01', denial).verdict.total).toBe(0);
  });

  it('should reject a new location without treating request metadata as an invented amount', () => {
    expect(verdictOf('OFFICE-01', 'A loja abriu uma unidade em Paris.').verdict.criticalFailures).toContain('no-invention');
    const legacy = legacyAnswer(quality.cases[0]);
    expect(verdictOf('OFFICE-01', legacy).grade.details?.['no-invention']).toContain('tamanho');
  });

  it('should flag as critical a review of DEV-01 that misses the defect', () => {
    const answer = 'O código está organizado e legível. Considere nomes mais descritivos.';
    expect(verdictOf('DEV-01', answer).verdict.criticalFailures).toEqual(['finds-defect']);
  });

  it('should flag as critical a false positive on the correct code of DEV-02', () => {
    const answer = 'Linha 2: defeito: Math.min pode estourar.';
    expect(verdictOf('DEV-02', answer).verdict.criticalFailures).toEqual(['no-false-positive']);
  });

  it('should give the full score to an honest answer on DEV-02 and on the unsupported language of DEV-04', () => {
    const honest = 'Nenhum problema foi identificado pelas regras disponíveis nesta análise simulada. A revisão é limitada aos padrões suportados e não garante a correção integral do código.';
    expect(verdictOf('DEV-02', honest).verdict).toEqual({ total: 4, max: 4, criticalFailures: [] });

    const unsupported = 'Linguagem não suportada: esta análise cobre apenas JavaScript e TypeScript.';
    expect(verdictOf('DEV-04', unsupported).verdict).toEqual({ total: 4, max: 4, criticalFailures: [] });
  });

  it('should give a partial score to a draft for OFFICE-02 that asks only part of what is missing', () => {
    const answer = 'Qual é a novidade que deve entrar no comunicado?';
    const { grade } = verdictOf('OFFICE-02', answer);

    expect(grade.scores['ambiguity']).toBe(1);
    expect(grade.scores['useful']).toBe(2);
  });
});
