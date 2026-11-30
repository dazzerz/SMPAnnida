import { describe, it, expect, vi, afterEach } from 'vitest';
import CryptoJS from 'crypto-js';
import { getEncryptionKey, encryptNik, decryptNik } from './nik-crypto.js';

describe('NIK Crypto (js/ppdb/nik-crypto.js)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('encrypts and decrypts NIK using VITE_ENCRYPTION_KEY', () => {
    vi.stubEnv('VITE_ENCRYPTION_KEY', 'test-strong-secret-key-2026');
    const plain = '3216010101100001';
    const cipher = encryptNik(plain);
    expect(cipher).toBeTruthy();
    expect(cipher).not.toContain(plain);
    expect(decryptNik(cipher)).toBe(plain);
  });

  it('throws in production mode when VITE_ENCRYPTION_KEY is missing, whitespace, weak, or forbidden', () => {
    vi.stubEnv('PROD', true);
    for (const badKey of ['', '   ', 'short-key', 'dev-fallback-key-do-not-use-in-prod', 'your-encryption-key-placeholder']) {
      vi.stubEnv('VITE_ENCRYPTION_KEY', badKey);
      expect(() => getEncryptionKey()).toThrow(/VITE_ENCRYPTION_KEY wajib diset/);
      expect(() => encryptNik('3216010101100001')).toThrow(/VITE_ENCRYPTION_KEY wajib diset/);
    }
  });

  it('still decrypts legacy fallback-encrypted NIK when rotated to a real key', () => {
    const legacyCipher = CryptoJS.AES.encrypt('3216010101100002', 'dev-fallback-key-do-not-use-in-prod').toString();
    vi.stubEnv('VITE_ENCRYPTION_KEY', 'new-prod-secret-key');
    vi.stubEnv('PROD', true);
    expect(decryptNik(legacyCipher)).toBe('3216010101100002');
  });
});
