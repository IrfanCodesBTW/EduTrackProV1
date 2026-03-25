/**
 * EduTrack Pro — Dashboard Controller
 * Manages the floating dashboard overlay lifecycle
 */

const EduTrackDashboard = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Dashboard]';

  let root = null;
  let floatingIcon = null;
  let dashboardPanel = null;
  let isVisible = false;
  let isStealthMode = false;
  let currentTab = 'urgent';
  let countdownInterval = null;
  let renderDebounceTimer = null;
  let lastRenderHash = '';

  // ─── Initialize ───

  function init(state) {
    if (root) {
      console.log(`${LOG_PREFIX} Already initialized`);
      return;
    }

    console.log(`${LOG_PREFIX} Initializing dashboard overlay`);

    // Create root container
    root = document.createElement('div');
    root.id = 'edutrack-root';
    document.body.appendChild(root);

    // Create floating icon
    createFloatingIcon(state);

    // Create dashboard panel
    createDashboardPanel(state);

    // Start countdown timer refresh
    startCountdownRefresh();

    console.log(`${LOG_PREFIX} Dashboard initialized`);
  }

  // ─── Floating Icon ───

  function createFloatingIcon(state) {
    floatingIcon = document.createElement('div');
    floatingIcon.className = 'et-floating-icon';
    floatingIcon.innerHTML = '🎓';

    // Urgent count badge
    const badge = document.createElement('div');
    badge.className = 'et-badge hidden';
    badge.id = 'et-urgent-badge';
    badge.textContent = '0';
    floatingIcon.appendChild(badge);

    floatingIcon.addEventListener('click', () => toggle());

    root.appendChild(floatingIcon);

    // Update badge
    updateBadge(state.assessments || []);
  }

  // ─── Dashboard Panel ───

  function createDashboardPanel(state) {
    dashboardPanel = document.createElement('div');
    dashboardPanel.className = 'et-dashboard';

    // Header
    const header = document.createElement('div');
    header.className = 'et-header';
    header.innerHTML = `
      <div class="et-header-left">
        <span class="et-header-logo">🎓</span>
        <div>
          <div class="et-header-title">EduTrack Pro</div>
          <div class="et-header-subtitle">${state.assessments ? state.assessments.length : 0} assessments</div>
        </div>
      </div>
      <div class="et-header-actions">
        <button class="et-header-btn" id="et-btn-refresh" title="Refresh (re-scrape)">🔄</button>
        <button class="et-header-btn" id="et-btn-minimize" title="Minimize">━</button>
        <button class="et-header-btn" id="et-btn-close" title="Close">✕</button>
      </div>
    `;
    dashboardPanel.appendChild(header);

    // Event listeners for header buttons
    header.querySelector('#et-btn-refresh').addEventListener('click', async () => {
      showLoading();
      try {
        await chrome.runtime.sendMessage({ type: 'TRIGGER_SYNC' });
        // Dashboard will be updated via refresh() after scrape completes
        setTimeout(() => refresh(), 3000);
      } catch (err) {
        console.error(`${LOG_PREFIX} Refresh error:`, err);
      }
    });

    header.querySelector('#et-btn-minimize').addEventListener('click', () => toggle());
    header.querySelector('#et-btn-close').addEventListener('click', () => toggle());

    // Tabs
    const tabs = document.createElement('div');
    tabs.className = 'et-tabs';

    const tabDefinitions = [
      { id: 'urgent', label: '🔴 Urgent', key: 'urgent' },
      { id: 'upcoming', label: '🟠 Upcoming', key: 'upcoming' },
      { id: 'all', label: '📚 All', key: 'all' },
      { id: 'completed', label: '✅ Done', key: 'completed' },
      { id: 'stats', label: '📊 Stats', key: null },
      { id: 'ai', label: '🧠 AI', key: null },
    ];

    const counts = EduTrackComponents.getTabCounts(state.assessments || []);

    tabDefinitions.forEach(tabDef => {
      const tab = document.createElement('button');
      tab.className = `et-tab ${tabDef.id === currentTab ? 'active' : ''}`;
      tab.dataset.tab = tabDef.id;

      const countValue = tabDef.key ? (counts[tabDef.key] || 0) : '';
      tab.innerHTML = `${tabDef.label}${countValue !== '' ? `<span class="et-tab-count">${countValue}</span>` : ''}`;

      tab.addEventListener('click', () => switchTab(tabDef.id));
      tabs.appendChild(tab);
    });

    dashboardPanel.appendChild(tabs);

    // Content area
    const content = document.createElement('div');
    content.className = 'et-content';
    content.id = 'et-content';

    const tabContent = EduTrackComponents.renderTabContent(currentTab, state.assessments || []);
    content.appendChild(tabContent);

    dashboardPanel.appendChild(content);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'et-footer';
    footer.innerHTML = `
      <span>EduTrack Pro v2.0</span>
      <span class="et-footer-sync" id="et-last-sync">Last sync: never</span>
    `;

    footer.querySelector('#et-last-sync').addEventListener('click', async () => {
      showLoading();
      try {
        await chrome.runtime.sendMessage({ type: 'TRIGGER_SYNC' });
        setTimeout(() => refresh(), 3000);
      } catch (err) {
        console.error(`${LOG_PREFIX} Sync click error:`, err);
      }
    });

    dashboardPanel.appendChild(footer);

    root.appendChild(dashboardPanel);

    // Update last sync time
    updateLastSync();
  }

  // ─── Tab Switching ───

  function switchTab(tabName) {
    currentTab = tabName;

    // Update tab active states
    dashboardPanel.querySelectorAll('.et-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === tabName);
    });

    // Re-render content
    renderCurrentTab();
  }

  function renderCurrentTab() {
    // Debounce to prevent rapid re-renders
    clearTimeout(renderDebounceTimer);
    renderDebounceTimer = setTimeout(async () => {
      const content = dashboardPanel.querySelector('#et-content');
      if (!content) return;

      const data = await chrome.storage.local.get(['assessments']);
      const assessments = data.assessments || [];

      // Skip no-op re-render (same data + same tab)
      const hash = `${currentTab}_${assessments.length}_${assessments.map(a => a.id + a.markedDone).join(',')}`;
      if (hash === lastRenderHash) return;
      lastRenderHash = hash;

      content.innerHTML = '';
      const tabContent = EduTrackComponents.renderTabContent(currentTab, assessments);
      content.appendChild(tabContent);
    }, 300);
  }

  // ─── Toggle Visibility ───

  function toggle() {
    isVisible = !isVisible;

    if (isVisible) {
      dashboardPanel.classList.add('visible');
      floatingIcon.style.display = 'none';
      refresh(); // Refresh data when opening
    } else {
      dashboardPanel.classList.remove('visible');
      floatingIcon.style.display = 'flex';
      isStealthMode = false;
      dashboardPanel.classList.remove('stealth');
    }

    console.log(`${LOG_PREFIX} Dashboard ${isVisible ? 'opened' : 'closed'}`);
  }

  function stealth() {
    if (!isVisible) return;

    isStealthMode = !isStealthMode;
    dashboardPanel.classList.toggle('stealth', isStealthMode);
    console.log(`${LOG_PREFIX} Stealth mode ${isStealthMode ? 'on' : 'off'}`);
  }

  // ─── Refresh ───

  async function refresh() {
    if (!dashboardPanel) return;

    try {
      const data = await chrome.storage.local.get(['assessments', 'lastSyncTime']);
      const assessments = data.assessments || [];

      // Update subtitle count
      const subtitle = dashboardPanel.querySelector('.et-header-subtitle');
      if (subtitle) {
        subtitle.textContent = `${assessments.length} assessments`;
      }

      // Update tab counts
      const counts = EduTrackComponents.getTabCounts(assessments);
      dashboardPanel.querySelectorAll('.et-tab').forEach(tab => {
        const tabId = tab.dataset.tab;
        const countEl = tab.querySelector('.et-tab-count');
        if (countEl && counts[tabId] !== undefined) {
          countEl.textContent = counts[tabId];
        }
      });

      // Re-render current tab content
      renderCurrentTab();

      // Update badge
      updateBadge(assessments);

      // Update last sync
      if (data.lastSyncTime) {
        const syncEl = dashboardPanel.querySelector('#et-last-sync');
        if (syncEl) {
          const ago = getTimeAgo(new Date(data.lastSyncTime));
          syncEl.textContent = `Synced ${ago}`;
        }
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Refresh error:`, err);
    }
  }

  // ─── Update Dashboard State ───

  function update(state) {
    if (floatingIcon) {
      updateBadge(state.assessments || []);
    }
    if (isVisible) {
      refresh();
    }
  }

  // ─── Badge ───

  function updateBadge(assessments) {
    if (!floatingIcon) return;

    const badge = floatingIcon.querySelector('#et-urgent-badge');
    if (!badge) return;

    const now = Date.now();
    const urgentCount = assessments.filter(a => {
      if (a.markedDone || !a.dueDate) return false;
      const diff = new Date(a.dueDate).getTime() - now;
      return diff > 0 && diff <= 24 * 3600 * 1000;
    }).length;

    if (urgentCount > 0) {
      badge.textContent = urgentCount;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  // ─── Loading State ───

  function showLoading() {
    const content = dashboardPanel?.querySelector('#et-content');
    if (content) {
      content.innerHTML = '<div class="et-loading"><div class="et-spinner"></div></div>';
    }
  }

  // ─── Countdown Refresh ───

  function startCountdownRefresh() {
    // Refresh countdown timers every 60 seconds
    countdownInterval = setInterval(() => {
      if (isVisible && !isStealthMode) {
        renderCurrentTab();
      }
      // Update badge regardless
      chrome.storage.local.get(['assessments']).then(data => {
        updateBadge(data.assessments || []);
      }).catch(() => {});
    }, 60000);
  }

  // ─── Last Sync ───

  async function updateLastSync() {
    try {
      const data = await chrome.storage.local.get(['lastSyncTime']);
      if (data.lastSyncTime) {
        const syncEl = dashboardPanel?.querySelector('#et-last-sync');
        if (syncEl) {
          const ago = getTimeAgo(new Date(data.lastSyncTime));
          syncEl.textContent = `Synced ${ago}`;
        }
      }
    } catch {}
  }

  function getTimeAgo(date) {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  return { init, toggle, stealth, refresh, update };
})();
