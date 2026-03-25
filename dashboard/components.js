/**
 * EduTrack Pro — Dashboard Components
 * Renders assessment cards, tabs, stats, and empty states
 */

const EduTrackComponents = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack UI]';

  // ─── Type Badge Styling ───
  const TYPE_CLASSES = {
    'QUIZ': 'et-type-quiz',
    'ASSIGNMENT': 'et-type-assignment',
    'LAB': 'et-type-lab',
    'EXAM': 'et-type-exam',
    'PROJECT': 'et-type-project',
    'PRESENTATION': 'et-type-presentation',
    'MIDTERM': 'et-type-midterm',
    'FINAL': 'et-type-final',
    'OTHER': 'et-type-other',
  };

  // ─── Countdown ───

  function getCountdown(dueDate) {
    if (!dueDate) return { text: 'No deadline', class: 'et-countdown-done', ms: Infinity };

    const now = Date.now();
    const due = new Date(dueDate).getTime();
    const diff = due - now;

    if (diff <= 0) return { text: 'Past due', class: 'et-countdown-done', ms: diff };

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    let text, cssClass;

    if (days > 7) {
      text = `${days}d left`;
      cssClass = 'et-countdown-safe';
    } else if (days >= 1) {
      text = `${days}d ${hours % 24}h left`;
      cssClass = days <= 2 ? 'et-countdown-upcoming' : 'et-countdown-safe';
    } else if (hours >= 1) {
      text = `${hours}h ${minutes % 60}m left`;
      cssClass = hours <= 2 ? 'et-countdown-urgent' : 'et-countdown-upcoming';
    } else {
      text = `${minutes}m left`;
      cssClass = 'et-countdown-urgent';
    }

    return { text, class: cssClass, ms: diff };
  }

  // ─── Assessment Card ───

  function renderCard(assessment, options = {}) {
    const countdown = getCountdown(assessment.dueDate);
    const typeClass = TYPE_CLASSES[assessment.type] || 'et-type-other';

    let urgencyClass = '';
    if (assessment.markedDone) {
      urgencyClass = 'completed';
    } else if (countdown.ms <= 24 * 3600 * 1000 && countdown.ms > 0) {
      urgencyClass = 'urgent';
    } else if (countdown.ms <= 7 * 24 * 3600 * 1000 && countdown.ms > 0) {
      urgencyClass = 'upcoming';
    }

    const card = document.createElement('div');
    card.className = `et-card ${urgencyClass}`;
    card.dataset.id = assessment.id;

    card.innerHTML = `
      <div class="et-card-header">
        <span class="et-card-title">${escapeHtml(assessment.name)}</span>
        <span class="et-card-type ${typeClass}">${assessment.type}</span>
      </div>
      <div class="et-card-course">📚 ${escapeHtml(assessment.course || 'Unknown Course')}</div>
      <div class="et-card-meta">
        <span class="et-card-countdown ${countdown.class}">${countdown.text}</span>
        <div class="et-card-actions">
          ${assessment.actionLink ? `<button class="et-card-btn" data-action="open" data-link="${escapeHtml(assessment.actionLink)}" title="Open in portal">🔗</button>` : ''}
          <button class="et-card-btn ${assessment.markedDone ? 'done' : ''}" data-action="toggle-done" data-id="${assessment.id}" title="Mark as done">${assessment.markedDone ? '✅' : '☐'}</button>
          <button class="et-card-btn" data-action="sync" data-id="${assessment.id}" title="Sync to Notion">📤</button>
        </div>
      </div>
    `;

    // Event listeners
    card.querySelectorAll('.et-card-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;

        if (action === 'open' && btn.dataset.link) {
          window.open(btn.dataset.link, '_blank');
        } else if (action === 'toggle-done') {
          handleToggleDone(assessment.id);
        } else if (action === 'sync') {
          handleSyncSingle(assessment.id);
        }
      });
    });

    return card;
  }

  // ─── Tab Content ───

  function renderTabContent(tabName, assessments) {
    const container = document.createElement('div');
    container.className = 'et-tab-content';

    const now = Date.now();
    let filtered = [];

    switch (tabName) {
      case 'urgent':
        filtered = assessments.filter(a => {
          if (a.markedDone || !a.dueDate) return false;
          const diff = new Date(a.dueDate).getTime() - now;
          return diff > 0 && diff <= 24 * 3600 * 1000;
        });
        break;

      case 'upcoming':
        filtered = assessments.filter(a => {
          if (a.markedDone || !a.dueDate) return false;
          const diff = new Date(a.dueDate).getTime() - now;
          return diff > 0 && diff <= 7 * 24 * 3600 * 1000;
        });
        break;

      case 'all':
        filtered = assessments.filter(a => !a.markedDone);
        break;

      case 'completed':
        filtered = assessments.filter(a => a.markedDone);
        break;

      case 'stats':
        return renderStats(assessments);

      case 'ai':
        return renderAIPanel(assessments);

      default:
        filtered = assessments;
    }

    if (filtered.length === 0) {
      container.appendChild(renderEmpty(tabName));
    } else {
      filtered.forEach(a => {
        container.appendChild(renderCard(a));
      });
    }

    return container;
  }

  // ─── Stats View ───

  function renderStats(assessments) {
    const container = document.createElement('div');
    container.className = 'et-stats';

    const total = assessments.length;
    const completed = assessments.filter(a => a.markedDone).length;
    const pending = total - completed;
    const now = Date.now();
    const urgent = assessments.filter(a => {
      if (a.markedDone || !a.dueDate) return false;
      const diff = new Date(a.dueDate).getTime() - now;
      return diff > 0 && diff <= 24 * 3600 * 1000;
    }).length;
    const overdue = assessments.filter(a => {
      if (a.markedDone || !a.dueDate) return false;
      return new Date(a.dueDate).getTime() < now;
    }).length;

    // Completion rate
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Type breakdown
    const typeCounts = {};
    assessments.forEach(a => {
      typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
    });

    // Subject breakdown
    const subjectCounts = {};
    assessments.forEach(a => {
      const course = a.course || 'Unknown';
      subjectCounts[course] = (subjectCounts[course] || 0) + 1;
    });

    container.innerHTML = `
      <div class="et-stat-row">
        <span class="et-stat-label">📊 Total Assessments</span>
        <span class="et-stat-value">${total}</span>
      </div>
      <div class="et-stat-row">
        <span class="et-stat-label">✅ Completed</span>
        <span class="et-stat-value" style="color: #00e676;">${completed}</span>
      </div>
      <div class="et-stat-row">
        <span class="et-stat-label">⏳ Pending</span>
        <span class="et-stat-value" style="color: #ff9f43;">${pending}</span>
      </div>
      <div class="et-stat-row">
        <span class="et-stat-label">🔴 Urgent (< 24h)</span>
        <span class="et-stat-value" style="color: #ff6b6b;">${urgent}</span>
      </div>
      <div class="et-stat-row">
        <span class="et-stat-label">⚠️ Overdue</span>
        <span class="et-stat-value" style="color: #ff6b6b;">${overdue}</span>
      </div>

      <div style="margin-top: 12px; padding: 12px 14px; background: rgba(30,30,60,0.4); border-radius: 10px; border: 1px solid rgba(100,100,200,0.08);">
        <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
          <span class="et-stat-label">Completion Rate</span>
          <span class="et-stat-value">${completionRate}%</span>
        </div>
        <div class="et-stat-bar">
          <div class="et-stat-bar-fill" style="width: ${completionRate}%"></div>
        </div>
      </div>

      <div style="margin-top: 12px; padding: 12px 14px; background: rgba(30,30,60,0.4); border-radius: 10px; border: 1px solid rgba(100,100,200,0.08);">
        <div class="et-stat-label" style="margin-bottom: 8px;">📁 By Type</div>
        ${Object.entries(typeCounts).map(([type, count]) => `
          <div style="display: flex; justify-content: space-between; padding: 4px 0;">
            <span style="font-size: 12px; color: #9898b8;">${type}</span>
            <span style="font-size: 12px; font-weight: 600; color: #e8e8f0;">${count}</span>
          </div>
        `).join('')}
      </div>

      <div style="margin-top: 12px; padding: 12px 14px; background: rgba(30,30,60,0.4); border-radius: 10px; border: 1px solid rgba(100,100,200,0.08);">
        <div class="et-stat-label" style="margin-bottom: 8px;">📚 By Subject</div>
        ${Object.entries(subjectCounts).slice(0, 10).map(([subject, count]) => `
          <div style="display: flex; justify-content: space-between; padding: 4px 0;">
            <span style="font-size: 12px; color: #9898b8; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(subject)}</span>
            <span style="font-size: 12px; font-weight: 600; color: #e8e8f0;">${count}</span>
          </div>
        `).join('')}
      </div>
    `;

    return container;
  }

  // ─── Empty State ───

  function renderEmpty(tabName) {
    const emptyMessages = {
      urgent: { icon: '🎉', text: 'No urgent assessments! You\'re doing great!' },
      upcoming: { icon: '📅', text: 'No upcoming assessments in the next 7 days.' },
      all: { icon: '📭', text: 'No assessments found. Try syncing first.' },
      completed: { icon: '📝', text: 'No completed assessments yet.' },
    };

    const msg = emptyMessages[tabName] || { icon: '📭', text: 'Nothing here.' };

    const empty = document.createElement('div');
    empty.className = 'et-empty';
    empty.innerHTML = `
      <div class="et-empty-icon">${msg.icon}</div>
      <div class="et-empty-text">${msg.text}</div>
    `;

    return empty;
  }

  // ─── Tab Counts ───

  function getTabCounts(assessments) {
    const now = Date.now();
    return {
      urgent: assessments.filter(a => {
        if (a.markedDone || !a.dueDate) return false;
        const diff = new Date(a.dueDate).getTime() - now;
        return diff > 0 && diff <= 24 * 3600 * 1000;
      }).length,
      upcoming: assessments.filter(a => {
        if (a.markedDone || !a.dueDate) return false;
        const diff = new Date(a.dueDate).getTime() - now;
        return diff > 0 && diff <= 7 * 24 * 3600 * 1000;
      }).length,
      all: assessments.filter(a => !a.markedDone).length,
      completed: assessments.filter(a => a.markedDone).length,
    };
  }

  // ─── Action Handlers ───

  async function handleToggleDone(id) {
    try {
      const data = await chrome.storage.local.get(['assessments']);
      const assessments = data.assessments || [];
      const idx = assessments.findIndex(a => a.id === id);
      if (idx === -1) return;

      assessments[idx].markedDone = !assessments[idx].markedDone;
      assessments[idx].lastUpdated = new Date().toISOString();

      await chrome.storage.local.set({ assessments });

      // Refresh dashboard
      if (typeof EduTrackDashboard !== 'undefined') {
        EduTrackDashboard.refresh();
      }

      console.log(`${LOG_PREFIX} Toggled done for: ${assessments[idx].name}`);
    } catch (err) {
      console.error(`${LOG_PREFIX} Toggle done error:`, err);
    }
  }

  async function handleSyncSingle(id) {
    try {
      await chrome.runtime.sendMessage({ type: 'TRIGGER_NOTION_SYNC' });
      console.log(`${LOG_PREFIX} Sync triggered for assessment: ${id}`);
    } catch (err) {
      console.error(`${LOG_PREFIX} Single sync error:`, err);
    }
  }

  // ─── Utilities ───

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  return {
    renderCard,
    renderTabContent,
    renderStats,
    renderEmpty,
    getTabCounts,
    getCountdown
  };
})();

