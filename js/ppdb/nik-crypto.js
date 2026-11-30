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

/**
 * Dekripsi NIK via server-side RPC Supabase (pgcrypto + Vault).
 * Kunci AES-256 tidak pernah dikirim ke browser.
 */
export async function decryptNikServer(db, pendaftaranId, rawNik) {
  if (!rawNik) return '';
  if (typeof rawNik === 'string' && rawNik.startsWith('pgc:')) {
    if (!db || !pendaftaranId) return '';
    const { data, error } = await db.rpc('decrypt_biodata_nik', { p_pendaftaran_id: pendaftaranId });
    if (error) {
      console.error('[PPDB] Gagal mendekripsi NIK server-side:', error.message);
      return '';
    }
    if (typeof data === 'string' && data.startsWith('U2FsdGVkX1')) {
      return decryptNik(data);
    }
    return data || '';
  }
  return decryptNik(rawNik);
}

/**
 * Dekripsi batch NIK via server-side RPC Supabase untuk export Excel admin.
 */
export async function decryptNiksBatchServer(db, registrations) {
  const map = new Map();
  if (!Array.isArray(registrations) || registrations.length === 0) return map;

  const pgcIds = registrations
    .filter(r => r?.id && typeof r.biodata_siswa?.nik === 'string' && r.biodata_siswa.nik.startsWith('pgc:'))
    .map(r => r.id);

  if (pgcIds.length > 0 && db) {
    const { data, error } = await db.rpc('decrypt_biodata_niks', { p_pendaftaran_ids: pgcIds });
    if (error) {
      console.error('[PPDB] Gagal mendekripsi batch NIK server-side:', error.message);
    } else if (Array.isArray(data)) {
      data.forEach(row => {
        if (row?.pendaftaran_id) {
          const val = (typeof row.nik === 'string' && row.nik.startsWith('U2FsdGVkX1'))
            ? decryptNik(row.nik)
            : (row.nik || '');
          map.set(row.pendaftaran_id, val);
        }
      });
    }
  }

  registrations.forEach(r => {
    if (r?.id && !map.has(r.id) && r.biodata_siswa?.nik) {
      map.set(r.id, r.biodata_siswa.nik.startsWith('pgc:') ? '' : decryptNik(r.biodata_siswa.nik));
    }
  });
  return map;
}
