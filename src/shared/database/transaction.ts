import type { Prisma } from '@prisma/client';
import { prisma } from '@services/database/prisma/prisma.client';

declare const transactionBrand: unique symbol;

// An open database transaction. A use case only carries it from the runner to the repositories that take
// part in it; the repositories are the only code that uses it as a database client (see asClient).
export type Transaction = { readonly [transactionBrand]: true };

export const TRANSACTION_RUNNER = 'TransactionRunner' as const;

export interface ITransactionRunner {
  // Runs the work in one transaction: it commits when the work returns and rolls back when it throws
  run<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;
}

// The client a repository uses: the transaction it was given, or the shared client
export function asClient(tx?: Transaction): Prisma.TransactionClient {
  return (tx as unknown as Prisma.TransactionClient | undefined) ?? prisma;
}
