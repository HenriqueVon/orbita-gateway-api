import { describe, it, expect } from 'vitest';
import { createOpenApiDocument } from '@docs/openapi/document';
import { createAiRequestSchema, MAX_INPUT_LENGTH } from '../../schemas/create-ai-request.schema';

const parse = (input: string) => createAiRequestSchema.safeParse({ teamId: 'team-1', taskType: 'summarize', input });

describe('createAiRequestSchema input', () => {
  it('should refuse an empty input with the single "required" issue', () => {
    const result = parse('');

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => [issue.code, issue.message])).toEqual([['too_small', 'Input is required']]);
  });

  it.each([
    ['spaces', '   '],
    ['tabs', '\t\t\t'],
    ['line breaks', '\n\n\r\n'],
    ['a mix of whitespace', ' \t\n \r\n  '],
    ['a no-break space', ' '],
  ])('should refuse an input made only of %s', (_name, input) => {
    const result = parse(input);

    expect(result.success).toBe(false);
    expect(result.error?.issues).toHaveLength(1);
    expect(result.error?.issues[0]).toMatchObject({ code: 'custom', path: ['input'] });
  });

  it.each([
    ['indented code', '\n  function sum(values) {\n    return values.reduce((a, b) => a + b, 0);\n  }\n'],
    ['text with spaces at the ends', '   an announcement to summarize   '],
    ['one character among whitespace', ' \n x \t '],
    ['one character', 'x'],
  ])('should accept %s and keep it exactly as it was sent', (_name, input) => {
    const result = parse(input);

    expect(result.success).toBe(true);
    expect(result.data?.input).toBe(input);
    expect(result.data?.input.length).toBe(input.length);
  });

  it('should still refuse an input above the limit with the single "too long" issue', () => {
    const result = parse('x'.repeat(MAX_INPUT_LENGTH + 1));

    expect(result.error?.issues.map((issue) => issue.code)).toEqual(['too_big']);
  });

  it('should document the input as 1 to the limit of characters with at least one that is not whitespace', () => {
    const document = createOpenApiDocument() as any;
    const input = document.components.schemas.CreateAiRequestInput.properties.input;

    expect(input).toMatchObject({ type: 'string', minLength: 1, maxLength: MAX_INPUT_LENGTH, pattern: '\\S' });
  });
});
