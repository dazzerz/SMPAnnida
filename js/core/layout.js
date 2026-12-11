/**
 * layout.js – Unified, Robust Sidebar & Topbar Injection
 * - All menu sections are permanently open & visible (no hidden accordion traps)
 * - Uses reliable Google Material Symbols Outlined
 * - Instant SPA and multi-page routing
 * - Auto-closes drawer on mobile upon link tap
 */
import { bindThemeSwitcher } from './theme.js';
import { handleLogout } from './auth.js';

/**
 * Injects the sidebar navigation into the DOM.
 */
export function injectSidebar(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.classList.add('split-rail-container');

    const path = window.location.pathname;
    const basePath = path.includes('/pages/') ? '../../' : './';

    container.innerHTML = `
    <div class="annida-sidebar-inner">
      <!-- Brand Header -->
      <div class="annida-sidebar-brand">
        <a href="${basePath}dashboard.html" class="annida-brand-link" title="SMP Annida - Super Dashboard">
          <img src="${basePath}assets/logo/1.webp" alt="Logo SMP Annida" onerror="this.onerror=null; this.src='/logo_1x1.png';" class="annida-brand-logo">
          <div class="annida-brand-copy">
            <span class="annida-brand-name">SMP ANNIDA</span>
            <span class="annida-brand-sub">Al-Islamy Setu</span>
          </div>
        </a>
        <button type="button" class="split-rail-panel-close sidebar-close-btn" id="sidebar-close-btn" title="Tutup Menu" aria-label="Tutup Menu">
          <span class="material-symbols-outlined text-base">close</span>
        </button>
      </div>

      <!-- Module Switcher Pills (Jelas dengan ikon + label) -->
      <div class="annida-module-switcher" role="tablist" aria-label="Pilih Modul">
        <button type="button" class="rail-btn annida-mod-pill" data-category="main" title="Super Dashboard">
          <span class="material-symbols-outlined">grid_view</span>
          <span>Utama</span>
        </button>
        <button type="button" class="rail-btn annida-mod-pill active" data-category="academic" title="Akademik & Kesiswaan">
          <span class="material-symbols-outlined">school</span>
          <span>Akademik</span>
        </button>
        <button type="button" class="rail-btn annida-mod-pill" data-category="finance" title="Keuangan">
          <span class="material-symbols-outlined">payments</span>
          <span>Keuangan</span>
        </button>
        <button type="button" class="rail-btn annida-mod-pill" data-category="ppdb" title="Penerimaan Siswa (PPDB)">
          <span class="material-symbols-outlined">person_add</span>
          <span>PPDB</span>
        </button>
      </div>

      <!-- Minimalist Dark Search -->
      <div class="annida-sidebar-search">
        <div class="sidebar-search-container">
          <span class="material-symbols-outlined search-icon">search</span>
          <input type="text" id="sidebar-search" placeholder="Cari menu... (Ctrl+K)" class="sidebar-search-input" autocomplete="off">
        </div>
      </div>

      <!-- Active Module Label + Desktop Hide Sidebar Toggle -->
      <div class="annida-section-heading" style="display:flex; align-items:center; justify-content:space-between;">
        <span id="panel-category-title">Akademik</span>
        <button type="button" id="sidebar-panel-toggle" class="sidebar-hide-btn" title="Sembunyikan Sidebar" aria-label="Sembunyikan Sidebar">
          <span class="material-symbols-outlined" style="font-size:18px;">left_panel_close</span>
        </button>
      </div>

      <!-- Submenu Links Container -->
      <nav class="split-rail-panel-menu sidebar-nav">
        <!-- MAIN CATEGORY -->
        <div class="category-panel-content" id="nav-group-main" data-category="main" style="display:none;">
          <a href="${basePath}dashboard.html" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="super-dashboard" data-tooltip="Super Dashboard">
            <span class="material-symbols-outlined nav-icon">grid_view</span>
            <span class="nav-text">Super Dashboard</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#settings" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="settings" data-tooltip="Pengaturan Sistem">
            <span class="material-symbols-outlined nav-icon">settings</span>
            <span class="nav-text">Pengaturan Sistem</span>
          </a>
        </div>

        <!-- ACADEMIC CATEGORY -->
        <div class="category-panel-content" id="nav-group-academic" data-category="academic">
          <a href="${basePath}pages/academic/dashboard.html#dashboard" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="dashboard" data-tooltip="Dashboard">
            <span class="material-symbols-outlined nav-icon">insights</span>
            <span class="nav-text">Dashboard</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#data-siswa" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="data-siswa" data-tooltip="Data Siswa">
            <span class="material-symbols-outlined nav-icon">group</span>
            <span class="nav-text">Data Siswa</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#guru" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="guru" data-tooltip="Data Guru">
            <span class="material-symbols-outlined nav-icon">badge</span>
            <span class="nav-text">Data Guru</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#kelas" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="kelas" data-tooltip="Data Kelas">
            <span class="material-symbols-outlined nav-icon">meeting_room</span>
            <span class="nav-text">Data Kelas</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#mata-pelajaran" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="mata-pelajaran" data-tooltip="Mata Pelajaran">
            <span class="material-symbols-outlined nav-icon">menu_book</span>
            <span class="nav-text">Mata Pelajaran</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#jadwal" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="jadwal" data-tooltip="Jadwal Pelajaran">
            <span class="material-symbols-outlined nav-icon">calendar_month</span>
            <span class="nav-text">Jadwal</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#nilai" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="nilai" data-tooltip="Nilai Siswa">
            <span class="material-symbols-outlined nav-icon">assignment</span>
            <span class="nav-text">Nilai</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#rapor" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="rapor" data-tooltip="Rapor">
            <span class="material-symbols-outlined nav-icon">description</span>
            <span class="nav-text">Rapor</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#bank-soal" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="bank-soal" data-tooltip="Bank Soal & LJK">
            <span class="material-symbols-outlined nav-icon">quiz</span>
            <span class="nav-text">Bank Soal &amp; LJK</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#absensi" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="absensi" data-tooltip="Absensi Siswa">
            <span class="material-symbols-outlined nav-icon">fact_check</span>
            <span class="nav-text">Absensi Siswa</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#jurnal-guru" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="jurnal-guru" data-tooltip="Jurnal Guru">
            <span class="material-symbols-outlined nav-icon">menu_book</span>
            <span class="nav-text">Jurnal Guru</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#absensi-guru" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="absensi-guru" data-tooltip="Absensi Guru">
            <span class="material-symbols-outlined nav-icon">badge</span>
            <span class="nav-text">Absensi Guru</span>
          </a>
          <a href="${basePath}pages/academic/dashboard.html#data-migration" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="data-migration" data-tooltip="Data Migration">
            <span class="material-symbols-outlined nav-icon">database</span>
            <span class="nav-text">Data Migration</span>
          </a>
        </div>

        <!-- FINANCE CATEGORY -->
        <div class="category-panel-content" id="nav-group-finance" data-category="finance" style="display:none;">
          <a href="${basePath}pages/finance/dashboard.html#transactions" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="transactions" data-tooltip="Transaksi Kas">
            <span class="material-symbols-outlined nav-icon">payments</span>
            <span class="nav-text">Transaksi Kas</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#budget" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="budget" data-tooltip="Budget Bulanan">
            <span class="material-symbols-outlined nav-icon">savings</span>
            <span class="nav-text">Budget Bulanan</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#rab" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="rab" data-tooltip="RAB Kelas">
            <span class="material-symbols-outlined nav-icon">table_chart</span>
            <span class="nav-text">RAB Kelas</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#reports" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="reports" data-tooltip="Laporan Keuangan">
            <span class="material-symbols-outlined nav-icon">analytics</span>
            <span class="nav-text">Laporan</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#syahriah" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="syahriah" data-tooltip="Syahriah Guru">
            <span class="material-symbols-outlined nav-icon">account_balance_wallet</span>
            <span class="nav-text">Syahriah Guru</span>
          </a>
          <a href="${basePath}pages/finance/dashboard.html#settings" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="settings" data-tooltip="Pengaturan">
            <span class="material-symbols-outlined nav-icon">settings</span>
            <span class="nav-text">Pengaturan</span>
          </a>
        </div>

        <!-- PPDB CATEGORY -->
        <div class="category-panel-content" id="nav-group-ppdb" data-category="ppdb" style="display:none;">
          <a href="${basePath}pages/ppdb/dashboard-admin.html" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="ppdb-admin" data-tooltip="Pendaftar Baru">
            <span class="material-symbols-outlined nav-icon">person_add</span>
            <span class="nav-text">Pendaftar Baru</span>
          </a>
        </div>

        <!-- SYSTEM CATEGORY (fallback) -->
        <div class="category-panel-content" id="nav-group-system" data-category="system" style="display:none;">
          <a href="${basePath}pages/finance/dashboard.html#settings" class="nav-item nav-link" onclick="if(window.innerWidth<=1024 && window._closeSidebar) window._closeSidebar();" data-target="settings" data-tooltip="Pengaturan">
            <span class="material-symbols-outlined nav-icon">settings</span>
            <span class="nav-text">Pengaturan</span>
          </a>
        </div>
      </nav>

      <!-- Compact Footer: User Profile + Logout -->
      <div class="annida-sidebar-footer">
        <div class="user-widget annida-user-widget">
          <div class="user-avatar annida-user-avatar" id="user-avatar">A</div>
          <div class="user-info annida-user-info">
            <div class="user-name annida-user-name" id="nav-user-name">Admin Annida</div>
            <div class="user-email annida-user-email" id="nav-user-email">admin@smpannida.sch.id</div>
          </div>
        </div>
        <button type="button" class="annida-logout-btn" id="logout-btn" title="Keluar dari Akun" aria-label="Keluar">
          <span class="material-symbols-outlined">logout</span>
        </button>
      </div>
    </div>
    `;

    // Category State Management
    const categoryTitles = {
        main: 'Super Dashboard',
        academic: 'Akademik',
        finance: 'Keuangan',
        ppdb: 'Penerimaan PPDB',
        system: 'Pengaturan'
    };

    let activeCategory = 'academic';

    function setCategory(cat, autoOpen = true) {
        activeCategory = cat;
        // Highlight rail icon
        container.querySelectorAll('.rail-btn[data-category]').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-category') === cat);
        });
        // Switch visible panel items
        container.querySelectorAll('.category-panel-content').forEach(section => {
            section.style.display = section.getAttribute('data-category') === cat ? 'flex' : 'none';
        });
        // Update panel title
        const titleEl = container.querySelector('#panel-category-title');
        if (titleEl && categoryTitles[cat]) {
            titleEl.textContent = categoryTitles[cat];
        }
        if (autoOpen && container.classList.contains('panel-collapsed')) {
            togglePanel(false);
        }
    }

    // Toggle Desktop Sidebar Hidden / Visible (global across all tabs)
    function toggleDesktopSidebar(forceHide) {
        const isHidden = document.body.classList.contains('sidebar-hidden');
        const willHide = forceHide !== undefined ? forceHide : !isHidden;
        document.body.classList.toggle('sidebar-hidden', willHide);
        try { localStorage.setItem('smpannida-sidebar-hidden', willHide ? 'true' : 'false'); } catch (_) {}
        const topToggle = document.getElementById('desktop-sidebar-toggle');
        if (topToggle) {
            topToggle.title = willHide ? 'Tampilkan Sidebar' : 'Sembunyikan Sidebar';
            topToggle.innerHTML = willHide
                ? '<span class="material-symbols-outlined text-xl">left_panel_open</span>'
                : '<span class="material-symbols-outlined text-xl">left_panel_close</span>';
        }
    }
    window._toggleDesktopSidebar = toggleDesktopSidebar;

    // Handle Module Pill Click
    container.classList.remove('panel-collapsed');
    container.querySelectorAll('.rail-btn[data-category]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            const cat = btn.getAttribute('data-category');
            setCategory(cat, true);
        });
    });

    const panelToggleBtn = container.querySelector('#sidebar-panel-toggle');
    if (panelToggleBtn) {
        panelToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            toggleDesktopSidebar(true);
        });
    }

    // Detect Initial Category from URL / Hash
    if (path.includes('/finance/')) {
        activeCategory = 'finance';
    } else if (path.includes('/ppdb/')) {
        activeCategory = 'ppdb';
    } else if (path.endsWith('dashboard.html') && !path.includes('/pages/')) {
        activeCategory = 'main';
    } else {
        activeCategory = 'academic';
    }
    setCategory(activeCategory, false);

    // Restore Saved Desktop Sidebar Preference
    try {
        if (localStorage.getItem('smpannida-sidebar-hidden') === 'true') {
            document.body.classList.add('sidebar-hidden');
        }
    } catch (_) {}

    // Floating restore button (visible on desktop only when body.sidebar-hidden)
    if (!document.getElementById('floating-sidebar-open-btn')) {
        const floatBtn = document.createElement('button');
        floatBtn.type = 'button';
        floatBtn.id = 'floating-sidebar-open-btn';
        floatBtn.className = 'floating-sidebar-open-btn';
        floatBtn.title = 'Tampilkan Sidebar';
        floatBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:18px;">left_panel_open</span><span>Menu</span>';
        floatBtn.addEventListener('click', (e) => {
            e.preventDefault();
            toggleDesktopSidebar(false);
        });
        document.body.appendChild(floatBtn);
    }

    // Active link highlighting
    function updateActiveSidebar() {
        const currentPath = window.location.pathname;
        const currentHash = window.location.hash ? window.location.hash.replace('#', '') : '';
        
        container.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));

        const navItems = Array.from(container.querySelectorAll('.nav-item'));
        let matched = null;

        if (currentHash) {
            matched = navItems.find(item => item.getAttribute('data-target') === currentHash);
        }

        if (!matched) {
            matched = navItems.find(item => {
                const href = item.getAttribute('href');
                if (!href) return false;
                const a = document.createElement('a');
                a.href = href;
                return a.pathname === currentPath;
            });
        }

        if (matched) {
            matched.classList.add('active');
            // Auto switch category to matched item if needed
            const parentCat = matched.closest('.category-panel-content');
            if (parentCat) {
                const cat = parentCat.getAttribute('data-category');
                if (cat && cat !== activeCategory) {
                    setCategory(cat, false);
                }
            }
        }
    }

    updateActiveSidebar();
    window.addEventListener('hashchange', updateActiveSidebar);

    // Item menu & tombol tutup ditangani satu listener delegasi di bawah.

    // ── Backdrop drawer mobile ────────────────────────────────────────────
    // Dikelola satu fungsi (setSidebar). Backdrop sengaja tidak ditaruh di
    // <body>: kalau begitu, `.app-container { z-index: 1 }` membuat backdrop
    // selalu menutupi drawer sehingga menu di dalam drawer tidak bisa dipencet.
    const overlay = getDrawerOverlay();
    if (overlay) {
        overlay.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            setSidebar(false);
        });
        overlay.addEventListener('touchend', (e) => {
            // Sebagian browser mobile tidak memunculkan click untuk elemen <div>.
            e.preventDefault();
            setSidebar(false);
        }, { passive: false });
    }

    // window._openSidebar / _closeSidebar sudah di-bind sekali di akhir file ini.

    // Satu listener untuk tombol tutup dan item menu di dalam drawer.
    container.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('#sidebar-close-btn, #panel-close-btn, .sidebar-close-btn, .split-rail-panel-close');
        if (closeBtn) {
            e.preventDefault();
            e.stopPropagation();
            if (isMobileDrawerViewport()) setSidebar(false);
            else toggleDesktopSidebar(true);
            return;
        }
        // Item menu: navigasi dibiarkan berjalan, drawer ditutup setelah itu.
        if (e.target.closest('.nav-item') && isMobileDrawerViewport()) {
            setSidebar(false);
        }
    });

    // Sidebar search filter (Ctrl+K)
    const searchInput = document.getElementById('sidebar-search');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase().trim();
            const navItems = container.querySelectorAll('.nav-item');
            
            if (!query) {
                setCategory(activeCategory, false);
                navItems.forEach(item => item.style.display = '');
            } else {
                container.querySelectorAll('.category-panel-content').forEach(c => c.style.display = 'flex');
                navItems.forEach(item => {
                    const text = item.textContent.toLowerCase();
                    item.style.display = text.includes(query) ? 'flex' : 'none';
                });
            }
        });

        window.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                searchInput.focus();
            }
        });
    }
}

