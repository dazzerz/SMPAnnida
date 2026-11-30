import fs from 'fs';
import { defineConfig } from 'vite';
import { resolve } from 'path';

const root = import.meta.dirname;

// --- TAMBAHAN FIX UNTUK LAZY LOAD PARTIALS ---
const partialsDir = resolve(root, 'pages/academic/partials');
const partialInputs = {};
if (fs.existsSync(partialsDir)) {
  const partialFiles = fs.readdirSync(partialsDir).filter(f => f.endsWith('.html'));
  partialFiles.forEach(file => {
    const name = file.replace('.html', '');
    partialInputs[`partial_${name}`] = resolve(partialsDir, file);
  });
}
// ---------------------------------------------

export default defineConfig({
  base: '/',
  plugins: [{
    name: 'require-nik-key',
    configResolved(config) {
      if (config.command !== 'build' || process.env.ALLOW_INSECURE_NIK_FALLBACK === 'true') {
        return;
      }
      const key = (config.env.VITE_ENCRYPTION_KEY || '').trim();
      const forbidden = new Set([
        'dev-fallback-key-do-not-use-in-prod',
        'your-encryption-key-placeholder'
      ]);
      if (!key || forbidden.has(key) || key.length < 16) {
        throw new Error(
          '[build] GAGAL: VITE_ENCRYPTION_KEY wajib diset (minimal 16 karakter, bukan placeholder/fallback) untuk build produksi.\n' +
          '        Set GitHub Secret VITE_ENCRYPTION_KEY (lihat docs/security.md).'
        );
      }
    }
  }],
  resolve: {
    alias: {
      '@': resolve(root, './js'),
      '@css': resolve(root, './css')
    }
  },
  build: {
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        login: resolve(root, 'login.html'),
        superDashboard: resolve(root, 'dashboard.html'),
        academicDashboard: resolve(root, 'pages/academic/dashboard.html'),
        financeDashboard: resolve(root, 'pages/finance/dashboard.html'),
        ppdbAbout: resolve(root, 'pages/ppdb/about.html'),
        ppdbDashboardAdmin: resolve(root, 'pages/ppdb/dashboard-admin.html'),
        ppdbDashboardWali: resolve(root, 'pages/ppdb/dashboard-wali.html'),
        ppdbIndex: resolve(root, 'pages/ppdb/index.html'),
        ppdbRegister: resolve(root, 'pages/ppdb/register.html'),
        ppdbSuccess: resolve(root, 'pages/ppdb/success.html'),
        ppdbPrivacyPolicy: resolve(root, 'pages/ppdb/privacy-policy.html'),
        studentDashboard: resolve(root, 'pages/student/dashboard.html'),
        ...partialInputs
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@supabase')) {
              return 'vendor-supabase';
            }
            if (id.includes('chart.js')) {
              return 'vendor-charts';
            }
            if (id.includes('xlsx')) {
              return 'vendor-xlsx';
            }
            if (id.includes('jspdf')) {
              return 'vendor-jspdf';
            }
            if (id.includes('html2canvas')) {
              return 'vendor-html2canvas';
            }
            if (id.includes('papaparse') || id.includes('dompurify')) {
              return 'vendor-utils';
            }
            if (id.includes('crypto-js')) {
              return 'vendor-crypto';
            }
          }
        }
      }
    }
  }
});
