// GMI Recruitment Portal & HR Workspace Engine
// Backend-backed recruitment and HR workspace flow
import { apiJson, apiRequest } from './api.js';

// State for Admin Authentication
let isAdminAuthenticated = false;

function initAllRecruitment() {
  initModeSwitcher();
  initAdminSecurityAuth();
  initVacancySelector();
  initApplicationForm();
  initAdminDashboard();
}

// 1. Switcher between Public Portal & Administrator HR
function initModeSwitcher() {
  const adminBtn = document.getElementById('mode-admin-btn');
  const publicBtns = document.querySelectorAll('#mode-public-btn, [data-action="return-public"]');
  const publicView = document.getElementById('recruitment-public-view');
  const adminView = document.getElementById('recruitment-admin-view');
  const adminAuthModal = document.getElementById('admin-auth-modal');

  if (!publicView || !adminView) return;

  function switchToPublic() {
    publicView.classList.remove('hidden');
    adminView.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  publicBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      switchToPublic();
    });
  });

  if (adminBtn) {
    adminBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!isAdminAuthenticated) {
        // Require Authentication
        if (adminAuthModal) {
          adminAuthModal.showModal();
        }
      } else {
        isAdminAuthenticated = true;
        showAdminWorkspace();
      }
    });
  }

  // Logout button in Admin Dashboard
  const adminLogoutBtn = document.getElementById('admin-logout-btn');
  if (adminLogoutBtn) {
    adminLogoutBtn.addEventListener('click', async () => {
      try { await apiJson('/api/auth/logout', 'POST', {}); } catch { /* session can expire server-side */ }
      isAdminAuthenticated = false;
      switchToPublic();
    });
  }

  // Auto-trigger if query string has ?mode=admin
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('mode') === 'admin') {
    apiRequest('/api/auth/me').then((me) => {
      isAdminAuthenticated = true;
      const emailEl = document.getElementById('admin-user-email');
      if (emailEl && me?.user?.username) emailEl.textContent = me.user.username;
      showAdminWorkspace();
    }).catch(() => adminAuthModal?.showModal());
  }
}

// 2. Admin Security Authentication Gate
function initAdminSecurityAuth() {
  const authModal = document.getElementById('admin-auth-modal');
  const authForm = document.getElementById('admin-auth-form');
  const authError = document.getElementById('admin-auth-error');
  const authSuccess = document.getElementById('admin-auth-success');
  const submitBtn = document.getElementById('admin-auth-submit-btn');

  if (!authForm) return;

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const username = document.getElementById('auth-username')?.value.trim();
    const password = document.getElementById('auth-password')?.value.trim();

    try {
      const loginRes = await apiJson('/api/auth/login', 'POST', { username, password });
      authError?.classList.add('hidden');
      authSuccess?.classList.remove('hidden');
      if (submitBtn) submitBtn.disabled = true;

      setTimeout(() => {
        isAdminAuthenticated = true;
        const emailEl = document.getElementById('admin-user-email');
        if (emailEl && loginRes?.user?.username) emailEl.textContent = loginRes.user.username;
        authModal?.close();
        authSuccess?.classList.add('hidden');
        if (submitBtn) submitBtn.disabled = false;
        authForm.reset();
        showAdminWorkspace();
      }, 700);
    } catch (error) {
      authError?.classList.remove('hidden');
      const errorText = authError?.querySelector('span');
      if (errorText) errorText.textContent = error.message || 'Autentikasi gagal.';
      setTimeout(() => {
        authError?.classList.add('hidden');
      }, 4000);
    }
  });

  authModal?.querySelectorAll('[data-close-modal]').forEach(b => {
    b.addEventListener('click', () => authModal.close());
  });
}