// Global Event Delegation for all Logout buttons across all pages
if (typeof document !== 'undefined' && !window.__logout_listener_bound) {
  window.__logout_listener_bound = true;
  document.addEventListener('click', function(e) {
    const btn = e.target.closest('#logout-btn, .sidebar-logout-btn, [data-action="logout"]');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      handleLogout();
    }
  });
}

export function injectTopbar(containerId, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const greeting = options.greeting || '';
    const title = options.title || '';
    const rightHtml = options.rightHtml || '';

    const isHidden = typeof document !== 'undefined' && document.body.classList.contains('sidebar-hidden');
    container.innerHTML = `
        <div style="display:flex; align-items:center; gap:0.75rem;">
          <button class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Buka menu">
            <span class="material-symbols-outlined text-2xl">menu</span>
          </button>
          <button type="button" class="desktop-sidebar-toggle" id="desktop-sidebar-toggle" title="${isHidden ? 'Tampilkan Sidebar' : 'Sembunyikan Sidebar'}" aria-label="Toggle Sidebar">
            <span class="material-symbols-outlined text-xl">${isHidden ? 'left_panel_open' : 'left_panel_close'}</span>
          </button>
          <div class="topbar-left">
            ${greeting ? `<div class="topbar-greeting">${greeting}</div>` : ''}
            ${title ? `<div class="topbar-title">${title}</div>` : ''}
          </div>
        </div>
        <div class="topbar-right" style="display:flex; align-items:center; gap:0.75rem;">
          ${rightHtml}
        </div>
    `;
    const desktopToggleBtn = container.querySelector('#desktop-sidebar-toggle');
    if (desktopToggleBtn) {
        desktopToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (window._toggleDesktopSidebar) window._toggleDesktopSidebar();
        });
    }
}