// ─── AI Panel (appended outside IIFE to use EduTrackAI) ───
(function() {
  // Monkey-patch AI tab rendering into EduTrackComponents
  const originalRenderTabContent = EduTrackComponents.renderTabContent;

  // renderAIPanel is called via the 'ai' case we added above
  // but we need to define it in scope. We'll override renderTabContent:
})();

// The renderAIPanel function referenced by the IIFE:
function renderAIPanel(assessments) {
  const container = document.createElement('div');
  container.className = 'et-ai-panel';

  container.innerHTML = `
    <div style="padding: 8px 0;">
      <div style="font-size: 14px; font-weight: 600; color: #1A1A1A; margin-bottom: 12px; font-family: inherit;">🧠 AI Assistant</div>

      <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px;">
        <button class="et-ai-btn" data-action="summarize" style="flex: 1; min-width: 100px; padding: 10px 12px; border-radius: 9999px; border: 1px solid #EAEAEA; background: #FFFFFF; color: #1A1A1A; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all 0.2s ease;">📋 Summarize</button>
        <button class="et-ai-btn" data-action="conflicts" style="flex: 1; min-width: 100px; padding: 10px 12px; border-radius: 9999px; border: 1px solid #EAEAEA; background: #FFFFFF; color: #1A1A1A; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all 0.2s ease;">⚠️ Conflicts</button>
        <button class="et-ai-btn" data-action="reminders" style="flex: 1; min-width: 100px; padding: 10px 12px; border-radius: 9999px; border: 1px solid #EAEAEA; background: #FFFFFF; color: #1A1A1A; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; transition: all 0.2s ease;">📅 Study Plan</button>
      </div>

      <div style="display: flex; gap: 8px; margin-bottom: 16px;">
        <input type="text" id="et-ai-input" placeholder="Ask anything about your assessments..." style="flex: 1; padding: 12px 16px; border-radius: 12px; border: 1px solid #EAEAEA; background: #F5F5F7; color: #1A1A1A; font-size: 13px; font-family: inherit; outline: none; transition: border-color 0.2s ease;">
        <button id="et-ai-send" style="padding: 12px 20px; border-radius: 9999px; border: none; background: #111111; color: #FFFFFF; font-size: 13px; font-weight: 600; cursor: pointer; font-family: inherit; transition: opacity 0.2s ease;">Ask</button>
      </div>

      <div id="et-ai-response" style="padding: 16px; background: #FFFFFF; border-radius: 16px; border: 1px solid #EAEAEA; font-size: 13px; color: #757575; min-height: 80px; white-space: pre-wrap; line-height: 1.6; font-family: inherit;">Click a quick action or type a question to get AI-powered insights about your assessments.</div>
    </div>
  `;

  // Wire up event listeners
  setTimeout(() => {
    const responseBox = container.querySelector('#et-ai-response');
    const input = container.querySelector('#et-ai-input');
    const sendBtn = container.querySelector('#et-ai-send');

    async function handleAIAction(action) {
      if (typeof EduTrackAI === 'undefined') {
        responseBox.textContent = '❌ AI engine not loaded. Open the ERP portal first.';
        return;
      }

      responseBox.innerHTML = '<div style="display:flex;align-items:center;gap:8px;"><div class="et-spinner" style="width:16px;height:16px;border-width:2px;"></div> Thinking...</div>';

      let result;
      try {
        switch (action) {
          case 'summarize': result = await EduTrackAI.summarize(assessments); break;
          case 'conflicts': result = await EduTrackAI.detectConflicts(assessments); break;
          case 'reminders': result = await EduTrackAI.getSmartReminders(assessments); break;
          default: result = await EduTrackAI.query(action, assessments); break;
        }
      } catch (err) {
        result = { success: false, error: err.message };
      }

      if (result && result.success) {
        responseBox.innerHTML = `<div style="color: #1A1A1A;">${result.response.replace(/\n/g, '<br>')}</div><div style="margin-top:12px;font-size:11px;color:#757575;">via ${result.provider || 'AI'}</div>`;
      } else {
        responseBox.textContent = `❌ ${result?.error || 'AI query failed. Check your API settings.'}`;
      }
    }

    container.querySelectorAll('.et-ai-btn').forEach(btn => {
      btn.addEventListener('click', () => handleAIAction(btn.dataset.action));
    });

    sendBtn?.addEventListener('click', () => {
      const query = input?.value?.trim();
      if (query) handleAIAction(query);
    });

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const query = input.value.trim();
        if (query) handleAIAction(query);
      }
    });
  }, 0);

  return container;
}
