import { describe, it, expect } from 'vitest';
import { PiiMaskingService } from '../../services/pii-masking.service';

// Every value here is synthetic: example.com addresses and CPFs made of one repeated digit
describe('PiiMaskingService', () => {
  const sut = new PiiMaskingService();

  it.each([
    ['000.000.000-00'],
    ['00000000000'],
    ['222.222.222-22'],
    ['22222222222'],
    ['222222222-22'],
    ['222.222.22222'],
  ])('should mask the CPF %s', (cpf) => {
    expect(sut.mask(`CPF ${cpf}, pedido de segunda via.`)).toEqual({
      text   : 'CPF [CPF], pedido de segunda via.',
      masked : { cpf: 1, email: 0 },
    });
  });

  it('should mask a CPF whose check digits are wrong, since a mistyped CPF is still personal data', () => {
    expect(sut.mask('11111111112').text).toBe('[CPF]');
  });

  it.each([
    ['pessoa.exemplo@example.com'],
    ['a@example.co'],
    ['nome+filtro@sub.example.com.br'],
    ['PESSOA_2@EXAMPLE.ORG'],
  ])('should mask the e-mail %s', (email) => {
    expect(sut.mask(`Contato: ${email}.`)).toEqual({
      text   : 'Contato: [EMAIL].',
      masked : { cpf: 0, email: 1 },
    });
  });

  it('should mask an e-mail made of eleven digits as an e-mail, not as a CPF', () => {
    expect(sut.mask('22222222222@example.com')).toEqual({ text: '[EMAIL]', masked: { cpf: 0, email: 1 } });
  });

  it('should count every value of a text with several', () => {
    const input = 'Cliente pessoa.exemplo@example.com, CPF 000.000.000-00, e cópia para outra.pessoa@example.com (CPF 11111111111).';

    expect(sut.mask(input)).toEqual({
      text   : 'Cliente [EMAIL], CPF [CPF], e cópia para [EMAIL] (CPF [CPF]).',
      masked : { cpf: 2, email: 2 },
    });
  });

  it.each([
    ['ten digits', 'Pedido 1234567890 aberto.'],
    ['twelve digits', 'Protocolo 123456789012 aberto.'],
    ['a date', 'Vence em 14/12/2026.'],
    ['an amount in reais', 'Valor de R$ 123.456.789,01 no contrato.'],
    ['a CNPJ', 'CNPJ 00.000.000/0000-00 da empresa.'],
    ['an at sign without a domain', 'Revisar o bloco @Injectable() do serviço.'],
    ['a domain without a name', 'Acesse example.com para detalhes.'],
  ])('should leave %s alone', (_label, input) => {
    expect(sut.mask(input)).toEqual({ text: input, masked: { cpf: 0, email: 0 } });
  });

  it('should leave a text without personal data unchanged', () => {
    const input = 'Resumo da reunião: o time decidiu adiar o lançamento para a próxima sprint.';

    expect(sut.mask(input)).toEqual({ text: input, masked: { cpf: 0, email: 0 } });
  });

  // Documented limits: these pass unmasked, and the documentation says so
  it.each([
    ['an e-mail written in words', 'pessoa arroba example ponto com'],
    ['a CPF split by spaces', '000 000 000 00'],
  ])('should not catch %s, a documented limit', (_label, input) => {
    expect(sut.mask(input).masked).toEqual({ cpf: 0, email: 0 });
  });

  it('should take little time on the largest input without an @, so a request cannot stall the Gateway', () => {
    const input = 'a.'.repeat(10_000);
    const started = performance.now();

    sut.mask(input);

    expect(performance.now() - started).toBeLessThan(500);
  });
});
