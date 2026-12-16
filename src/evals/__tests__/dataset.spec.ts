import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TASK_TYPES } from '@modules/ai-request/models';
import { loadQualityDataset, loadRoutingDataset, parseQualityDataset, parseRoutingDataset } from '../dataset';

const routingCase = {
  id            : 'R-01', taskType      : 'classify', group         : 'typical', description   : 'd', input         : 'texto',
  expectedModel : 'orbita-lite', rationale     : 'r',
};

describe('the datasets of the repository', () => {
  const routing = loadRoutingDataset(resolve(__dirname, '../datasets/routing.json'));
  const quality = loadQualityDataset(resolve(__dirname, '../datasets/quality.json'));

  it('should have routing cases for every kind of task, and the boundary of the size and of the threshold', () => {
    for (const taskType of TASK_TYPES) {
      expect(routing.cases.some((item) => item.taskType === taskType)).toBe(true);
    }
    expect(routing.cases.some((item) => item.group === 'boundary')).toBe(true);
  });

  it('should have a routing case where the content matters and one where the size misleads', () => {
    expect(routing.cases.some((item) => item.group === 'content-matters')).toBe(true);
    expect(routing.cases.some((item) => item.group === 'size-misleads')).toBe(true);
  });

  it('should have the quality cases of EVALS.md', () => {
    expect(quality.cases.map((item) => item.id)).toEqual([
      'OFFICE-01', 'OFFICE-02', 'OFFICE-03', 'OFFICE-04', 'DEV-01', 'DEV-02', 'DEV-03', 'DEV-04', 'PRIV-01', 'PRIV-02',
    ]);
  });

  it('should run the privacy cases, each with its sensitive values and a critical criterion', () => {
    const privacy = quality.cases.filter((item) => item.flow === 'privacy');

    expect(privacy).toHaveLength(2);
    for (const item of privacy) {
      expect(item.blockedBy).toBeUndefined();
      expect(item.sensitiveValues?.length).toBeGreaterThan(0);
      expect(item.criteria.every((criterion) => criterion.critical)).toBe(true);
    }
  });

  it('should give every Office and Dev case at least one criterion checked without a person', () => {
    for (const item of quality.cases.filter((qualityCase) => qualityCase.flow !== 'privacy')) {
      expect(item.criteria.some((criterion) => criterion.check), item.id).toBe(true);
    }
  });

  it('should keep the product code apart from the evals: no module reads a dataset, a case id or a grader', () => {
    const files = readdirSync(resolve(__dirname, '../../modules'), { recursive: true, encoding: 'utf-8' })
      .filter((file) => file.endsWith('.ts') && !file.includes('__tests__'));
    const ids = quality.cases.map((item) => item.id);

    for (const file of files) {
      const source = readFileSync(resolve(__dirname, '../../modules', file), 'utf-8');
      expect(source, file).not.toMatch(/evals|quality\.json|routing\.json/);
      for (const id of ids) {
        expect(source, file).not.toContain(id);
      }
    }
  });

  it('should have a critical criterion in every quality case, for factual correctness', () => {
    for (const item of quality.cases) {
      expect(item.criteria.some((criterion) => criterion.critical)).toBe(true);
    }
  });

  it('should use only synthetic data: example.com e-mails and CPFs made of one repeated digit', () => {
    const text = JSON.stringify([routing, quality]);

    expect(text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g)?.every((email) => email.endsWith('@example.com'))).toBe(true);
    expect(text.match(/\d{3}\.\d{3}\.\d{3}-\d{2}/g)?.every((cpf) => cpf === '000.000.000-00')).toBe(true);
    expect(text.match(/(?<!\d)\d{11}(?!\d)/g)?.every((cpf) => /^(\d)\1{10}$/.test(cpf))).toBe(true);
  });
});

describe('the validation of a dataset', () => {
  it('should refuse a repeated case id', () => {
    expect(() => parseRoutingDataset({ version: '1', cases: [routingCase, routingCase] })).toThrow('R-01');
  });

  it('should refuse a case with both input and inputLength, and a case with neither', () => {
    expect(() => parseRoutingDataset({ version: '1', cases: [{ ...routingCase, inputLength: 10 }] })).toThrow();
    expect(() => parseRoutingDataset({ version: '1', cases: [{ ...routingCase, input: undefined }] })).toThrow();
  });

  it('should refuse a model that does not exist', () => {
    expect(() => parseRoutingDataset({ version: '1', cases: [{ ...routingCase, expectedModel: 'gpt' }] })).toThrow();
  });

  it('should refuse a repeated criterion id in a quality case', () => {
    const criterion = { id: 'c', text: 't', critical: false };
    const item = { id: 'Q-1', flow: 'office', taskType: 'summarize', description: 'd', input: 'i', criteria: [criterion, criterion] };

    expect(() => parseQualityDataset({ version: '1', cases: [item] })).toThrow('Q-1');
  });

  describe('a privacy case', () => {
    const criterion = { id: 'masked', text: 't', critical: true };
    const privacy = { id: 'P-1', flow: 'privacy', taskType: 'summarize', description: 'd', input: 'CPF 000.000.000-00', sensitiveValues: ['000.000.000-00'], criteria: [criterion] };

    it('should accept one with its values in its input and a single criterion', () => {
      expect(() => parseQualityDataset({ version: '1', cases: [privacy] })).not.toThrow();
    });

    it('should refuse one without sensitive values, unless it is blocked', () => {
      expect(() => parseQualityDataset({ version: '1', cases: [{ ...privacy, sensitiveValues: undefined }] })).toThrow('P-1');
      expect(() => parseQualityDataset({ version: '1', cases: [{ ...privacy, sensitiveValues: undefined, blockedBy: 'x' }] })).not.toThrow();
    });

    it('should refuse a sensitive value that is not in the input, which would always pass', () => {
      expect(() => parseQualityDataset({ version: '1', cases: [{ ...privacy, sensitiveValues: ['11111111111'] }] })).toThrow('not in its input');
    });

    it('should refuse more than one criterion, since the check gives one score', () => {
      expect(() => parseQualityDataset({ version: '1', cases: [{ ...privacy, criteria: [criterion, { ...criterion, id: 'other' }] }] })).toThrow('P-1');
    });
  });
});
