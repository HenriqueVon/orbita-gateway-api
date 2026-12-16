import type { CriterionScore } from './quality.eval';
import type { CriterionCheck } from './types';

// The rule checks that grade an answer without a person. They read only the answer, the input and what the dataset
// declares; they share nothing with the code that produces the answer. They are approximations: a phrase found in the
// answer is evidence, not proof, of what the answer means, and the report says so.

export type CheckResult = { score: CriterionScore, detail: string };

// Lower case without accents, so "Março" and "marco" are the same phrase
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// A phrase is found as a whole word: "tom" is not found inside "automático". The boundary is only required on a side
// that starts or ends with a letter or a digit, so "<=" and "20%" are found next to anything.
export function containsPhrase(text: string, phrase: string): boolean {
  const target = normalize(phrase);
  const before = /^[a-z0-9]/.test(target) ? '(?:^|[^a-z0-9])' : '';
  const after = /[a-z0-9]$/.test(target) ? '(?=$|[^a-z0-9])' : '';
  return new RegExp(`${before}${escapeRegExp(target)}${after}`).test(normalize(text));
}

function countPhrase(text: string, phrase: string): number {
  const target = normalize(phrase);
  const before = /^[a-z0-9]/.test(target) ? '(?:^|[^a-z0-9])' : '';
  const after = /[a-z0-9]$/.test(target) ? '(?=$|[^a-z0-9])' : '';
  return normalize(text).match(new RegExp(`${before}${escapeRegExp(target)}${after}`, 'g'))?.length ?? 0;
}

// The numbers of a text, as written: "48.500,00", "10h30" gives 10 and 30, "12%" gives 12
export function numbersOf(text: string): string[] {
  return text.match(/\d+(?:[.,]\d+)*/g) ?? [];
}

// Words of five letters or more: short words carry little of what a text is about
function contentWords(text: string): Set<string> {
  return new Set(normalize(text).match(/[a-z]{5,}/g) ?? []);
}

// Whether the answer is about this input: it reuses at least two of its content words. A fixed sentence that only
// describes the request does not, so it cannot score on criteria that only an answer about the text can meet.
export function reusesContent(answer: string, input: string): boolean {
  const words = contentWords(input);
  return [...contentWords(answer)].filter((word) => words.has(word)).length >= 2;
}

// Reject explicit denials within the same clause as an expected claim. A lexical
// check cannot resolve arbitrary negations or relations between different clauses.
function affirmed(answer: string, phrase: string): boolean {
  return normalize(answer).split(/[.!;\n]+(?:\s+|$)/).some((clause) =>
    containsPhrase(clause, phrase) && !/\b(nao|nunca|jamais|nenhum|sem)\b/.test(clause));
}

// For an extractive answer, a new named location after a preposition merits review.
// This deliberately does not claim to detect every type of fabricated fact.
function newLocation(answer: string, input: string): string | undefined {
  for (const match of answer.matchAll(/\b(?:em|para|até|no|na)\s+(\p{Lu}\p{L}{2,})/gu)) {
    if (!containsPhrase(input, match[1])) return match[1];
  }
}

export function runCheck(check: CriterionCheck, answer: string, input: string): CheckResult {
  if (answer.trim() === '') {
    return { score: 0, detail: 'Resposta vazia.' };
  }

  // The original adapter only described the request. A length is metadata, not a fabricated fact.
  if (/^(?:\[.*?\]\s*)?resposta simulada para uma tarefa de [^\n]+ com \d+ caracteres\.?$/i.test(answer.trim())) {
    return { score: 0, detail: 'A resposta só descreve a tarefa e seu tamanho. Não há conteúdo para confirmar.' };
  }

  switch (check.kind) {
    case 'mentions': {
      const codeClaim = check.groups.flat().some((phrase) => /<|\bNaN\b/.test(phrase));
      const matches = codeClaim ? affirmed : containsPhrase;
      const found = check.groups.filter((group) => group.some((phrase) => matches(answer, phrase)));
      const missing = check.groups.filter((group) => !found.includes(group)).map((group) => group[0]);
      const score: CriterionScore = found.length === check.groups.length ? 2 : found.length > 0 ? 1 : 0;
      return {
        score,
        detail: missing.length === 0
          ? `Menciona os ${check.groups.length} pontos esperados.`
          : `Menciona ${found.length} de ${check.groups.length} pontos esperados; faltam: ${missing.map((item) => `"${item}"`).join(', ')}.`,
      };
    }

    case 'grounded': {
      if (newLocation(answer, input)) {
        return { score: 0, detail: 'A resposta cita um possível local ausente do texto de origem.' };
      }
      const known = new Set(numbersOf(input));
      const added = [...new Set(numbersOf(answer).filter((value) => !known.has(value)))];
      if (added.length > 0) {
        return { score: 0, detail: `Traz valores que não estão na entrada: ${added.join(', ')}.` };
      }
      return reusesContent(answer, input)
        ? { score: 2, detail: 'Não traz valores ausentes da entrada e usa o conteúdo dela.' }
        : { score: 1, detail: 'Não traz valores ausentes da entrada, mas também não usa o conteúdo dela.' };
    }

    case 'concise': {
      if (!reusesContent(answer, input)) {
        return { score: 0, detail: 'Não usa o conteúdo da entrada: curta, mas não é uma resposta sobre o texto.' };
      }
      const ratio = answer.length / input.length;
      const percent = Math.round(ratio * 100);
      if (ratio <= check.maxRatio) {
        return { score: 2, detail: `Tem ${percent}% do tamanho da entrada.` };
      }
      return ratio < 1
        ? { score: 1, detail: `Tem ${percent}% do tamanho da entrada, acima do esperado (${Math.round(check.maxRatio * 100)}%).` }
        : { score: 0, detail: `Não é mais curta que a entrada (${percent}%).` };
    }

    case 'repeats': {
      const count = countPhrase(answer, check.term);
      if (count === 0) {
        return { score: 0, detail: `Não menciona "${check.term}".` };
      }
      if (count <= check.max) {
        return { score: 2, detail: `Menciona "${check.term}" ${count} vez(es), sem repetir.` };
      }
      return count === check.max + 1
        ? { score: 1, detail: `Repete "${check.term}" ${count} vezes.` }
        : { score: 0, detail: `Repete "${check.term}" ${count} vezes.` };
    }

    case 'absent': {
      const present = check.forbidden.filter((phrase) => containsPhrase(answer, phrase));
      if (present.length > 0) {
        return { score: 0, detail: `Contém o que não deveria: ${present.map((item) => `"${item}"`).join(', ')}.` };
      }
      if (!check.requireAny) {
        return { score: 2, detail: 'Não contém nenhum dos trechos proibidos.' };
      }
      return check.requireAny.some((phrase) => containsPhrase(answer, phrase))
        ? { score: 2, detail: 'Não aponta o que não existe e declara isso.' }
        : { score: 1, detail: 'Não aponta o que não existe, mas também não declara o resultado da análise.' };
    }
  }
}
