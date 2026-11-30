// Enkripsi NIK PPDB (AES, client-side). Satu-satunya tempat kunci diambil.
// Catatan keamanan: kunci tertanam di bundle (lihat docs/security.md).
import CryptoJS from 'crypto-js';

// Kunci NIK hanya dari env build. Fallback dipertahankan agar halaman tidak crash,
// tetapi data yang dienkripsi dengan fallback TIDAK aman (lihat docs/security.md).
const NIK_FALLBACK_KEY = 'dev-fallback-key-do-not-use-in-prod';
const FORBIDDEN_PROD_KEYS = new Set([
  NIK_FALLBACK_KEY,
  'your-encryption-key-placeholder'
]);
const MIN_PROD_KEY_LENGTH = 16;
let nikKeyWarned = false;

function readValidProdKey(rawKey) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key || FORBIDDEN_PROD_KEYS.has(key) || key.length < MIN_PROD_KEY_LENGTH) {
    return null;
  }
  return key;
}

export function getEncryptionKey() {
  const raw = typeof import.meta.env.VITE_ENCRYPTION_KEY === 'string'
    ? import.meta.env.VITE_ENCRYPTION_KEY.trim()
    : '';
  if (import.meta.env.PROD) {
    const validKey = readValidProdKey(raw);
    if (!validKey) {
      throw new Error('[PPDB] VITE_ENCRYPTION_KEY wajib diset (minimal 16 karakter, bukan placeholder/fallback) pada build produksi.');
    }
    return validKey;
  }
  if (raw) return raw;
  if (!nikKeyWarned) {
    nikKeyWarned = true;
    console.error('[PPDB] VITE_ENCRYPTION_KEY kosong: NIK dienkripsi dengan kunci fallback development.');
  }
  return NIK_FALLBACK_KEY;
}

export function encryptNik(nik) {
  return nik ? CryptoJS.AES.encrypt(nik, getEncryptionKey()).toString() : null;
}

// Rotasi kunci: coba kunci utama, lalu VITE_ENCRYPTION_KEY_LEGACY (kunci lama),
// lalu fallback (data lama yang ditulis build tanpa kunci). Hasil kosong = kunci salah.
export function decryptNik(encryptedText) {
  if (!encryptedText) return '-';
  const rawPrimary = typeof import.meta.env.VITE_ENCRYPTION_KEY === 'string'
    ? import.meta.env.VITE_ENCRYPTION_KEY.trim()
    : '';
  const rawLegacy = typeof import.meta.env.VITE_ENCRYPTION_KEY_LEGACY === 'string'
    ? import.meta.env.VITE_ENCRYPTION_KEY_LEGACY.trim()
    : '';
  const primaryKey = import.meta.env.PROD ? readValidProdKey(rawPrimary) : (rawPrimary || NIK_FALLBACK_KEY);
  const keys = [primaryKey, rawLegacy, NIK_FALLBACK_KEY];
  for (const key of new Set(keys.filter(Boolean))) {
    try {
      const decrypted = CryptoJS.AES.decrypt(encryptedText, key).toString(CryptoJS.enc.Utf8);
      if (decrypted) return decrypted;
    } catch (e) {
      // Kunci salah sering memicu "Malformed UTF-8"; lanjut ke kunci berikutnya.
    }
  }
  return encryptedText; // Kembalikan plaintext lama bila tidak ada kunci yang cocok
}
