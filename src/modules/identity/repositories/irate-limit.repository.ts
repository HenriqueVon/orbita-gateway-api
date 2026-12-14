export interface IRateLimitRepository {
  getCount(key: string): Promise<number>;
  increment(key: string, expiresAt: Date): Promise<void>;
}
