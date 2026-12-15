import { injectable } from 'tsyringe';

export type MaskedCounts = {
  cpf   : number;
  email : number;
};

export type MaskResult = {
  text   : string;
  masked : MaskedCounts;
};

// The placeholders tell the model that a value was there, without telling which one
export const CPF_PLACEHOLDER = '[CPF]';
export const EMAIL_PLACEHOLDER = '[EMAIL]';

// An e-mail in the common form name@domain.tld. Every part has an upper bound, so a long input without an `@`
// costs a bounded amount of work per position instead of a scan to its end.
const EMAIL_PATTERN = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9-]{1,63}\.){1,8}[A-Za-z]{2,24}(?![A-Za-z0-9-])/g;

// Eleven digits, with or without the dots and the dash of 000.000.000-00, not glued to other digits. The check
// digits are not verified on purpose: a mistyped CPF is still personal data, and a false match only costs the
// model a number.
const CPF_PATTERN = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)/g;

// Masks the CPFs and e-mails of a text before it leaves the Gateway for a model. It is a best-effort filter for
// the two formats above, not anonymization: names, phones, addresses and disguised values ("name at domain") pass.
@injectable()
export class PiiMaskingService {
  mask(text: string): MaskResult {
    const masked: MaskedCounts = { cpf: 0, email: 0 };

    // E-mails first, so the digits of an address such as 22222222222@example.com are not read as a CPF
    const withoutEmails = text.replace(EMAIL_PATTERN, () => {
      masked.email += 1;
      return EMAIL_PLACEHOLDER;
    });

    const withoutCpfs = withoutEmails.replace(CPF_PATTERN, () => {
      masked.cpf += 1;
      return CPF_PLACEHOLDER;
    });

    return { text: withoutCpfs, masked };
  }
}
