// ============================================================================
// FILE: tests/seed-safety.test.ts
// Automated Tests for Seed Production Guards & Idempotency
// ============================================================================
import { describe, it, expect } from 'vitest';
import { assertSeedEnvironmentSafe } from '../prisma/seed.js';

describe('LAMBERTI OS — Seed Xavfsizligi Testlari', () => {
  it('NODE_ENV="production" bo‘lganda ruxsatsiz seed ishga tushishi qat’iyan rad etiladi', () => {
    expect(() =>
      assertSeedEnvironmentSafe({
        NODE_ENV: 'production',
      })
    ).toThrow(/XAVFSIZLIK RAD ETILISHI/);
  });

  it('LAMBERTI_ALLOW_PRODUCTION_REFERENCE_SEED="true" bo‘lganda faqat ma’lumotnoma rejimi tanlanadi', () => {
    const mode = assertSeedEnvironmentSafe({
      NODE_ENV: 'production',
      LAMBERTI_ALLOW_PRODUCTION_REFERENCE_SEED: 'true',
    });
    expect(mode).toBe('production_reference_only');
  });
});