// Global click handler for mobile hamburger menu
if (typeof document !== 'undefined' && !window.__mobile_toggle_bound) {
  window.__mobile_toggle_bound = true;
  document.addEventListener('click', function(e) {
    const btn = e.target.closest('#mobile-menu-btn, .mobile-menu-btn, .menu-toggle, #menu-toggle');
    if (!btn) return;
    e.preventDefault();
    const drawer = document.getElementById('sidebar') || document.getElementById('student-sidebar') || document.querySelector('.sidebar');
    const isOpen = Boolean(drawer && drawer.classList.contains('open'));
    setSidebar(!isOpen);
  });
}

/**
 * Automatically populates data-label attributes on table cells from thead th,
 * enabling full-width card-view rendering on mobile without horizontal scroll.
 */
export function enhanceTablesForMobile(root = document) {
  if (!root || !root.querySelectorAll) return;
  const tables = root.querySelectorAll('table');
  tables.forEach(table => {
    const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent.trim());
    if (!headers.length) return;
    const rows = table.querySelectorAll('tbody tr');
    rows.forEach(tr => {
      const cells = tr.querySelectorAll('td');
      if (cells.length === 1 && cells[0].hasAttribute('colspan')) return;
      cells.forEach((td, idx) => {
        if (!td.hasAttribute('data-label') && headers[idx]) {
          td.setAttribute('data-label', headers[idx]);
        }
      });
    });
  });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.enhanceTablesForMobile = enhanceTablesForMobile;

  const setupTableObserver = () => {
    if (!document.body) return;
    enhanceTablesForMobile();
    const observer = new MutationObserver((mutations) => {
      let shouldRun = false;
      for (const m of mutations) {
        if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (const node of m.addedNodes) {
            if (node.nodeType === 1 && (node.tagName === 'TR' || node.tagName === 'TBODY' || node.querySelector?.('table, tbody, tr'))) {
              shouldRun = true;
              break;
            }
          }
        }
        if (shouldRun) break;
      }
      if (shouldRun) {
        enhanceTablesForMobile();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupTableObserver);
  } else {
    setupTableObserver();
  }
}



