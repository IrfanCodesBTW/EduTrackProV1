/**
 * EduTrack Pro — Adapter Loader Module
 * Loads portal-specific configuration from JSON adapter files
 */

const EduTrackAdapterLoader = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Adapter]';
  const cache = {};

  /**
   * Load an adapter config by portal name
   * @param {string} portalName - e.g., 'aurora'
   * @returns {Promise<Object>} Adapter configuration
   */
  async function load(portalName) {
    if (cache[portalName]) {
      console.log(`${LOG_PREFIX} Returning cached adapter: ${portalName}`);
      return cache[portalName];
    }

    try {
      const url = chrome.runtime.getURL(`adapters/${portalName}.json`);
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`Failed to load adapter: ${response.status}`);
      }

      const config = await response.json();

      // Validate required fields
      validateAdapter(config);

      cache[portalName] = config;
      console.log(`${LOG_PREFIX} Loaded adapter: ${config.name}`);
      return config;
    } catch (err) {
      console.error(`${LOG_PREFIX} Load error for "${portalName}":`, err);
      throw err;
    }
  }

  /**
   * Validate adapter config has required structure
   */
  function validateAdapter(config) {
    const required = ['name', 'id', 'baseUrl', 'login', 'navigation', 'scraping'];
    for (const field of required) {
      if (!config[field]) {
        throw new Error(`Adapter missing required field: ${field}`);
      }
    }

    if (!config.login.selectors) {
      throw new Error('Adapter missing login selectors');
    }

    if (!config.scraping.table) {
      throw new Error('Adapter missing scraping table config');
    }
  }

  /**
   * Get list of available adapter names
   */
  function getAvailable() {
    return ['aurora']; // Extend as more adapters are added
  }

  return { load, getAvailable };
})();
