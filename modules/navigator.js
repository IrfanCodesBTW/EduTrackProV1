/**
 * EduTrack Pro — Navigator Module
 * Handles sidebar navigation to assessment pages using adapter config
 */

const EduTrackNavigator = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Nav]';

  /**
   * Navigate to the Assessments section via sidebar click
   * @param {Object} adapter - Portal adapter config
   * @returns {Promise<boolean>} success
   */
  async function goToAssessments(adapter) {
    const { sidebar } = adapter.navigation;

    try {
      console.log(`${LOG_PREFIX} Navigating to Assessments...`);

      // Step 1: Find sidebar container
      const sidebarEl = await findSidebarContainer(sidebar.containerSelector);
      if (!sidebarEl) {
        console.warn(`${LOG_PREFIX} Sidebar container not found, searching full document`);
      }

      const searchRoot = sidebarEl || document;

      // Step 2: Find assessment link/button in sidebar
      const assessmentItem = findAssessmentItem(searchRoot, sidebar);

      if (!assessmentItem) {
        console.error(`${LOG_PREFIX} Assessment menu item not found`);
        return false;
      }

      console.log(`${LOG_PREFIX} Found assessment item:`, assessmentItem.textContent.trim());

      // Step 3: Click the item
      assessmentItem.click();
      assessmentItem.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

      // Step 4: Wait for content to load
      const loaded = await waitForTableRender(
        adapter.scraping.table.containerSelector,
        sidebar.waitAfterClickMs || 3000
      );

      if (loaded) {
        console.log(`${LOG_PREFIX} Assessment page loaded`);
        return true;
      }

      console.warn(`${LOG_PREFIX} Table not detected after navigation, but proceeding`);
      return true; // Proceed anyway — scraper has its own retry logic

    } catch (err) {
      console.error(`${LOG_PREFIX} Navigation error:`, err);
      return false;
    }
  }

  /**
   * Find the sidebar container element
   */
  async function findSidebarContainer(selectorString) {
    const selectors = selectorString.split(',').map(s => s.trim());

    for (const selector of selectors) {
      try {
        const el = document.querySelector(selector);
        if (el) return el;
      } catch {
        continue;
      }
    }

    // Fallback: wait briefly for SPA sidebar render
    return new Promise((resolve) => {
      let attempts = 0;
      const check = () => {
        for (const selector of selectors) {
          try {
            const el = document.querySelector(selector);
            if (el) { resolve(el); return; }
          } catch { continue; }
        }
        attempts++;
        if (attempts > 10) { resolve(null); return; }
        setTimeout(check, 300);
      };
      check();
    });
  }

  /**
   * Find the Assessment menu item in the sidebar
   */
  function findAssessmentItem(root, sidebarConfig) {
    const { itemSelector, targetText } = sidebarConfig;
    const selectors = itemSelector.split(',').map(s => s.trim());

    for (const selector of selectors) {
      try {
        const items = root.querySelectorAll(selector);
        for (const item of items) {
          const text = item.textContent.trim().toLowerCase();
          for (const target of targetText) {
            if (text === target.toLowerCase() || text.includes(target.toLowerCase())) {
              return item;
            }
          }
        }
      } catch {
        continue;
      }
    }

    // Deep search: look for any clickable element with target text
    const allClickables = root.querySelectorAll('a, button, [role="menuitem"], [role="link"], li, span');
    for (const el of allClickables) {
      const text = el.textContent.trim().toLowerCase();
      for (const target of targetText) {
        if (text === target.toLowerCase()) {
          return el;
        }
      }
    }

    return null;
  }

  /**
   * Wait for a table/grid to render after navigation
   */
  function waitForTableRender(containerSelector, timeoutMs) {
    return new Promise((resolve) => {
      const selectors = containerSelector.split(',').map(s => s.trim());
      const startTime = Date.now();

      const observer = new MutationObserver(() => {
        for (const selector of selectors) {
          try {
            const table = document.querySelector(selector);
            if (table && table.children.length > 0) {
              observer.disconnect();
              resolve(true);
              return;
            }
          } catch { continue; }
        }
      });

      observer.observe(document.body, {
        childList: true,
        subtree: true
      });

      // Also poll for already-rendered tables
      const interval = setInterval(() => {
        for (const selector of selectors) {
          try {
            const table = document.querySelector(selector);
            if (table && table.children.length > 0) {
              clearInterval(interval);
              observer.disconnect();
              resolve(true);
              return;
            }
          } catch { continue; }
        }

        if (Date.now() - startTime > timeoutMs) {
          clearInterval(interval);
          observer.disconnect();
          resolve(false);
        }
      }, 500);
    });
  }

  return { goToAssessments };
})();