// ── Satu pengendali drawer mobile (satu sumber kebenaran) ────────────────
// State drawer HANYA diwakili class:
//   drawer  : .open / .active / .show
//   backdrop: .show / .active
// Tidak ada inline style, jadi tidak mungkin lagi "nyangkut" antara class dan
// style seperti pada patch-patch sebelumnya.
export const DRAWER_BREAKPOINT = 1024;
const DRAWER_OVERLAY_ID = 'sidebar-overlay';

export function isMobileDrawerViewport() {
    return window.matchMedia(`(max-width: ${DRAWER_BREAKPOINT}px)`).matches;
}

function getDrawerElement() {
    return document.getElementById('sidebar')
        || document.getElementById('student-sidebar')
        || document.querySelector('.sidebar');
}

/**
 * Backdrop selalu diletakkan sebagai saudara drawer, supaya keduanya berada di
 * konteks stacking yang sama. Kalau ditaruh langsung di <body>,
 * `.app-container { z-index: 1 }` membuat backdrop selalu di atas drawer
 * sehingga seluruh menu di dalam drawer tidak bisa dipencet.
 */
export function getDrawerOverlay() {
    const drawer = getDrawerElement();
    if (!drawer) return null;

    let overlay = document.getElementById(DRAWER_OVERLAY_ID);
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = DRAWER_OVERLAY_ID;
        overlay.className = 'sidebar-overlay';
        overlay.setAttribute('aria-hidden', 'true');
    }

    const host = drawer.parentElement || document.body;
    if (overlay.parentElement !== host) host.appendChild(overlay);

    // Buang sisa inline style dari implementasi lama (penyebab backdrop nyangkut).
    overlay.removeAttribute('style');
    return overlay;
}

