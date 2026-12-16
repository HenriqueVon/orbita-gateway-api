// All excerpts come from the masked request. Preserve the original spelling and
// number formatting in the output, using normalized words only to rank sentences.
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const stopWords = new Set(['para', 'como', 'mais', 'pela', 'pelo', 'essa', 'este', 'sera', 'sobre', 'esta', 'tambem', 'with', 'from', 'that', 'will']);

function termsOf(text: string): string[] {
  const words = normalize(text).match(/[a-z]{4,}|\d+(?:[.,]\d+)*/g) ?? [];
  return [...new Set(words.filter((word) => !stopWords.has(word)))];
}

const sentences = new Intl.Segmenter('pt-BR', { granularity: 'sentence' });

export function summarize(input: string, detailed: boolean): string {
  const chunks = Array.from(sentences.segment(input), ({ segment }) => segment.trim()).filter(Boolean);
  const limit = Math.min(detailed ? 950 : 540, Math.floor(input.trim().length * 0.8));
  const frequency = new Map<string, number>();
  const seen = new Set<string>();
  const candidates = [];

  for (const [index, text] of chunks.entries()) {
    const key = normalize(text).replace(/\s+/g, ' ');
    if (seen.has(key) || text.length > limit) continue;
    seen.add(key);
    const terms = termsOf(text);
    if (!terms.length) continue;
    for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    candidates.push({ text, terms, index });
  }

  const ranked = candidates.map((item) => {
    const shared = item.terms.reduce((sum, term) => sum + Math.min(2, frequency.get(term)! - 1), 0);
    const financial = /(?:\p{Sc}\s*\d|\d\s*%)/u.test(item.text);
    const score = (financial ? 2 : 0) + (item.index === 0 ? 5 : 0) + (/\d/.test(item.text) ? 3 : 0)
      + (shared / item.terms.length) + 1 / (1 + item.index);
    return { ...item, score };
  }).sort((a, b) => b.score - a.score || a.index - b.index);

  const selected: typeof ranked = [];
  let size = 0;
  for (const item of ranked) {
    if (size + item.text.length > limit) continue;
    const redundant = selected.some(({ terms }) => {
      const common = item.terms.filter((word) => terms.includes(word)).length;
      const overlap = common / Math.min(terms.length, item.terms.length);
      const sameNumber = item.terms.some((word) => /^\d/.test(word) && terms.includes(word));
      return common >= 2 && (overlap >= 0.6 || (common >= 3 && sameNumber && overlap >= 0.5));
    });
    if (redundant) continue;
    selected.push(item);
    size += item.text.length + 1;
    if (selected.length >= (detailed ? 5 : 3)) break;
  }
  if (!selected.length) {
    return 'Não consegui condensar o trecho em frases completas. Envie um texto com duas ou mais frases sobre o assunto.';
  }
  return selected.sort((a, b) => a.index - b.index).map(({ text }) => text).join(' ');
}

export function draft(input: string): string {
  const text = normalize(input);
  const pending: string[] = [];
  if (/\b(jeito de sempre|como de costume|formato habitual)\b/.test(text)) pending.push('Qual formato devo seguir?');
  if (/\btom\b.*\b(combinamos|combinado|habitual)\b/.test(text)) pending.push('Qual é o tom do comunicado?');
  if (/\b(a novidade|o assunto de sempre|o que combinamos)\b/.test(text) || termsOf(input).length < 2) {
    pending.push('Qual novidade ou informação precisa ser comunicada?');
  }
  if (pending.length) return ['Antes de redigir, preciso confirmar alguns pontos.', ...pending].join('\n');

  const body = input.trim().replace(/^(?:redija|escreva|prepare)\s+(?:um[a]?\s+)?(?:comunicado|mensagem|e-mail)\s*(?:sobre|informando que|:)\s*/i, '');
  if (!body || /^(redija|escreva|prepare)\b/.test(normalize(body))) {
    return 'Qual é o assunto do comunicado? Informe os fatos que devem aparecer na mensagem.';
  }
  if (body.length > 1400) return 'O texto é longo para este rascunho. Quais informações devem entrar no comunicado?';
  return `Olá, pessoal!\n\n${body[0].toUpperCase()}${body.slice(1)}${/[.!?]$/.test(body) ? '' : '.'}\n\nAtenciosamente,\n[Assinatura a preencher]`;
}

const categories = [
  { label: 'Reclamação', pattern: /\b(atraso|atrasad[oa]|duplicidade|indevid[oa]|reclamacao|insatisfeit[oa]|defeito|falha)\b/ },
  { label: 'Dúvida', pattern: /\b(quando|como|onde|duvida|qual|quanto)\b|\?/ },
  { label: 'Solicitação', pattern: /\b(solicito|solicitacao|preciso|pedido|favor|gostaria)\b/ },
  { label: 'Comunicado', pattern: /\b(comunicado|informamos|aviso|reuniao|manutencao|treinamento)\b/ },
];

export function classify(input: string): string {
  const text = normalize(input);
  for (const { label, pattern } of categories) {
    const match = pattern.exec(text);
    if (match) return `${label}. O trecho contém o indicador “${match[0]}”.`;
  }
  return 'Inconclusivo. Faltam indicadores de reclamação, dúvida, solicitação ou comunicado.';
}
