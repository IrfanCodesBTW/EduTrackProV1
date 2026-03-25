/**
 * EduTrack Pro — Popup Controller
 * Handles settings UI, credential storage, sync triggers, and dashboard view
 */

document.addEventListener('DOMContentLoaded', () => {
  const LOG_PREFIX = '[EduTrack Popup]';

  // ─── DOM Elements ───
  const elements = {
    // Tabs
    navTabs: document.querySelectorAll('.nav-tab'),
    tabContents: document.querySelectorAll('.tab-content'),

    // Dashboard
    statTotal: document.getElementById('statTotal'),
    statUrgent: document.getElementById('statUrgent'),
    statUpcoming: document.getElementById('statUpcoming'),
    statDone: document.getElementById('statDone'),
    assessmentList: document.getElementById('assessmentList'),
    lastSyncInfo: document.getElementById('lastSyncInfo'),

    // Credentials
    portalUrl: document.getElementById('portalUrl'),
    username: document.getElementById('username'),
    password: document.getElementById('password'),
    passphrase: document.getElementById('passphrase'),
    saveCredentials: document.getElementById('saveCredentials'),
    credentialMessage: document.getElementById('credentialMessage'),

    // Notion
    notionApiKey: document.getElementById('notionApiKey'),
    notionParentPageId: document.getElementById('notionParentPageId'),
    backendUrl: document.getElementById('backendUrl'),
    saveNotion: document.getElementById('saveNotion'),
    notionMessage: document.getElementById('notionMessage'),

    // Settings
    syncInterval: document.getElementById('syncInterval'),
    reminder24h: document.getElementById('reminder24h'),
    reminder2h: document.getElementById('reminder2h'),
    reminder30m: document.getElementById('reminder30m'),
    adapterSelect: document.getElementById('adapterSelect'),
    aiProvider: document.getElementById('aiProvider'),
    groqApiKey: document.getElementById('groqApiKey'),
    ollamaUrl: document.getElementById('ollamaUrl'),
    saveSettings: document.getElementById('saveSettings'),
    settingsMessage: document.getElementById('settingsMessage'),

    // Actions
    syncNow: document.getElementById('syncNow'),
    notionSyncNow: document.getElementById('notionSyncNow'),
    syncStatus: document.getElementById('syncStatus'),
    syncText: document.getElementById('syncText'),

    // Status
    statusIndicator: document.getElementById('statusIndicator'),
    footerStats: document.getElementById('footerStats'),
  };

  // ─── Tab Navigation ───
  elements.navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.tab;

      elements.navTabs.forEach(t => t.classList.remove('active'));
      elements.tabContents.forEach(tc => tc.classList.remove('active'));

      tab.classList.add('active');
      document.getElementById(`tab-${targetTab}`).classList.add('active');

      // Refresh dashboard when switching to it
      if (targetTab === 'dashboard') {
        loadDashboard();
      }
    });
  });

  // ─── Message Helper ───
  function showMessage(element, text, type = 'success') {
    element.textContent = text;
    element.className = `message ${type}`;
    setTimeout(() => {
      element.className = 'message';
    }, 4000);
  }

  // ─── Dashboard ───
  async function loadDashboard() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_ASSESSMENTS' });

      if (!response || !response.success) {
        elements.assessmentList.innerHTML = '<div class="empty-state">No assessments yet. Click "Sync Now" to start.</div>';
        return;
      }

      const assessments = response.assessments || [];
      const now = Date.now();

      // Compute stats
      const urgent = assessments.filter(a => {
        if (a.markedDone || !a.dueDate) return false;
        const diff = new Date(a.dueDate).getTime() - now;
        return diff > 0 && diff <= 24 * 3600 * 1000;
      }).length;

      const upcoming = assessments.filter(a => {
        if (a.markedDone || !a.dueDate) return false;
        const diff = new Date(a.dueDate).getTime() - now;
        return diff > 0 && diff <= 7 * 24 * 3600 * 1000;
      }).length;

      const done = assessments.filter(a => a.markedDone).length;

      // Update stat cards
      elements.statTotal.textContent = assessments.length;
      elements.statUrgent.textContent = urgent;
      elements.statUpcoming.textContent = upcoming;
      elements.statDone.textContent = done;

      // Render assessment list (top 8, sorted by due date)
      const pending = assessments
        .filter(a => !a.markedDone && a.dueDate)
        .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
        .slice(0, 8);

      if (pending.length === 0) {
        elements.assessmentList.innerHTML = '<div class="empty-state">🎉 All clear! No pending assessments.</div>';
      } else {
        elements.assessmentList.innerHTML = pending.map(a => {
          const diff = new Date(a.dueDate).getTime() - now;
          let countdown, urgencyClass;

          if (diff <= 0) {
            countdown = 'Past due';
            urgencyClass = 'item-overdue';
          } else if (diff <= 2 * 3600 * 1000) {
            countdown = `${Math.floor(diff / 60000)}m left`;
            urgencyClass = 'item-critical';
          } else if (diff <= 24 * 3600 * 1000) {
            countdown = `${Math.floor(diff / 3600000)}h left`;
            urgencyClass = 'item-urgent';
          } else {
            const days = Math.floor(diff / (24 * 3600 * 1000));
            countdown = `${days}d left`;
            urgencyClass = days <= 3 ? 'item-upcoming' : 'item-safe';
          }

          return `
            <div class="assessment-item ${urgencyClass}">
              <div class="assessment-info">
                <div class="assessment-name">${escapeHtml(a.name)}</div>
                <div class="assessment-course">${escapeHtml(a.course || 'Unknown')} · ${a.type || 'OTHER'}</div>
              </div>
              <div class="assessment-countdown">${countdown}</div>
            </div>
          `;
        }).join('');
      }

      // Update last sync time
      if (response.lastSyncTime) {
        const ago = getTimeAgo(new Date(response.lastSyncTime));
        elements.lastSyncInfo.textContent = `Last sync: ${ago}`;
      }

      // Update footer
      elements.footerStats.textContent = `${assessments.length} assessments tracked`;

    } catch (err) {
      console.error(`${LOG_PREFIX} Dashboard load error:`, err);
      elements.assessmentList.innerHTML = '<div class="empty-state">Error loading data</div>';
    }
  }

  // ─── Load Saved Settings ───
  async function loadSavedSettings() {
    try {
      const data = await chrome.storage.local.get([
        'portalUrl', 'hasCredentials', 'notionParentPageId',
        'backendUrl', 'settings', 'assessments', 'hasNotionKey'
      ]);

      if (data.portalUrl) {
        elements.portalUrl.value = data.portalUrl;
      }

      if (data.hasCredentials) {
        elements.username.placeholder = '••••• (saved)';
        elements.password.placeholder = '••••• (saved)';
        updateStatus(true);
      }

      if (data.hasNotionKey) {
        elements.notionApiKey.placeholder = '••••• (saved)';
      }

      if (data.notionParentPageId) {
        elements.notionParentPageId.value = data.notionParentPageId;
      }

      if (data.backendUrl) {
        elements.backendUrl.value = data.backendUrl;
      }

      if (data.settings) {
        const s = data.settings;
        if (s.syncInterval !== undefined) elements.syncInterval.value = s.syncInterval;
        if (s.reminder24h !== undefined) elements.reminder24h.checked = s.reminder24h;
        if (s.reminder2h !== undefined) elements.reminder2h.checked = s.reminder2h;
        if (s.reminder30m !== undefined) elements.reminder30m.checked = s.reminder30m;
        if (s.adapter) elements.adapterSelect.value = s.adapter;
        if (s.aiProvider) elements.aiProvider.value = s.aiProvider;
        if (s.groqApiKey) elements.groqApiKey.placeholder = '••••• (saved)';
        if (s.ollamaUrl) elements.ollamaUrl.value = s.ollamaUrl;
      }

      if (data.assessments) {
        const count = Array.isArray(data.assessments) ? data.assessments.length : 0;
        elements.footerStats.textContent = `${count} assessments tracked`;
      }

      console.log(`${LOG_PREFIX} Settings loaded`);
    } catch (err) {
      console.error(`${LOG_PREFIX} Failed to load settings:`, err);
    }
  }

  // ─── Status Indicator ───
  function updateStatus(connected) {
    const dot = elements.statusIndicator.querySelector('.status-dot');
    const text = elements.statusIndicator.querySelector('.status-text');
    if (connected) {
      dot.classList.add('connected');
      text.textContent = 'Ready';
    } else {
      dot.classList.remove('connected');
      text.textContent = 'Disconnected';
    }
  }

  // ─── Save Credentials ───
  elements.saveCredentials.addEventListener('click', async () => {
    const username = elements.username.value.trim();
    const password = elements.password.value.trim();
    const passphrase = elements.passphrase.value.trim();
    const portalUrl = elements.portalUrl.value.trim();

    if (!username || !password || !passphrase) {
      showMessage(elements.credentialMessage, 'All fields are required', 'error');
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'SAVE_CREDENTIALS',
        payload: { username, password, passphrase, portalUrl }
      });

      if (response && response.success) {
        showMessage(elements.credentialMessage, '✓ Credentials encrypted and saved');
        elements.username.value = '';
        elements.password.value = '';
        elements.passphrase.value = '';
        elements.username.placeholder = '••••• (saved)';
        elements.password.placeholder = '••••• (saved)';
        updateStatus(true);
      } else {
        showMessage(elements.credentialMessage, response?.error || 'Save failed', 'error');
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Save credentials error:`, err);
      showMessage(elements.credentialMessage, 'Failed to save credentials', 'error');
    }
  });

  // ─── Save Notion Settings ───
  elements.saveNotion.addEventListener('click', async () => {
    const notionApiKey = elements.notionApiKey.value.trim();
    const notionParentPageId = elements.notionParentPageId.value.trim();
    const backendUrl = elements.backendUrl.value.trim();

    if (!notionApiKey || !notionParentPageId) {
      showMessage(elements.notionMessage, 'API Key and Page ID are required', 'error');
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'SAVE_NOTION_SETTINGS',
        payload: { notionApiKey, notionParentPageId, backendUrl }
      });

      if (response && response.success) {
        showMessage(elements.notionMessage, '✓ Notion settings saved');
        elements.notionApiKey.value = '';
        elements.notionApiKey.placeholder = '••••• (saved)';
      } else {
        showMessage(elements.notionMessage, response?.error || 'Save failed', 'error');
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Save Notion error:`, err);
      showMessage(elements.notionMessage, 'Failed to save Notion settings', 'error');
    }
  });

  // ─── Save Settings ───
  elements.saveSettings.addEventListener('click', async () => {
    const settings = {
      syncInterval: parseInt(elements.syncInterval.value, 10),
      reminder24h: elements.reminder24h.checked,
      reminder2h: elements.reminder2h.checked,
      reminder30m: elements.reminder30m.checked,
      adapter: elements.adapterSelect.value,
      aiProvider: elements.aiProvider.value,
      groqApiKey: elements.groqApiKey.value.trim() || undefined,
      ollamaUrl: elements.ollamaUrl.value.trim() || 'http://localhost:11434',
    };

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        payload: settings
      });

      if (response && response.success) {
        showMessage(elements.settingsMessage, '✓ Settings saved');
        if (settings.groqApiKey) {
          elements.groqApiKey.value = '';
          elements.groqApiKey.placeholder = '••••• (saved)';
        }
      } else {
        showMessage(elements.settingsMessage, response?.error || 'Save failed', 'error');
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Save settings error:`, err);
      showMessage(elements.settingsMessage, 'Failed to save settings', 'error');
    }
  });

  // ─── Sync Now ───
  elements.syncNow.addEventListener('click', async () => {
    elements.syncNow.disabled = true;
    elements.syncStatus.classList.add('active');
    elements.syncText.textContent = 'Starting assessment sync...';

    try {
      const response = await chrome.runtime.sendMessage({ type: 'TRIGGER_SYNC' });

      if (response && response.success) {
        if (response.count !== undefined) {
          elements.syncText.textContent = `✓ Synced ${response.count} assessments`;
          elements.footerStats.textContent = `${response.count} assessments tracked`;
        } else {
          elements.syncText.textContent = response.message || '✓ Sync triggered';
        }
        // Refresh dashboard
        setTimeout(() => loadDashboard(), 1500);
      } else {
        elements.syncText.textContent = `✗ ${response?.error || 'Sync failed'}`;
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Sync error:`, err);
      elements.syncText.textContent = '✗ Sync failed — is the portal tab open?';
    }

    elements.syncNow.disabled = false;
    setTimeout(() => {
      elements.syncStatus.classList.remove('active');
    }, 5000);
  });

  // ─── Notion Sync Now ───
  elements.notionSyncNow.addEventListener('click', async () => {
    elements.notionSyncNow.disabled = true;
    elements.syncStatus.classList.add('active');
    elements.syncText.textContent = 'Pushing assessments to Notion...';

    try {
      const response = await chrome.runtime.sendMessage({ type: 'TRIGGER_NOTION_SYNC' });

      if (response && response.success) {
        elements.syncText.textContent = `✓ Pushed ${response.count || 0} assessments to Notion`;
      } else {
        elements.syncText.textContent = `✗ ${response?.error || 'Notion sync failed'}`;
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Notion sync error:`, err);
      elements.syncText.textContent = '✗ Notion sync failed — is the backend running?';
    }

    elements.notionSyncNow.disabled = false;
    setTimeout(() => {
      elements.syncStatus.classList.remove('active');
    }, 5000);
  });

  // ─── Utilities ───
  function getTimeAgo(date) {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
  }

  // ─── Initialize ───
  loadSavedSettings();
  loadDashboard();
  console.log(`${LOG_PREFIX} Popup initialized`);
});