function showAdminWorkspace() {
  const publicView = document.getElementById('recruitment-public-view');
  const adminView = document.getElementById('recruitment-admin-view');

  if (!publicView || !adminView) return;

  adminView.classList.remove('hidden');
  publicView.classList.add('hidden');
  if (typeof window.loadAdminWorkspaceData === 'function') {
    window.loadAdminWorkspaceData();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 3. Select vacancy and populate the position dropdown
function initVacancySelector() {
  const positionSelect = document.getElementById('form-position-select');
  const formSection = document.getElementById('apply-form-section');
  const cardsGrid = document.getElementById('vacancy-cards-grid');

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));

  function attachCardOverlay(card) {
    card.classList.add('relative');
    const overlay = document.createElement('div');
    overlay.className = 'vacancy-card-overlay absolute inset-0 z-20 bg-white/65 backdrop-blur-[2px] rounded-3xl flex items-center justify-center p-5 select-none cursor-pointer';
    overlay.innerHTML = `
      <div class="bg-white/95 border border-slate-200 shadow-lg rounded-2xl px-5 py-4 text-center max-w-[240px]">
        <div class="w-9 h-9 rounded-full bg-slate-100 text-[#061e43] flex items-center justify-center mx-auto mb-2">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h4 class="text-sm font-extrabold text-[#061e43] mb-1">Belum Tersedia</h4>
        <p class="text-xs text-slate-600 leading-relaxed">Posisi ini belum tersedia saat ini. Silakan cek kembali secara berkala.</p>
      </div>
    `;

    let clickCount = 0;
    let resetTimer = null;
    overlay.addEventListener('click', (e) => {
      clickCount += 1;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => { clickCount = 0; }, 3000);
      if (clickCount >= 3 || e.detail >= 3) {
        clickCount = 0;
        overlay.classList.add('hidden');
      }
    });

    card.appendChild(overlay);
  }

  function bindApplyButtons() {
    document.querySelectorAll('[data-apply-vacancy]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const posValue = btn.getAttribute('data-apply-vacancy');
        if (positionSelect) {
          let matched = false;
          const needle = (posValue || '').toLowerCase();
          for (let i = 0; i < positionSelect.options.length; i++) {
            const optVal = positionSelect.options[i].value.toLowerCase();
            const optTxt = positionSelect.options[i].text.toLowerCase();
            if (optVal === needle || optTxt.includes(needle)) {
              positionSelect.selectedIndex = i;
              matched = true;
              break;
            }
          }
          if (!matched && posValue) {
            const opt = new Option(posValue, posValue, true, true);
            positionSelect.add(opt, 0);
            positionSelect.selectedIndex = 0;
          }
        }
        if (formSection) {
          formSection.classList.remove('hidden');
          formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          formSection.classList.add('ring-4', 'ring-red-100');
          setTimeout(() => formSection.classList.remove('ring-4', 'ring-red-100'), 1500);
        }
      });
    });
  }

  function syncPositionSelect(items) {
    if (!positionSelect || !Array.isArray(items)) return;
    const existing = new Set(Array.from(positionSelect.options).map(o => o.value.toLowerCase()));
    items.forEach(item => {
      if (item.title && !existing.has(item.title.toLowerCase())) {
        const opt = document.createElement('option');
        opt.value = item.title;
        opt.textContent = item.title;
        positionSelect.appendChild(opt);
        existing.add(item.title.toLowerCase());
      }
    });
  }

  function renderPublicVacancies(items) {
    if (!cardsGrid || !Array.isArray(items)) return;
    cardsGrid.innerHTML = items.map(item => `
      <div class="relative bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-xs hover:shadow-lg transition-all flex flex-col group">
        <div class="aspect-16/9 sm:aspect-16/10 w-full overflow-hidden bg-slate-100">
          <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.title)} GMI" class="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-105" loading="lazy" decoding="async" width="1024" height="576">
        </div>
        <div class="p-6 flex flex-col flex-1 justify-between">
          <div>
            <h3 class="text-lg font-bold text-[#061e43] mb-2 group-hover:text-[#c52227] transition-colors">${escapeHtml(item.title)}</h3>
            <p class="text-xs text-slate-600 leading-relaxed mb-4">${escapeHtml(item.description)}</p>
            <ul class="space-y-2 text-xs text-slate-600 mb-6">
              ${(item.requirements || []).map(req => `
                <li class="flex items-start gap-2">
                  <svg class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>
                  <span>${escapeHtml(req)}</span>
                </li>`).join('')}
            </ul>
          </div>
          <button type="button" data-apply-vacancy="${escapeHtml(item.title)}" class="w-full py-2.5 rounded-xl font-bold text-xs text-white bg-[#061e43] hover:bg-[#0a2554] shadow-xs hover:shadow-md transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer">
            <span>Lamar Posisi Ini</span>
            <span>&rarr;</span>
          </button>
        </div>
      </div>
    `).join('');

    Array.from(cardsGrid.children).forEach((card, idx) => {
      if (items[idx]?.isBlocked) attachCardOverlay(card);
    });
    syncPositionSelect(items);
    bindApplyButtons();
  }

  async function refreshPublicVacancies() {
    try {
      const result = await apiRequest('/api/vacancies');
      if (Array.isArray(result?.items)) {
        renderPublicVacancies(result.items);
        return;
      }
    } catch { /* fallback to static HTML cards if API unavailable */ }

    if (cardsGrid) {
      Array.from(cardsGrid.children).forEach(card => {
        if (card.querySelector('[data-apply-vacancy]') && !card.querySelector('.vacancy-card-overlay')) {
          attachCardOverlay(card);
        }
      });
    }
    bindApplyButtons();
  }

  window.refreshPublicVacancies = refreshPublicVacancies;
  refreshPublicVacancies();
}

// 4. Multi-Step Form Logic (8 Steps Sesuai HRIS)
function initApplicationForm() {
  const form = document.getElementById('gmi-application-form');
  const steps = document.querySelectorAll('.form-step-pane');
  const stepTabs = document.querySelectorAll('.step-tab-btn');
  const progressBar = document.getElementById('step-progress-bar');
  const prevBtn = document.getElementById('form-prev-btn');
  const nextBtn = document.getElementById('form-next-btn');
  const submitBtn = document.getElementById('form-submit-btn');
  const stepCounter = document.getElementById('form-step-counter');
  const successState = document.getElementById('apply-success-state');
  const formBody = document.getElementById('apply-form-body');
  const formSection = document.getElementById('apply-form-section');

  let currentStep = 0;
  const totalSteps = steps.length;

  function updateStepUI() {
    steps.forEach((pane, idx) => {
      if (idx === currentStep) {
        pane.classList.remove('hidden');
      } else {
        pane.classList.add('hidden');
      }
    });

    stepTabs.forEach((tab, idx) => {
      const circle = tab.querySelector('.step-circle');
      if (idx === currentStep) {
        tab.classList.add('text-[#061e43]', 'border-b-2', 'border-[#c52227]');
        tab.classList.remove('text-slate-400');
        if (circle) circle.className = 'step-circle w-6 h-6 rounded-full bg-[#061e43] text-white flex items-center justify-center text-xs font-bold';
      } else if (idx < currentStep) {
        tab.classList.add('text-slate-600');
        tab.classList.remove('text-[#061e43]', 'border-b-2', 'border-[#c52227]');
        if (circle) circle.className = 'step-circle w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-bold';
      } else {
        tab.classList.remove('text-[#061e43]', 'border-b-2', 'border-[#c52227]');
        tab.classList.add('text-slate-400');
        if (circle) circle.className = 'step-circle w-6 h-6 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-xs font-bold';
      }
    });

    if (progressBar) {
      const pct = ((currentStep + 1) / totalSteps) * 100;
      progressBar.style.width = `${pct}%`;
    }

    if (stepCounter) {
      stepCounter.textContent = `Bagian ${currentStep + 1} dari ${totalSteps}`;
    }

    if (prevBtn) {
      prevBtn.style.visibility = currentStep === 0 ? 'hidden' : 'visible';
    }

    if (currentStep === totalSteps - 1) {
      nextBtn?.classList.add('hidden');
      submitBtn?.classList.remove('hidden');
    } else {
      nextBtn?.classList.remove('hidden');
      submitBtn?.classList.add('hidden');
    }
  }

  nextBtn?.addEventListener('click', () => {
    const activePane = steps[currentStep];
    const inputs = activePane.querySelectorAll('input[required], select[required], textarea[required]');
    let firstInvalid = null;

    inputs.forEach(input => {
      if (!input.checkValidity() && !firstInvalid) {
        firstInvalid = input;
      }
    });

    if (firstInvalid) {
      firstInvalid.focus();
      firstInvalid.reportValidity();
      return;
    }

    if (currentStep < totalSteps - 1) {
      currentStep++;
      updateStepUI();
      formSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  prevBtn?.addEventListener('click', () => {
    if (currentStep > 0) {
      currentStep--;
      updateStepUI();
      formSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  stepTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const stepIdx = parseInt(tab.getAttribute('data-step-target'), 10);
      if (!isNaN(stepIdx)) {
        currentStep = stepIdx;
        updateStepUI();
      }
    });
  });

  document.querySelectorAll('input[type="file"]').forEach(fileInput => {
    fileInput.addEventListener('change', () => {
      const dropZone = fileInput.closest('.upload-drop-zone') || fileInput.closest('.upload-card');
      const label = dropZone?.querySelector('.file-name-label') || dropZone?.querySelector('[data-file-name]');
      if (label && fileInput.files && fileInput.files.length > 0) {
        label.textContent = fileInput.files[0].name;
        label.classList.add('text-emerald-600', 'font-semibold');
      }
    });
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `
        <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white inline-block" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg> Mengunggah Berkas...
      `;
    }

    try {
      const result = await apiRequest('/api/applications', { method: 'POST', body: new FormData(form) });
      formBody?.classList.add('hidden');
      successState?.classList.remove('hidden');

      const appNumberDisplay = document.getElementById('display-app-number');
      if (appNumberDisplay) {
        appNumberDisplay.textContent = result.applicationNumber;
      }
      formSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = 'Kirim Berkas Lamaran';
      }
      window.alert(error.message || 'Lamaran tidak dapat disimpan.');
    }
  });

  updateStepUI();
}

