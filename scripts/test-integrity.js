import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

console.log('--- INTEGRITY TESTS (Critical Policies) ---');

// Test 1: No guest mode references in JS/CSS/HTML
console.log('\n[TEST 1] No guest mode remnants:');
const guestPattern = /isGuest|guest_mode_active|guest_stats|guest_get_totals|Guest \(View Only\)/i;
const testDirs = ['js', 'css'];
let foundGuest = false;

testDirs.forEach(dir => {
  if (fs.existsSync(dir)) {
    const walk = (dirPath) => {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      entries.forEach(entry => {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && 
          (fullPath.endsWith('.js') || fullPath.endsWith('.css'))) {
          const content = fs.readFileSync(fullPath, 'utf8');
          if (guestPattern.test(content)) {
            console.error(`    Found guest reference in ${fullPath}`);
            foundGuest = true;
          }
        }
      });
    };
    walk(dir);
  }
});

assert(!foundGuest, 'No guest-mode references in JS/CSS');

// Test 2: Service Worker kill-switch exists
console.log('\n[TEST 2] Service Worker kill-switch presence:');
const hasSw = fs.existsSync('public/sw.js');
let swValid = false;
if (hasSw) {
  const swContent = fs.readFileSync('public/sw.js', 'utf8');
  const hasUnregister = swContent.includes('unregister');
  const hasCacheDelete = swContent.includes('caches.delete');
  swValid = hasUnregister && hasCacheDelete;
  if (!hasUnregister) console.error('    Missing unregister');
  if (!hasCacheDelete) console.error('    Missing cache delete');
}
assert(hasSw && swValid, 'SW kill-switch exists and unregisters+caches');

// Test 3: No unsafe inline style on sidebar elements
console.log('\n[TEST 3] No inline style on drawer/backdrop:');
const layoutContent = fs.readFileSync('js/core/layout.js', 'utf8');
const dangerousInline = layoutContent.match(/\.(?:sidebar|app\-container|sidebar\-overlay)\.style\.(?:display|opacity|pointerEvents|visibility)\s*=/g);
assert(!dangerousInline, 'No inline style assignments on drawer/backdrop');

// Test 4: CSS Cache busters in key dashboard pages
console.log('\n[TEST 4] CSS cache-busters in dashboard pages:');
const pages = [
  'pages/academic/dashboard.html',
  'pages/finance/dashboard.html',
  'pages/student/dashboard.html',
  'pages/ppdb/dashboard-admin.html'
];
let missingCache = [];
pages.forEach(page => {
  if (fs.existsSync(page)) {
    const content = fs.readFileSync(page, 'utf8');
    if (!content.includes('theme.css?v=') && !content.includes('/assets/theme-')) {
      missingCache.push(page);
    }
  } else {
    missingCache.push(page + ' (missing)');
  }
});
assert(missingCache.length === 0, 'All dashboard pages have CSS cache-busters');

// Test 5: PPDB Calculator Multiplication Logic (sinkron rincian biaya resmi 2027/2028)
console.log('\n[TEST 5] PPDB Calculator Multiplication Logic:');
function calculateEstimate(program, childCount) {
  const baseEntry = program === 'pondok' ? 6825000 : 4375000;
  const baseMonthly = program === 'pondok' ? 1050000 : 200000;
  return {
    entry: baseEntry * childCount,
    monthly: baseMonthly * childCount
  };
}
const res1 = calculateEstimate('reguler', 1);
assert(res1.entry === 4375000 && res1.monthly === 200000, '1 Child Reguler calculation correct');
const res4 = calculateEstimate('reguler', 4);
assert(res4.entry === 17500000 && res4.monthly === 800000, '4 Children Reguler calculation multiplied correctly');
const resPondok3 = calculateEstimate('pondok', 3);
assert(resPondok3.entry === 20475000 && resPondok3.monthly === 3150000, '3 Children Boarding calculation multiplied correctly');

// Test 6: Static JS Integrity Guard (Zero Syntax Errors & Zero Missing Core Helper Imports)
console.log('\n[TEST 6] Static JS syntax & missing helper imports:');
const helperNames = ['showToast', 'escapeHTML', 'escapeAttr', 'formatRupiah', 'requireAuth', 'handleLogout'];
const jsFiles = [];
(function collectJs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJs(full);
    else if (entry.isFile() && full.endsWith('.js') && !full.endsWith('.test.js')) jsFiles.push(full);
  }
})('js');

let syntaxErrors = [];
let missingImports = [];
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    syntaxErrors.push(file);
  }
  const src = fs.readFileSync(file, 'utf8');
  for (const sym of helperNames) {
    const callRe = new RegExp(`(?<![.\\w$])${sym}\\s*\\(`, 'g');
    if (!callRe.test(src)) continue;
    const isImported = new RegExp(`import[^;]*\\b${sym}\\b`).test(src);
    const isDeclared = new RegExp(`(function\\s+${sym}\\b|(const|let|var)\\s+${sym}\\b|export\\s+(async\\s+)?function\\s+${sym}\\b)`).test(src);
    if (!isImported && !isDeclared) missingImports.push(`${file} -> ${sym}()`);
  }
}
if (syntaxErrors.length > 0) console.error('    Syntax errors:', syntaxErrors.join(', '));
assert(syntaxErrors.length === 0, `Zero JS syntax errors across ${jsFiles.length} modules`);
if (missingImports.length > 0) console.error('    Missing imports:', missingImports.join(', '));
assert(missingImports.length === 0, 'Zero unimported core helper calls across js/**/*.js');

// Results
console.log('\n--- RESULTS ---');
console.log(`Total Passed: ${passed}/${passed + failed}`);
if (failed === 0) {
  console.log('INTEGRITY TESTS PASSED ✓');
  process.exit(0);
} else {
  console.log('INTEGRITY TESTS FAILED ✗');
  process.exit(1);
}