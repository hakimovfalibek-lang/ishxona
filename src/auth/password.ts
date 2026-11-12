// ============================================================================
// FILE: src/auth/password.ts
// OWASP-Recommended Argon2id Password Hashing & Timing-Safe Verification
// ============================================================================
import argon2 from 'argon2';
import crypto from 'node:crypto';

export const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash('lamberti-dummy-timing-shield-password', ARGON2_OPTIONS);
  }
  return dummyHashPromise;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPasswordSafe(
  passwordHashOrNull: string | null | undefined,
  candidatePassword: string
): Promise<boolean> {
  const targetHash = passwordHashOrNull ?? (await getDummyHash());
  const isValid = await argon2.verify(targetHash, candidatePassword);
  return Boolean(passwordHashOrNull) && isValid;
}

export function sha256Hex(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateHighEntropyToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function timingSafeHexEqual(hexA: string, hexB: string): boolean {
  if (hexA.length !== hexB.length) return false;
  const bufA = Buffer.from(hexA, 'utf8');
  const bufB = Buffer.from(hexB, 'utf8');
  return crypto.timingSafeEqual(bufA, bufB);
}