/** Membuka/menutup drawer mobile. Satu-satunya tempat state drawer diubah. */
export function setSidebar(open) {
    const drawer = getDrawerElement();
    if (!drawer) return;

    const shouldOpen = Boolean(open) && isMobileDrawerViewport();

    drawer.classList.toggle('open', shouldOpen);
    drawer.classList.toggle('active', shouldOpen);
    drawer.classList.toggle('show', shouldOpen);
    drawer.style.removeProperty('transform');

    const overlay = getDrawerOverlay();
    if (overlay) {
        overlay.classList.toggle('show', shouldOpen);
        overlay.classList.toggle('active', shouldOpen);
        overlay.setAttribute('aria-hidden', shouldOpen ? 'false' : 'true');
    }

    document.body.classList.toggle('sidebar-open', shouldOpen);
    document.body.style.overflow = shouldOpen ? 'hidden' : '';
}

/**
 * Opens the mobile sidebar drawer and displays the overlay.
 */
export function openMobileSidebar() {
    setSidebar(true);
}

/**
 * Closes the mobile sidebar drawer and hides the overlay.
 */
export function closeMobileSidebar() {
    setSidebar(false);
}

// Bind globally immediately so any caller has access
if (typeof window !== 'undefined') {
    window._closeSidebar = closeMobileSidebar;
    window._openSidebar = openMobileSidebar;
    window._setSidebar = setSidebar;
}

// ── Lifecycle: drawer ditutup saat tidak relevan lagi ────────────────────
if (typeof document !== 'undefined' && !window.__sidebar_lifecycle_bound) {
    window.__sidebar_lifecycle_bound = true;

    // 1. Aplikasi ke latar (pindah tab / kunci layar): jangan biarkan nyangkut.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') setSidebar(false);
    });

    // 2. Viewport membesar (tablet/desktop): drawer mobile tidak berlaku lagi.
    window.addEventListener('resize', () => {
        if (!isMobileDrawerViewport()) setSidebar(false);
    });
    window.addEventListener('orientationchange', () => {
        if (!isMobileDrawerViewport()) setSidebar(false);
    });

    // 3. Tombol Escape menutup drawer.
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setSidebar(false);
    });
}

// Penanda build: memudahkan memastikan HP memuat versi terbaru.
if (typeof window !== 'undefined') {
    window.APP_BUILD = '2026-09-27-drawer-v2';
    try {
        console.info('[SMPAnnida] build', window.APP_BUILD);
    } catch (_) { /* abaikan */ }
}



window._setSidebar = setSidebar;