// 5. Admin Dashboard Interactive Table & Candidate Actions
function initAdminDashboard() {
  const tbody = document.getElementById('admin-candidates-tbody');
  const thead = document.getElementById('admin-candidates-thead');
  const searchInput = document.getElementById('admin-search-input');
  const statusFilter = document.getElementById('admin-status-filter');
  const candidateModal = document.getElementById('candidate-detail-modal');
  const contactTbody = document.getElementById('admin-contact-requests-tbody');
  const contactThead = document.getElementById('admin-contact-requests-thead');
  const contactSearch = document.getElementById('admin-contact-search');
  const contactStatusFilter = document.getElementById('admin-contact-status-filter');
  const contactModal = document.getElementById('contact-detail-modal');
  const cpModal = document.getElementById('admin-change-password-modal');
  const cpForm = document.getElementById('admin-change-password-form');
  const cpBtn = document.getElementById('open-change-password-btn');

  if (!tbody) return;
  let currentCandidateId = null;
  let currentContactId = null;
  let currentApplicantItems = [];
  let currentContactItems = [];

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
  const statusLabel = (status) => ({ SUBMITTED: 'Baru', IN_REVIEW: 'Review', SHORTLISTED: 'Shortlisted', HIRED: 'Diterima', REJECTED: 'Ditolak' }[status] || status);
  const statusClass = (status) => ({ SUBMITTED: 'bg-amber-100 text-amber-800 border-amber-200', IN_REVIEW: 'bg-blue-100 text-blue-800 border-blue-200', SHORTLISTED: 'bg-purple-100 text-purple-800 border-purple-200', HIRED: 'bg-emerald-100 text-emerald-800 border-emerald-200', REJECTED: 'bg-rose-100 text-rose-800 border-rose-200' }[status] || 'bg-slate-100 text-slate-700');
  const contactStatusLabel = (status) => ({ NEW: 'Baru', CONTACTED: 'Dihubungi', ARCHIVED: 'Arsip' }[status] || status);
  const contactStatusClass = (status) => ({ NEW: 'bg-amber-100 text-amber-800 border-amber-200', CONTACTED: 'bg-emerald-100 text-emerald-800 border-emerald-200', ARCHIVED: 'bg-slate-100 text-slate-600 border-slate-200' }[status] || 'bg-slate-100 text-slate-700');

  function createColumnManager({ storageKey, btnId, menuId, columns, onChange }) {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    let visibleKeys;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      visibleKeys = Array.isArray(saved) && saved.length ? new Set(saved) : new Set(columns.filter(c => c.defaultVisible).map(c => c.key));
    } catch {
      visibleKeys = new Set(columns.filter(c => c.defaultVisible).map(c => c.key));
    }

    function renderMenu() {
      if (!menu) return;
      menu.innerHTML = `
        <div class="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100">
          <span class="font-bold text-[#061e43]">Pilih Kolom</span>
          <button type="button" data-col-all class="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer">Tampilkan Semua</button>
        </div>
        ${columns.map(col => `
          <label class="flex items-center gap-2 py-0.5 cursor-pointer text-slate-700 hover:text-slate-900">
            <input type="checkbox" value="${escapeHtml(col.key)}" ${visibleKeys.has(col.key) ? 'checked' : ''} ${col.locked ? 'disabled' : ''} class="rounded text-[#061e43]">
            <span>${escapeHtml(col.label)}</span>
          </label>
        `).join('')}
      `;
      menu.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          if (cb.checked) visibleKeys.add(cb.value);
          else if (visibleKeys.size > 1) visibleKeys.delete(cb.value);
          localStorage.setItem(storageKey, JSON.stringify([...visibleKeys]));
          onChange();
        });
      });
      menu.querySelector('[data-col-all]')?.addEventListener('click', () => {
        columns.forEach(c => visibleKeys.add(c.key));
        localStorage.setItem(storageKey, JSON.stringify([...visibleKeys]));
        renderMenu();
        onChange();
      });
    }

    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      menu?.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (menu && !menu.contains(e.target) && e.target !== btn) menu.classList.add('hidden');
    });

    renderMenu();
    return () => columns.filter(c => c.locked || visibleKeys.has(c.key));
  }

  const applicantColumns = [
    { key: 'candidate', label: 'Kandidat', defaultVisible: true, locked: true, render: item => `<div class="font-bold text-slate-900 whitespace-nowrap">${escapeHtml(item.name)}</div><div class="text-xs text-slate-400 font-mono whitespace-nowrap">${escapeHtml(item.appNo)}</div>` },
    { key: 'position', label: 'Posisi', defaultVisible: true, render: item => `<span class="text-sm text-slate-700 font-medium whitespace-nowrap">${escapeHtml(item.position)}</span>` },
    { key: 'location', label: 'Lokasi Penempatan', defaultVisible: true, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.location)}</span>` },
    { key: 'nik', label: 'NIK', defaultVisible: true, render: item => `<span class="text-xs font-mono text-slate-700 whitespace-nowrap">${escapeHtml(item.nik || '-')}</span>` },
    { key: 'familyCard', label: 'No. KK', defaultVisible: false, render: item => `<span class="text-xs font-mono text-slate-600 whitespace-nowrap">${escapeHtml(item.familyCardNumber || '-')}</span>` },
    { key: 'identity', label: 'Gender & TTL', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.gender || '-')} &bull; ${escapeHtml(item.birthPlace || '-')}, ${escapeHtml(item.birthDate || '-')}</span>` },
    { key: 'marital', label: 'Status Nikah', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.maritalStatus || '-')}</span>` },
    { key: 'contact', label: 'HP / WA / Email', defaultVisible: true, render: item => `<div class="text-xs text-slate-700 whitespace-nowrap">${escapeHtml(item.whatsapp || item.phone || '-')}</div><div class="text-[11px] text-slate-400 whitespace-nowrap">${escapeHtml(item.email || '-')}</div>` },
    { key: 'address', label: 'Kota & Alamat KTP', defaultVisible: false, render: item => `<div class="text-xs font-semibold text-slate-700 whitespace-nowrap">${escapeHtml(item.city || '-')}, ${escapeHtml(item.province || '-')}</div><div class="text-[11px] text-slate-400 max-w-xs truncate">${escapeHtml(item.addressId || '-')}</div>` },
    { key: 'education', label: 'Pendidikan & Institusi', defaultVisible: true, render: item => `<div class="text-xs font-semibold text-slate-700 whitespace-nowrap">${escapeHtml(item.education || '-')} (${escapeHtml(item.graduationYear || '-')})</div><div class="text-[11px] text-slate-400 whitespace-nowrap">${escapeHtml(item.educationInstitution || '-')}</div>` },
    { key: 'cert', label: 'Sertifikasi & Exp', defaultVisible: true, render: item => `<div class="text-xs font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(item.cert || '-')}</div><div class="text-[11px] text-slate-400 whitespace-nowrap">${escapeHtml(item.experienceYears ?? 0)} tahun</div>` },
    { key: 'physical', label: 'Postur & Seragam', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.heightCm || '-')}cm / ${escapeHtml(item.weightKg || '-')}kg &bull; ${escapeHtml(item.shirtSize || '-')}/${escapeHtml(item.pantsSize || '-')}/${escapeHtml(item.shoeSize || '-')}</span>` },
    { key: 'emergency', label: 'Kontak Darurat', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.emergencyName || '-')} (${escapeHtml(item.emergencyPhone || '-')})</span>` },
    { key: 'readiness', label: 'Mulai & Gaji', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.availableStartDate || '-')} &bull; ${escapeHtml(item.salaryExpectation || '-')}</span>` },
    { key: 'submitted', label: 'Tanggal Masuk', defaultVisible: true, render: item => `<span class="text-xs text-slate-500 whitespace-nowrap">${new Date(item.submitted).toLocaleString('id-ID')}</span>` },
    { key: 'status', label: 'Status', defaultVisible: true, render: item => `<span class="inline-block px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${statusClass(item.status)}">${statusLabel(item.status)}</span>` },
    { key: 'actions', label: 'Aksi', defaultVisible: true, locked: true, alignRight: true, render: item => `<button type="button" onclick="viewCandidate(${item.id})" class="px-3 py-1.5 rounded-lg text-xs font-bold text-[#061e43] bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap">Detail &amp; Aksi &rarr;</button>` },
  ];

  const contactColumns = [
    { key: 'id', label: 'ID Tamu', defaultVisible: false, render: item => `<span class="text-xs font-mono text-slate-500 whitespace-nowrap">${escapeHtml(item.id)}</span>` },
    { key: 'pic', label: 'PIC / Perusahaan', defaultVisible: true, locked: true, render: item => `<div class="font-bold text-slate-900 whitespace-nowrap">${escapeHtml(item.name)}</div><div class="text-xs text-slate-400 whitespace-nowrap">${escapeHtml(item.company)}</div>` },
    { key: 'email', label: 'Email', defaultVisible: true, render: item => `<span class="text-xs text-slate-700 whitespace-nowrap">${escapeHtml(item.email)}</span>` },
    { key: 'phone', label: 'Telepon / WA', defaultVisible: true, render: item => `<span class="text-xs text-slate-600 whitespace-nowrap">${escapeHtml(item.phone)}</span>` },
    { key: 'service', label: 'Layanan', defaultVisible: true, render: item => `<span class="text-xs text-slate-700 whitespace-nowrap">${escapeHtml(item.service)}</span>` },
    { key: 'subject', label: 'Subjek', defaultVisible: true, render: item => `<span class="text-xs text-slate-600 max-w-xs truncate block">${escapeHtml(item.subject)}</span>` },
    { key: 'message', label: 'Rincian Kebutuhan', defaultVisible: false, render: item => `<span class="text-xs text-slate-600 max-w-xs truncate block">${escapeHtml(item.message || '-')}</span>` },
    { key: 'compro', label: 'Company Profile', defaultVisible: true, render: item => item.downloadCompro ? `<span class="font-bold text-emerald-700 text-xs whitespace-nowrap">Ya (${Number(item.downloadCount || 0)}x unduh)</span>` : '<span class="text-slate-400 text-xs whitespace-nowrap">Tidak</span>' },
    { key: 'status', label: 'Status', defaultVisible: true, render: item => `<span class="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${contactStatusClass(item.status)}">${contactStatusLabel(item.status)}</span>` },
    { key: 'createdAt', label: 'Masuk', defaultVisible: true, render: item => `<span class="text-xs text-slate-500 whitespace-nowrap">${new Date(item.createdAt).toLocaleString('id-ID')}</span>` },
    { key: 'actions', label: 'Aksi', defaultVisible: true, locked: true, alignRight: true, render: item => `<button type="button" onclick="viewContactRequest('${escapeHtml(item.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-bold text-[#061e43] bg-slate-100 hover:bg-slate-200 cursor-pointer whitespace-nowrap">Detail</button>` },
  ];

  const getApplicantCols = createColumnManager({
    storageKey: 'gmi_admin_app_cols_v1',
    btnId: 'admin-app-columns-btn',
    menuId: 'admin-app-columns-menu',
    columns: applicantColumns,
    onChange: () => renderTable(currentApplicantItems),
  });

  const getContactCols = createColumnManager({
    storageKey: 'gmi_admin_contact_cols_v1',
    btnId: 'admin-contact-columns-btn',
    menuId: 'admin-contact-columns-menu',
    columns: contactColumns,
    onChange: () => renderContactTable(currentContactItems),
  });

  function renderTable(data) {
    const cols = getApplicantCols();
    if (thead) {
      thead.innerHTML = `<tr class="bg-slate-100/70 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">${cols.map(c => `<th class="py-3.5 px-4 whitespace-nowrap ${c.alignRight ? 'text-right' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr>`;
    }
    if (data.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="${cols.length}" class="text-center py-12 text-slate-400">
            Tidak ada pelamar yang cocok dengan kriteria pencarian.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = data.map(item => `
      <tr class="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
        ${cols.map(c => `<td class="py-4 px-4 ${c.alignRight ? 'text-right' : ''}">${c.render(item)}</td>`).join('')}
      </tr>
    `).join('');
  }

  function renderContactTable(items) {
    if (!contactTbody) return;
    const cols = getContactCols();
    if (contactThead) {
      contactThead.innerHTML = `<tr class="bg-slate-100/70 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">${cols.map(c => `<th class="py-3 px-4 whitespace-nowrap ${c.alignRight ? 'text-right' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr>`;
    }
    contactTbody.innerHTML = items.length ? items.map(item => `
      <tr class="border-b border-slate-100 hover:bg-slate-50/70">
        ${cols.map(c => `<td class="py-3 px-4 ${c.alignRight ? 'text-right' : ''}">${c.render(item)}</td>`).join('')}
      </tr>`).join('') : `<tr><td colspan="${cols.length}" class="py-10 text-center text-slate-400">Belum ada formulir kontak tersimpan.</td></tr>`;
  }

  async function loadApplications() {
    const params = new URLSearchParams({ search: searchInput?.value || '', status: statusFilter?.value || '' });
    try {
      const result = await apiRequest(`/api/admin/applications?${params}`);
      currentApplicantItems = result.items || [];
      renderTable(currentApplicantItems);
    } catch (error) {
      const cols = getApplicantCols();
      tbody.innerHTML = `<tr><td colspan="${cols.length}" class="text-center py-12 text-rose-600">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  async function loadSummary() {
    try {
      const summary = await apiRequest('/api/admin/summary');
      document.getElementById('admin-kpi-total')?.replaceChildren(document.createTextNode(summary.total));
      document.getElementById('admin-kpi-new')?.replaceChildren(document.createTextNode(summary.submitted));
      document.getElementById('admin-kpi-process')?.replaceChildren(document.createTextNode(summary.inProcess));
      document.getElementById('admin-kpi-hired')?.replaceChildren(document.createTextNode(summary.hired));
      document.getElementById('admin-kpi-contacts')?.replaceChildren(document.createTextNode(summary.contacts));
    } catch { /* auth state is handled by the workspace gate */ }
  }

  async function loadContactRequests() {
    if (!contactTbody) return;
    const params = new URLSearchParams({
      search: contactSearch?.value || '',
      status: contactStatusFilter?.value || '',
    });
    try {
      const result = await apiRequest(`/api/admin/contact-requests?${params}`);
      currentContactItems = result.items || [];
      renderContactTable(currentContactItems);
    } catch (error) {
      const cols = getContactCols();
      contactTbody.innerHTML = `<tr><td colspan="${cols.length}" class="py-10 text-center text-rose-600">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  searchInput?.addEventListener('input', loadApplications);
  statusFilter?.addEventListener('change', loadApplications);
  contactSearch?.addEventListener('input', loadContactRequests);
  contactStatusFilter?.addEventListener('change', loadContactRequests);

  // Admin Page Tabs (Database vs Vacancy Builder)
  const pageBtns = document.querySelectorAll('[data-admin-page]');
  const pageDashboard = document.getElementById('admin-page-dashboard');
  const pageBuilder = document.getElementById('admin-page-builder');
  pageBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-admin-page');
      pageBtns.forEach(b => {
        const active = b.getAttribute('data-admin-page') === target;
        b.classList.toggle('bg-[#061e43]', active);
        b.classList.toggle('text-white', active);
        b.classList.toggle('bg-white', !active);
        b.classList.toggle('text-slate-700', !active);
        b.classList.toggle('border', !active);
        b.classList.toggle('border-slate-200', !active);
      });
      pageDashboard?.classList.toggle('hidden', target !== 'dashboard');
      pageBuilder?.classList.toggle('hidden', target !== 'builder');
      if (target === 'builder') loadAdminVacancies();
    });
  });

  // Vacancy Builder Logic
  const vbForm = document.getElementById('vacancy-builder-form');
  const vbList = document.getElementById('vacancy-builder-list');
  const vbId = document.getElementById('vb-id');
  const vbTitle = document.getElementById('vb-title');
  const vbImage = document.getElementById('vb-image');
  const vbImageUrl = document.getElementById('vb-image-url');
  const vbImagePreview = document.getElementById('vb-image-preview');
  const vbImageBadge = document.getElementById('vb-image-badge');
  const vbImageFile = document.getElementById('vb-image-file');
  const vbDescription = document.getElementById('vb-description');
  const vbRequirements = document.getElementById('vb-requirements');
  const vbBlocked = document.getElementById('vb-blocked');
  const vbSubmitBtn = document.getElementById('vb-submit-btn');
  const vbCancelBtn = document.getElementById('vb-cancel-btn');
  const vbFormTitle = document.getElementById('vb-form-title');
  const vbAlert = document.getElementById('vb-alert');
  const vbCountBadge = document.getElementById('vacancy-builder-count');
  const vbNavCount = document.getElementById('admin-nav-builder-count');
  const cropModal = document.getElementById('vacancy-crop-modal');
  const cropFrame = document.getElementById('vb-crop-frame');
  const cropImg = document.getElementById('vb-crop-img');
  const cropZoom = document.getElementById('vb-crop-zoom');
  const cropZoomVal = document.getElementById('vb-crop-zoom-val');
  const cropResetBtn = document.getElementById('vb-crop-reset-btn');
  const cropApplyBtn = document.getElementById('vb-crop-apply-btn');
  const cropError = document.getElementById('vb-crop-error');
  let currentVacancies = [];
  let maxVacancies = 18;

  const DEFAULT_CARD_IMAGE = '/assets/images/services/solusi-security-guard.jpg';

  function setActiveCardImage(url, badgeText = 'Preview 16:10') {
    const resolved = url || DEFAULT_CARD_IMAGE;
    if (vbImageUrl) vbImageUrl.value = resolved;
    if (vbImagePreview) vbImagePreview.src = resolved;
    if (vbImageBadge) vbImageBadge.textContent = badgeText;
    if (vbImage) {
      const hasOption = Array.from(vbImage.options).some(opt => opt.value === resolved);
      if (hasOption) vbImage.value = resolved;
    }
  }

  vbImage?.addEventListener('change', () => {
    setActiveCardImage(vbImage.value, 'Preset 16:10');
  });

  // Interactive 16:10 Cropper State
  let cropState = { natW: 0, natH: 0, baseScale: 1, zoom: 1, offsetX: 0, offsetY: 0, dragging: false, startX: 0, startY: 0, origX: 0, origY: 0, objectUrl: '' };

  function clampCropOffsets() {
    if (!cropFrame || !cropImg || !cropState.natW) return;
    const frameW = cropFrame.clientWidth || 480;
    const frameH = cropFrame.clientHeight || 300;
    const scale = cropState.baseScale * cropState.zoom;
    const dispW = cropState.natW * scale;
    const dispH = cropState.natH * scale;
    const minX = Math.min(0, frameW - dispW);
    const minY = Math.min(0, frameH - dispH);
    cropState.offsetX = Math.max(minX, Math.min(0, cropState.offsetX));
    cropState.offsetY = Math.max(minY, Math.min(0, cropState.offsetY));
    cropImg.style.width = `${dispW}px`;
    cropImg.style.height = `${dispH}px`;
    cropImg.style.transform = `translate3d(${cropState.offsetX}px, ${cropState.offsetY}px, 0)`;
  }

  function resetCropTransform() {
    if (!cropFrame || !cropState.natW) return;
    const frameW = cropFrame.clientWidth || 480;
    const frameH = cropFrame.clientHeight || 300;
    cropState.baseScale = Math.max(frameW / cropState.natW, frameH / cropState.natH);
    cropState.zoom = 1;
    if (cropZoom) cropZoom.value = '1';
    if (cropZoomVal) cropZoomVal.textContent = '1.0x';
    const dispW = cropState.natW * cropState.baseScale;
    const dispH = cropState.natH * cropState.baseScale;
    cropState.offsetX = (frameW - dispW) / 2;
    cropState.offsetY = (frameH - dispH) / 2;
    clampCropOffsets();
  }

  vbImageFile?.addEventListener('change', () => {
    const file = vbImageFile.files?.[0];
    if (!file) return;
    cropError?.classList.add('hidden');
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      showVbAlert('Format gambar harus JPG, PNG, atau WebP.', true);
      vbImageFile.value = '';
      return;
    }
    if (cropState.objectUrl) URL.revokeObjectURL(cropState.objectUrl);
    cropState.objectUrl = URL.createObjectURL(file);
    if (cropImg && cropModal) {
      cropImg.onload = () => {
        cropState.natW = cropImg.naturalWidth;
        cropState.natH = cropImg.naturalHeight;
        requestAnimationFrame(resetCropTransform);
      };
      cropImg.src = cropState.objectUrl;
      cropModal.showModal();
    }
    vbImageFile.value = '';
  });

  cropFrame?.addEventListener('pointerdown', (e) => {
    cropState.dragging = true;
    cropState.startX = e.clientX;
    cropState.startY = e.clientY;
    cropState.origX = cropState.offsetX;
    cropState.origY = cropState.offsetY;
    cropFrame.setPointerCapture(e.pointerId);
  });

  cropFrame?.addEventListener('pointermove', (e) => {
    if (!cropState.dragging) return;
    cropState.offsetX = cropState.origX + (e.clientX - cropState.startX);
    cropState.offsetY = cropState.origY + (e.clientY - cropState.startY);
    clampCropOffsets();
  });

  const endCropDrag = () => { cropState.dragging = false; };
  cropFrame?.addEventListener('pointerup', endCropDrag);
  cropFrame?.addEventListener('pointercancel', endCropDrag);

  cropZoom?.addEventListener('input', () => {
    const nextZoom = Number(cropZoom.value) || 1;
    const frameW = cropFrame?.clientWidth || 480;
    const frameH = cropFrame?.clientHeight || 300;
    const oldScale = cropState.baseScale * cropState.zoom;
    const newScale = cropState.baseScale * nextZoom;
    const cx = frameW / 2;
    const cy = frameH / 2;
    cropState.offsetX = cx - ((cx - cropState.offsetX) / oldScale) * newScale;
    cropState.offsetY = cy - ((cy - cropState.offsetY) / oldScale) * newScale;
    cropState.zoom = nextZoom;
    if (cropZoomVal) cropZoomVal.textContent = `${nextZoom.toFixed(1)}x`;
    clampCropOffsets();
  });

  cropResetBtn?.addEventListener('click', resetCropTransform);

  cropApplyBtn?.addEventListener('click', async () => {
    if (!cropImg || !cropFrame || !cropState.natW) return;
    cropError?.classList.add('hidden');
    cropApplyBtn.disabled = true;
    const origText = cropApplyBtn.textContent;
    cropApplyBtn.textContent = 'Mengunggah...';
    try {
      const frameW = cropFrame.clientWidth || 480;
      const frameH = cropFrame.clientHeight || 300;
      const scale = cropState.baseScale * cropState.zoom;
      const sx = Math.max(0, -cropState.offsetX / scale);
      const sy = Math.max(0, -cropState.offsetY / scale);
      const sw = Math.min(cropState.natW - sx, frameW / scale);
      const sh = Math.min(cropState.natH - sy, frameH / scale);

      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(cropImg, sx, sy, sw, sh, 0, 0, 960, 600);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Gagal memproses hasil crop.');
      const formData = new FormData();
      formData.append('image', blob, `card-${Date.now()}.jpg`);
      const uploaded = await apiRequest('/api/admin/vacancies/upload-image', { method: 'POST', body: formData });
      setActiveCardImage(uploaded.imageUrl, 'Foto Upload & Crop');
      cropModal?.close();
    } catch (err) {
      if (cropError) {
        cropError.textContent = err.message || 'Gagal mengunggah gambar hasil crop.';
        cropError.classList.remove('hidden');
      }
    } finally {
      cropApplyBtn.disabled = false;
      cropApplyBtn.textContent = origText;
    }
  });

  function showVbAlert(msg, isError = false) {
    if (!vbAlert) return;
    vbAlert.textContent = msg;
    vbAlert.className = `p-3 rounded-xl text-xs mb-4 ${isError ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`;
    vbAlert.classList.remove('hidden');
  }

  function resetVbForm() {
    if (!vbForm) return;
    vbForm.reset();
    if (vbId) vbId.value = '';
    if (vbBlocked) vbBlocked.checked = true;
    setActiveCardImage(DEFAULT_CARD_IMAGE, 'Preview 16:10');
    if (vbFormTitle) vbFormTitle.textContent = 'Tambah Kartu Posisi';
    if (vbSubmitBtn) {
      vbSubmitBtn.textContent = 'Tambah Kartu';
      vbSubmitBtn.disabled = currentVacancies.length >= maxVacancies;
    }
    vbCancelBtn?.classList.add('hidden');
  }

  function renderVacancyBuilderList() {
    const countText = `${currentVacancies.length} / ${maxVacancies}`;
    if (vbCountBadge) vbCountBadge.textContent = countText;
    if (vbNavCount) vbNavCount.textContent = `${currentVacancies.length}/${maxVacancies}`;
    if (vbSubmitBtn && !vbId?.value) {
      vbSubmitBtn.disabled = currentVacancies.length >= maxVacancies;
    }
    if (!vbList) return;
    if (!currentVacancies.length) {
      vbList.innerHTML = '<div class="p-8 text-center text-xs text-slate-400">Belum ada kartu posisi. Tambahkan melalui form di samping.</div>';
      return;
    }
    vbList.innerHTML = currentVacancies.map((item, idx) => `
      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70">
        <div class="flex items-center gap-3 min-w-0">
          <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.title)}" class="w-16 h-11 rounded-xl object-cover border border-slate-200 shrink-0">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-mono text-slate-400">#${idx + 1}</span>
              <h4 class="font-bold text-sm text-[#061e43] truncate">${escapeHtml(item.title)}</h4>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.isBlocked ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}">
                ${item.isBlocked ? 'Blocking ON' : 'Aktif'}
              </span>
            </div>
            <p class="text-xs text-slate-500 truncate mt-0.5">${escapeHtml(item.description)}</p>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-vb-toggle="${item.id}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${item.isBlocked ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'}">
            ${item.isBlocked ? 'Buka' : 'Block'}
          </button>
          <button type="button" data-vb-edit="${item.id}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#061e43] bg-slate-100 hover:bg-slate-200 cursor-pointer">
            Edit
          </button>
          <button type="button" data-vb-delete="${item.id}" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer">
            Hapus
          </button>
        </div>
      </div>
    `).join('');

    vbList.querySelectorAll('[data-vb-toggle]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-vb-toggle'));
        const item = currentVacancies.find(v => v.id === id);
        if (!item) return;
        try {
          await apiJson(`/api/admin/vacancies/${id}`, 'PATCH', { isBlocked: !item.isBlocked });
          await loadAdminVacancies();
          window.refreshPublicVacancies?.();
        } catch (err) {
          showVbAlert(err.message || 'Gagal mengubah status blocking.', true);
        }
      });
    });

    vbList.querySelectorAll('[data-vb-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-vb-edit'));
        const item = currentVacancies.find(v => v.id === id);
        if (!item) return;
        if (vbId) vbId.value = String(item.id);
        if (vbTitle) vbTitle.value = item.title;
        setActiveCardImage(item.imageUrl, item.imageUrl?.startsWith('/api/') ? 'Foto Upload' : 'Preset 16:10');
        if (vbDescription) vbDescription.value = item.description;
        if (vbRequirements) vbRequirements.value = (item.requirements || []).join('\n');
        if (vbBlocked) vbBlocked.checked = Boolean(item.isBlocked);
        if (vbFormTitle) vbFormTitle.textContent = `Edit Kartu: ${item.title}`;
        if (vbSubmitBtn) {
          vbSubmitBtn.textContent = 'Simpan Perubahan';
          vbSubmitBtn.disabled = false;
        }
        vbCancelBtn?.classList.remove('hidden');
        vbAlert?.classList.add('hidden');
      });
    });

    vbList.querySelectorAll('[data-vb-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-vb-delete'));
        const item = currentVacancies.find(v => v.id === id);
        if (!item || !window.confirm(`Hapus kartu posisi "${item.title}"?`)) return;
        try {
          await apiRequest(`/api/admin/vacancies/${id}`, { method: 'DELETE' });
          if (vbId?.value === String(id)) resetVbForm();
          showVbAlert(`Kartu "${item.title}" berhasil dihapus.`);
          await loadAdminVacancies();
          window.refreshPublicVacancies?.();
        } catch (err) {
          showVbAlert(err.message || 'Gagal menghapus kartu.', true);
        }
      });
    });
  }

  async function loadAdminVacancies() {
    try {
      const res = await apiRequest('/api/admin/vacancies');
      currentVacancies = res.items || [];
      maxVacancies = res.maxItems || 18;
      renderVacancyBuilderList();
    } catch (err) {
      if (vbList) vbList.innerHTML = `<div class="p-8 text-center text-xs text-rose-600">${escapeHtml(err.message)}</div>`;
    }
  }

  vbCancelBtn?.addEventListener('click', () => {
    resetVbForm();
    vbAlert?.classList.add('hidden');
  });

  vbForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    vbAlert?.classList.add('hidden');
    const id = vbId?.value;
    const payload = {
      title: vbTitle?.value.trim() || '',
      imageUrl: vbImageUrl?.value || vbImage?.value || DEFAULT_CARD_IMAGE,
      description: vbDescription?.value.trim() || '',
      requirements: (vbRequirements?.value || '').split('\n').map(s => s.trim()).filter(Boolean),
      isBlocked: Boolean(vbBlocked?.checked),
    };
    try {
      if (id) {
        await apiJson(`/api/admin/vacancies/${encodeURIComponent(id)}`, 'PATCH', payload);
        showVbAlert(`Kartu "${payload.title}" berhasil diperbarui.`);
      } else {
        await apiJson('/api/admin/vacancies', 'POST', payload);
        showVbAlert(`Kartu "${payload.title}" berhasil ditambahkan.`);
      }
      resetVbForm();
      await loadAdminVacancies();
      window.refreshPublicVacancies?.();
    } catch (err) {
      showVbAlert(err.message || 'Gagal menyimpan kartu posisi.', true);
    }
  });

  window.refreshAdminTable = loadApplications;
  window.loadAdminWorkspaceData = () => {
    loadApplications();
    loadSummary();
    loadContactRequests();
    loadAdminVacancies();
  };

  document.getElementById('admin-export-btn')?.addEventListener('click', () => {
    const params = new URLSearchParams({ search: searchInput?.value || '', status: statusFilter?.value || '' });
    window.location.href = `/api/admin/applications/export.xlsx?${params}`;
  });

  window.viewCandidate = async function(id) {
    if (!candidateModal) return;
    const item = await apiRequest(`/api/admin/applications/${encodeURIComponent(id)}`);
    const p = item.payload || {};
    currentCandidateId = item.id;

    document.getElementById('cand-name').textContent = item.full_name;
    document.getElementById('cand-app-no').textContent = item.application_number;
    document.getElementById('cand-position').textContent = item.position;
    document.getElementById('cand-location').textContent = item.preferred_location;
    document.getElementById('cand-nik').textContent = `${item.nik || '-'} / KK: ${item.family_card_number || '-'}`;
    document.getElementById('cand-identity').textContent = `${item.birth_place || '-'}, ${item.birth_date || '-'} (${item.gender || '-'}, ${item.marital_status || '-'})`;
    document.getElementById('cand-education').textContent = `${item.last_education} - ${item.education_institution}${item.education_major ? ` (${item.education_major})` : ''}, Lulus ${item.graduation_year || '-'}`;
    document.getElementById('cand-cert').textContent = item.security_certificate_level;
    document.getElementById('cand-exp').textContent = `(${item.security_experience_years} tahun)`;
    document.getElementById('cand-physical').textContent = `${p.height_cm || '-'} cm / ${p.weight_kg || '-'} kg | Baju ${p.shirt_size || '-'}, Celana ${p.pants_size || '-'}, Sepatu ${p.shoe_size || '-'}`;
    document.getElementById('cand-readiness').textContent = `Mulai: ${item.available_start_date || '-'} | Gaji: ${item.salary_expectation || '-'}`;
    document.getElementById('cand-address').textContent = `KTP: ${item.address_id || '-'}, ${item.city || '-'}, ${item.province || '-'}${item.domicile_address ? ` | Domisili: ${item.domicile_address}` : ''}`;
    document.getElementById('cand-emergency').textContent = `${item.emergency_name || '-'} (${item.emergency_relationship || '-'}) - ${item.emergency_phone || '-'}`;
    document.getElementById('cand-phone').textContent = `${item.phone} / WA: ${item.whatsapp || '-'}`;
    document.getElementById('cand-email').textContent = item.email;
    document.getElementById('cand-wa-link').href = `https://wa.me/62${String(item.whatsapp || item.phone || '').replace(/^0/, '')}`;

    const docsContainer = document.getElementById('cand-documents');
    if (docsContainer) {
      const docs = item.documents || [];
      docsContainer.innerHTML = docs.length
        ? docs.map(doc => `
          <a href="/api/admin/applications/${encodeURIComponent(item.id)}/documents/${encodeURIComponent(doc.type)}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs">
            <span class="font-semibold text-slate-800 truncate">${escapeHtml(doc.type.toUpperCase())}: ${escapeHtml(doc.name)}</span>
            <span class="text-[#061e43] font-bold shrink-0 ml-2">&darr; Unduh</span>
          </a>`).join('')
        : '<p class="text-xs text-slate-400">Tidak ada dokumen terlampir.</p>';
    }

    candidateModal.showModal();
  };

  window.viewContactRequest = function(id) {
    const item = currentContactItems.find(c => c.id === id);
    if (!item || !contactModal) return;
    currentContactId = item.id;
    document.getElementById('contact-det-name').textContent = item.name;
    document.getElementById('contact-det-id').textContent = item.id;
    document.getElementById('contact-det-company').textContent = item.company;
    document.getElementById('contact-det-service').textContent = item.service;
    document.getElementById('contact-det-email').textContent = item.email;
    document.getElementById('contact-det-phone').textContent = item.phone;
    document.getElementById('contact-det-compro').textContent = item.downloadCompro ? `Diminta (${Number(item.downloadCount || 0)}x diunduh)` : 'Tidak diminta';
    document.getElementById('contact-det-subject').textContent = item.subject;
    document.getElementById('contact-det-message').textContent = item.message || '-';
    contactModal.showModal();
  };

  [candidateModal, contactModal, cpModal, cropModal].forEach(modal => {
    modal?.querySelectorAll('[data-close-modal]').forEach(b => {
      b.addEventListener('click', () => modal.close());
    });
  });

  candidateModal?.querySelectorAll('[data-candidate-status]').forEach(button => {
    button.addEventListener('click', async () => {
      try {
        await apiJson(`/api/admin/applications/${currentCandidateId}/status`, 'PATCH', { status: button.dataset.candidateStatus });
        candidateModal.close();
        await Promise.all([loadApplications(), loadSummary()]);
      } catch (error) {
        window.alert(error.message || 'Status tidak dapat disimpan.');
      }
    });
  });

  contactModal?.querySelectorAll('[data-contact-status]').forEach(button => {
    button.addEventListener('click', async () => {
      try {
        await apiJson(`/api/admin/contact-requests/${encodeURIComponent(currentContactId)}/status`, 'PATCH', { status: button.dataset.contactStatus });
        contactModal.close();
        await loadContactRequests();
      } catch (error) {
        window.alert(error.message || 'Status tamu tidak dapat diperbarui.');
      }
    });
  });

  cpBtn?.addEventListener('click', () => {
    cpForm?.reset();
    document.getElementById('cp-error')?.classList.add('hidden');
    document.getElementById('cp-success')?.classList.add('hidden');
    cpModal?.showModal();
  });

  cpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('cp-error');
    const okBox = document.getElementById('cp-success');
    const submitBtn = document.getElementById('cp-submit-btn');
    const currentPassword = document.getElementById('cp-current')?.value || '';
    const newPassword = document.getElementById('cp-new')?.value || '';
    const confirmPassword = document.getElementById('cp-confirm')?.value || '';
    errBox?.classList.add('hidden');
    okBox?.classList.add('hidden');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const res = await apiJson('/api/auth/change-password', 'POST', { currentPassword, newPassword, confirmPassword });
      if (okBox) {
        okBox.textContent = res.message || 'Password berhasil diperbarui.';
        okBox.classList.remove('hidden');
      }
      cpForm.reset();
      setTimeout(() => cpModal?.close(), 1100);
    } catch (error) {
      if (errBox) {
        errBox.textContent = error.message || 'Gagal mengubah password.';
        errBox.classList.remove('hidden');
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (isAdminAuthenticated) {
    window.loadAdminWorkspaceData();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAllRecruitment);
} else {
  initAllRecruitment();
}
