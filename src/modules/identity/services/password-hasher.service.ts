import { injectable } from 'tsyringe';
import { Algorithm, hash, verify, type Options } from '@node-rs/argon2';

// Argon2id with the OWASP minimum parameters. Hashes are stored in the encoded format
// ($argon2id$v=19$m=...,t=...,p=...$salt$hash), so these values can be raised later and the existing
// hashes still verify.
const ARGON2_OPTIONS: Options = {
  algorithm   : Algorithm.Argon2id,
  memoryCost  : 19456, // KiB (19 MiB)
  timeCost    : 2,
  parallelism : 1,
};

// Hash of a fixed value for verifyDummy(), built once per process with the same parameters as the real
// hashes. Module scope because the service is resolved per request.
let dummyHash: Promise<string> | undefined;

@injectable()
export class PasswordHasherService {
  async hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      // A malformed stored hash never matches
      return false;
    }
  }

  // Spends the same time as verify() when there is no stored hash to check (an unknown email), so the
  // response time does not reveal whether the account exists. Always returns false.
  async verifyDummy(password: string): Promise<false> {
    dummyHash ??= this.hash('dummy-password-for-timing');
    await this.verify(await dummyHash, password);

    return false;
  }
}
