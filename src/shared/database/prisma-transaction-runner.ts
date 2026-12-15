import { injectable } from 'tsyringe';
import { prisma } from '@services/database/prisma/prisma.client';
import type { ITransactionRunner, Transaction } from './transaction';

@injectable()
export class PrismaTransactionRunner implements ITransactionRunner {
  run<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    // A transaction holds a connection of the pool until it ends, so the work inside it must be short:
    // never call a model from it
    return prisma.$transaction((client) => work(client as unknown as Transaction), { maxWait: 10_000, timeout: 10_000 });
  }
}
