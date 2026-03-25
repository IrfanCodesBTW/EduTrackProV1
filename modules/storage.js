/**
 * EduTrack Pro — Storage Module
 * Wrapper around chrome.storage.local for type-safe operations
 */

const EduTrackStorage = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Storage]';

  // ─── Assessment Operations ───

  async function saveAssessments(assessments) {
    try {
      await chrome.storage.local.set({
        assessments,
        lastSyncTime: new Date().toISOString(),
        assessmentCount: assessments.length
      });
      console.log(`${LOG_PREFIX} Saved ${assessments.length} assessments`);
      return true;
    } catch (err) {
      console.error(`${LOG_PREFIX} Save assessments error:`, err);
      return false;
    }
  }

  async function getAssessments() {
    try {
      const data = await chrome.storage.local.get(['assessments']);
      return data.assessments || [];
    } catch (err) {
      console.error(`${LOG_PREFIX} Get assessments error:`, err);
      return [];
    }
  }

  async function updateAssessment(id, updates) {
    try {
      const assessments = await getAssessments();
      const index = assessments.findIndex(a => a.id === id);
      if (index === -1) return false;

      assessments[index] = { ...assessments[index], ...updates, lastUpdated: new Date().toISOString() };
      await saveAssessments(assessments);
      return true;
    } catch (err) {
      console.error(`${LOG_PREFIX} Update assessment error:`, err);
      return false;
    }
  }

  // ─── Settings Operations ───

  async function saveSettings(settings) {
    try {
      await chrome.storage.local.set({ settings });
      console.log(`${LOG_PREFIX} Settings saved`);
      return true;
    } catch (err) {
      console.error(`${LOG_PREFIX} Save settings error:`, err);
      return false;
    }
  }

  async function getSettings() {
    try {
      const data = await chrome.storage.local.get(['settings']);
      return data.settings || {
        syncInterval: 30,
        reminder24h: true,
        reminder2h: true,
        reminder30m: true,
        adapter: 'aurora'
      };
    } catch (err) {
      console.error(`${LOG_PREFIX} Get settings error:`, err);
      return {};
    }
  }

  // ─── Sync Metadata ───

  async function getLastSyncTime() {
    try {
      const data = await chrome.storage.local.get(['lastSyncTime']);
      return data.lastSyncTime || null;
    } catch {
      return null;
    }
  }

  // ─── General Operations ───

  async function get(keys) {
    try {
      return await chrome.storage.local.get(keys);
    } catch (err) {
      console.error(`${LOG_PREFIX} Get error:`, err);
      return {};
    }
  }

  async function set(data) {
    try {
      await chrome.storage.local.set(data);
      return true;
    } catch (err) {
      console.error(`${LOG_PREFIX} Set error:`, err);
      return false;
    }
  }

  async function clearAll() {
    try {
      await chrome.storage.local.clear();
      console.log(`${LOG_PREFIX} All storage cleared`);
      return true;
    } catch (err) {
      console.error(`${LOG_PREFIX} Clear error:`, err);
      return false;
    }
  }

  async function getUsage() {
    return new Promise((resolve) => {
      chrome.storage.local.getBytesInUse(null, (bytes) => {
        resolve({
          bytes,
          kb: (bytes / 1024).toFixed(2),
          mb: (bytes / (1024 * 1024)).toFixed(4)
        });
      });
    });
  }

  return {
    saveAssessments,
    getAssessments,
    updateAssessment,
    saveSettings,
    getSettings,
    getLastSyncTime,
    get,
    set,
    clearAll,
    getUsage
  };
})();
