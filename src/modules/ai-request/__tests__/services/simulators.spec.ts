import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { ModelAdapterService } from '../../services/model-adapter.service';
import { summarize, classify, draft } from '../../services/office-simulator';

const adapters = new ModelAdapterService();

describe.each(['orbita-lite', 'orbita-pro'] as const)('%s', (name) => {
  const adapter = adapters.get(name);
  const review = (input: string) => adapter.complete({ taskType: 'review-code', input });

  it('should distinguish same-size texts, preserve amounts and keep the masked excerpt in order', async () => {
    const text = 'A feira abre às 14h. O ingresso custa R$ 23,50 para [EMAIL]. Os organizadores informaram que as portas laterais estarão disponíveis.';
    const request = { taskType: 'summarize' as const, input: text };
    const output = await adapter.complete(request);
    expect(output).toContain('14h. O ingresso custa R$ 23,50 para [EMAIL].');
    expect(await adapter.complete(request)).toBe(output);
    const changed = await adapter.complete({ ...request, input: text.replace('23,50', '31,40') });
    expect(changed).toContain('31,40');
    expect(changed).not.toContain('23,50');
    expect(output.length).toBeLessThan(text.length);
  });

  it('should distinguish the code by its content, even at the same length', async () => {
    const code = 'function total(xs: number[]) {\n let n = 0;\n for(let i=0; i<=xs.length;++i) n+=xs[i];\n return n;\n}';
    const result = await review(code);
    expect(result).toContain('Linha 3');
    expect(result).toContain('NaN');
    expect(result).toContain('Troque <= por <');
    expect(await review(code)).toBe(result);
    expect(await review(code.replace('<=', '< '))).toContain('Nenhum problema');
  });

  it.each([
    'const last = data[data.length - 1];',
    'const example = "data[data.length]"; // count / data.length',
    'for (let i=0; i<=xs.length; i++) { console.log(i); }',
    'for (let i=0; i<=xs.length; i++) { result += ys[i]; }',
    'const mean = data.length ? sum / data.length : 0;',
    'function mean(data: number[]) { if (!data.length) return 0; return sum / data.length; }',
    'data[data.length] = next;',
  ])('should avoid a false positive in %s', async (input) => {
    expect(await review(input)).toContain('Nenhum problema');
  });

  it('should locate two independent risks in a single fragment', async () => {
    const output = await review('const n = a[a.length];\nconst m = n / a.length;');
    expect(output).toContain('Linha 1');
    expect(output).toContain('Linha 2');
    expect(output).toContain('.at(-1)');
    expect(output).toContain('Infinity');
  });

  it('should handle incomplete code and unsupported syntax without pretending to review it', async () => {
    expect(await review('const value = (')).toContain('incompleto');
    expect(await review('def run():\n    pass')).toContain('não suportada');
  });

  it('should treat code only as text and handle the maximum input length', async () => {
    expect(await review('throw new Error("do not evaluate");'.padEnd(20000))).toContain('limitada');
    expect(await review('('.repeat(20000))).toContain('incompleto');
  });
});

describe('Office tasks and model detail', () => {
  it('should bound extraction, keep original order and remove repeated sentences', () => {
    const text = 'O caixa abre às 8h. '.repeat(1000);
    expect(summarize(text, true)).toBe('O caixa abre às 8h.');
    expect(summarize('x'.repeat(20000), false)).toContain('condensar');
  });

  it('should use the request when drafting and ask about missing context', () => {
    expect(draft('Prepare um comunicado: O jardim estará fechado na quinta.')).toContain('O jardim estará fechado na quinta.');
    const vague = draft('Faça como de costume e conte a novidade.');
    expect(vague).toContain('formato');
    expect(vague).toContain('Qual novidade');
    expect(vague).not.toContain('quinta');
  });

  it.each([
    ['A fatura apresenta uma cobrança indevida.', 'Reclamação'],
    ['Quando recebo a nota?', 'Dúvida'],
    ['Solicito uma cópia.', 'Solicitação'],
    ['Informamos uma mudança de horário.', 'Comunicado'],
    ['Azul e vermelho.', 'Inconclusivo'],
  ])('should classify %s', (input, category) => {
    expect(classify(input)).toContain(category);
  });

  it('should give more detail in Pro while keeping the same findings', async () => {
    const text = 'Um evento em julho. Outro em agosto. Terceiro em outubro. Último em março. Os interessados devem confirmar presença com a secretaria até o prazo final indicado pela organização.';
    expect(summarize(text, true).length).toBeGreaterThan(summarize(text, false).length);
    const request = { taskType: 'review-code' as const, input: 'const end = items[items.length];' };
    const basic = await adapters.get('orbita-lite').complete(request);
    const full = await adapters.get('orbita-pro').complete(request);
    expect(full.length).toBeGreaterThan(basic.length);
    expect(full).toContain(basic.split('\n')[0]);
  });
});
