/**
 * EduTrack Pro — Notion Sync Module (Extension Side)
 * Sends assessments to the local FastAPI backend for Notion sync
 */

const EduTrackNotionSync = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Notion]';

  /**
   * Trigger Notion sync via background message
   */
  async function sync() {
    try {
      console.log(`${LOG_PREFIX} Triggering Notion sync...`);

      const response = await chrome.runtime.sendMessage({
        type: 'TRIGGER_NOTION_SYNC'
      });

      if (response && response.success) {
        console.log(`${LOG_PREFIX} Notion sync complete — ${response.count} items synced`);
        return { success: true, count: response.count };
      } else {
        console.error(`${LOG_PREFIX} Notion sync failed:`, response?.error);
        return { success: false, error: response?.error || 'Unknown error' };
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Notion sync error:`, err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Check if backend is reachable
   */
  async function checkBackendHealth() {
    try {
      const data = await chrome.storage.local.get(['backendUrl']);
      const backendUrl = data.backendUrl || 'http://localhost:8000';

      const response = await fetch(`${backendUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(5000)
      });

      if (response.ok) {
        const result = await response.json();
        console.log(`${LOG_PREFIX} Backend is healthy:`, result);
        return true;
      }

      return false;
    } catch {
      console.warn(`${LOG_PREFIX} Backend is not reachable`);
      return false;
    }
  }

  return { sync, checkBackendHealth };
})();
