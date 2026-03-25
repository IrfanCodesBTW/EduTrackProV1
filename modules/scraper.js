/**
 * EduTrack Pro — Scraper Module
 * Extracts assessment data from portal tables
 * Handles React SPA rendering, lazy loading, tabs, pagination
 */

const EduTrackScraper = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Scraper]';

  /**
   * Scrape all assessments from both Ongoing and All tabs
   * @param {Object} adapter - Portal adapter config
   * @returns {Promise<Array>} Raw assessment objects
   */
  async function scrapeAll(adapter) {
    const { tabs, retryConfig } = adapter.scraping;
    let allAssessments = [];

    try {
      // Scrape "Ongoing" tab
      console.log(`${LOG_PREFIX} Switching to Ongoing tab...`);
      const ongoingClicked = await clickTab(tabs, 'ongoing');
      if (ongoingClicked) {
        await delay(tabs.waitAfterTabClickMs || 2000);
        const ongoingData = await scrapeTableWithPagination(adapter, retryConfig);
        console.log(`${LOG_PREFIX} Ongoing tab: ${ongoingData.length} assessments`);
        allAssessments.push(...ongoingData.map(a => ({ ...a, source: 'ongoing' })));
      } else {
        console.warn(`${LOG_PREFIX} Ongoing tab not found, scraping current view`);
        const currentData = await scrapeTableWithPagination(adapter, retryConfig);
        allAssessments.push(...currentData);
      }

      // Scrape "All" tab
      console.log(`${LOG_PREFIX} Switching to All tab...`);
      const allClicked = await clickTab(tabs, 'all');
      if (allClicked) {
        await delay(tabs.waitAfterTabClickMs || 2000);
        const allData = await scrapeTableWithPagination(adapter, retryConfig);
        console.log(`${LOG_PREFIX} All tab: ${allData.length} assessments`);
        allAssessments.push(...allData.map(a => ({ ...a, source: 'all' })));
      }

      console.log(`${LOG_PREFIX} Total raw scraped: ${allAssessments.length} assessments`);
      return allAssessments;

    } catch (err) {
      console.error(`${LOG_PREFIX} Scrape error:`, err);
      return allAssessments; // Return whatever we got
    }
  }

  /**
   * Click a specific tab (Ongoing / All)
   */
  async function clickTab(tabConfig, tabType) {
    const { containerSelector, tabSelector, tabLabels } = tabConfig;
    const labels = tabLabels[tabType] || [];

    try {
      // Find tab container
      const containers = containerSelector.split(',').map(s => s.trim());
      let tabContainer = null;

      for (const sel of containers) {
        try { tabContainer = document.querySelector(sel); if (tabContainer) break; }
        catch { continue; }
      }

      const searchRoot = tabContainer || document;

      // Find tab button by label
      const tabSelectors = tabSelector.split(',').map(s => s.trim());
      for (const sel of tabSelectors) {
        try {
          const tabs = searchRoot.querySelectorAll(sel);
          for (const tab of tabs) {
            const text = tab.textContent.trim();
            if (labels.some(label => text.toLowerCase().includes(label.toLowerCase()))) {
              tab.click();
              tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              console.log(`${LOG_PREFIX} Clicked tab: "${text}"`);
              return true;
            }
          }
        } catch { continue; }
      }

      return false;
    } catch (err) {
      console.error(`${LOG_PREFIX} Tab click error:`, err);
      return false;
    }
  }

  /**
   * Scrape the current table view with retry, then collect data across all pages
   */
  async function scrapeTableWithPagination(adapter, retryConfig) {
    const maxRetries = retryConfig?.maxRetries || 3;
    let retryDelay = retryConfig?.retryDelayMs || 2000;
    const backoffMultiplier = retryConfig?.backoffMultiplier || 1.5;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      console.log(`${LOG_PREFIX} Scrape attempt ${attempt}/${maxRetries}`);

      // Wait for table to appear
      const tableReady = await waitForTable(adapter.scraping.table, 5000);
      if (!tableReady) {
        console.warn(`${LOG_PREFIX} Table not found (attempt ${attempt})`);
        if (attempt < maxRetries) {
          await delay(retryDelay);
          retryDelay *= backoffMultiplier;
          continue;
        }
        return [];
      }

      // Scroll to load all lazy-loaded rows on current page
      await scrollToLoadAll(adapter.scraping);

      // Extract data from current page
      let allPageData = extractTableData(adapter.scraping);

      if (allPageData.length > 0) {
        // Now handle pagination — collect data from subsequent pages
        if (adapter.scraping.pagination?.nextSelector) {
          const additionalData = await collectPaginatedData(adapter.scraping);
          allPageData.push(...additionalData);
        }
        return allPageData;
      }

      console.warn(`${LOG_PREFIX} No data extracted (attempt ${attempt})`);
      if (attempt < maxRetries) {
        await delay(retryDelay);
        retryDelay *= backoffMultiplier;
      }
    }

    return [];
  }

  /**
   * Click through pagination and collect data from each page
   */
  async function collectPaginatedData(scrapingConfig) {
    const { pagination } = scrapingConfig;
    const { nextSelector, hasMoreIndicator } = pagination;
    const allData = [];
    let pageCount = 0;
    const maxPages = 20; // Safety limit

    while (pageCount < maxPages) {
      try {
        const hasMore = hasMoreIndicator
          ? document.querySelector(hasMoreIndicator)
          : null;

        const nextBtn = document.querySelector(nextSelector);
        if (!nextBtn || nextBtn.disabled || (hasMoreIndicator && !hasMore)) {
          break;
        }

        nextBtn.click();
        pageCount++;
        console.log(`${LOG_PREFIX} Navigated to page ${pageCount + 1}`);

        await delay(1500);

        // Wait for new content to render
        await waitForTable(scrapingConfig.table, 3000);

        // Scroll to load lazy content on this page
        await scrollToLoadAll(scrapingConfig);

        // Extract data from this page
        const pageData = extractTableData(scrapingConfig);
        console.log(`${LOG_PREFIX} Page ${pageCount + 1}: ${pageData.length} rows`);
        allData.push(...pageData);
      } catch (err) {
        console.warn(`${LOG_PREFIX} Pagination error on page ${pageCount + 1}:`, err);
        break;
      }
    }

    return allData;
  }

  /**
   * Wait for a table element to be present and have rows
   */
  function waitForTable(tableConfig, timeoutMs) {
    return new Promise((resolve) => {
      const selectors = tableConfig.containerSelector.split(',').map(s => s.trim());
      const rowSelectors = tableConfig.rowSelector.split(',').map(s => s.trim());
      const startTime = Date.now();

      const check = () => {
        for (const tableSel of selectors) {
          try {
            const table = document.querySelector(tableSel);
            if (!table) continue;

            for (const rowSel of rowSelectors) {
              const rows = table.querySelectorAll(rowSel);
              if (rows.length > 0) {
                resolve(true);
                return;
              }
            }
          } catch { continue; }
        }

        if (Date.now() - startTime > timeoutMs) {
          resolve(false);
          return;
        }

        requestAnimationFrame(check);
      };

      check();
    });
  }

  /**
   * Scroll the table container to trigger lazy-loaded rows
   * Fixed: re-reads scrollHeight inside loop, has max-iteration safety
   */
  async function scrollToLoadAll(scrapingConfig) {
    const { pagination } = scrapingConfig;

    // Try scrolling the table container
    const containerSel = pagination?.scrollContainer || scrapingConfig.table.containerSelector;
    const selectors = containerSel.split(',').map(s => s.trim());

    let container = null;
    for (const sel of selectors) {
      try {
        container = document.querySelector(sel);
        if (container) break;
      } catch { continue; }
    }

    if (!container) {
      container = document.querySelector('.MuiTableBody-root')?.parentElement || document.body;
    }

    // Scroll incrementally to trigger lazy loads
    const step = 500;
    let currentScroll = 0;
    let maxIterations = 100; // Safety: prevent infinite loops
    let iterations = 0;

    while (iterations < maxIterations) {
      const currentHeight = container.scrollHeight; // Re-read each iteration
      if (currentScroll >= currentHeight) break;

      container.scrollTop = currentScroll;
      await delay(200);
      currentScroll += step;
      iterations++;
    }

    // Scroll back to top
    container.scrollTop = 0;
    await delay(300);

    if (iterations >= maxIterations) {
      console.warn(`${LOG_PREFIX} Scroll load hit max iterations (${maxIterations})`);
    }
  }

  /**
   * Extract data from all visible table rows
   */
  function extractTableData(scrapingConfig) {
    const { table, fields, actionLink } = scrapingConfig;
    const assessments = [];

    // Find table container
    const tableSelectors = table.containerSelector.split(',').map(s => s.trim());
    let tableEl = null;
    for (const sel of tableSelectors) {
      try { tableEl = document.querySelector(sel); if (tableEl) break; }
      catch { continue; }
    }

    if (!tableEl) {
      console.error(`${LOG_PREFIX} Table element not found`);
      return [];
    }

    // Find rows
    const rowSelectors = table.rowSelector.split(',').map(s => s.trim());
    let rows = [];
    for (const sel of rowSelectors) {
      try {
        const found = tableEl.querySelectorAll(sel);
        if (found.length > 0) { rows = Array.from(found); break; }
      } catch { continue; }
    }

    console.log(`${LOG_PREFIX} Found ${rows.length} rows`);

    // Extract data from each row
    for (const row of rows) {
      try {
        const assessment = extractRowData(row, fields, table.cellSelector, actionLink);
        if (assessment && assessment.name) {
          // Add source URL
          assessment.source_url = window.location.href;
          assessments.push(assessment);
        }
      } catch (err) {
        console.warn(`${LOG_PREFIX} Row extraction error:`, err);
      }
    }

    return assessments;
  }

  /**
   * Extract data from a single table row
   */
  function extractRowData(row, fieldConfig, cellSelector, actionLinkConfig) {
    // Get cells
    const cellSelectors = cellSelector.split(',').map(s => s.trim());
    let cells = [];
    for (const sel of cellSelectors) {
      try {
        const found = row.querySelectorAll(sel);
        if (found.length > 0) { cells = Array.from(found); break; }
      } catch { continue; }
    }

    if (cells.length === 0) return null;

    // Extract each field
    const data = {};

    for (const [fieldName, fieldConf] of Object.entries(fieldConfig)) {
      let value = '';

      // Try by index first
      if (fieldConf.index !== undefined && cells[fieldConf.index]) {
        value = cells[fieldConf.index].textContent.trim();
      }

      // Fallback to selector
      if (!value && fieldConf.fallbackSelector) {
        const selectors = fieldConf.fallbackSelector.split(',').map(s => s.trim());
        for (const sel of selectors) {
          try {
            const el = row.querySelector(sel);
            if (el) { value = el.textContent.trim(); break; }
          } catch { continue; }
        }
      }

      data[fieldName] = value;
    }

    // Extract action link
    if (actionLinkConfig) {
      try {
        const linkSelectors = actionLinkConfig.selector.split(',').map(s => s.trim());
        for (const sel of linkSelectors) {
          const linkEl = row.querySelector(sel);
          if (linkEl) {
            data.actionLink = linkEl.getAttribute(actionLinkConfig.hrefAttribute || 'href') || '';
            if (data.actionLink && !data.actionLink.startsWith('http')) {
              data.actionLink = new URL(data.actionLink, window.location.origin).href;
            }
            break;
          }
        }
      } catch {
        data.actionLink = '';
      }
    }

    return data;
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  return { scrapeAll };
})();
