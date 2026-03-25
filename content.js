/**
 * EduTrack Pro — Content Script Entry Point
 * Orchestrates all modules on the ERP portal
 */

(function () {
  'use strict';

  const LOG_PREFIX = '[EduTrack]';

  // Prevent double-initialization
  if (window.__edutrackInitialized) {
    console.log(`${LOG_PREFIX} Already initialized, skipping`);
    return;
  }
  window.__edutrackInitialized = true;

  console.log(`${LOG_PREFIX} Content script loaded on:`, window.location.href);

  // ─── State (scoped, not exposed to page context) ───
  const state = {
    isLoggedIn: false,
    studentId: null,
    assessments: [],
    adapter: null,
    dashboardVisible: false,
  };

  // ─── Scoped State Accessor (for dashboard module only) ───
  function getState() {
    return {
      isLoggedIn: state.isLoggedIn,
      studentId: state.studentId,
      assessments: [...state.assessments],
      dashboardVisible: state.dashboardVisible,
    };
  }

  // ─── Initialize ───
  async function initialize() {
    try {
      console.log(`${LOG_PREFIX} Initializing...`);

      // Load adapter config
      state.adapter = await EduTrackAdapterLoader.load('aurora');
      console.log(`${LOG_PREFIX} Adapter loaded:`, state.adapter.name);

      // Check if already logged in
      const url = window.location.href;
      if (url.includes(state.adapter.login.successUrlPattern)) {
        state.isLoggedIn = true;
        state.studentId = extractStudentId(url);
        console.log(`${LOG_PREFIX} Already logged in. Student ID:`, state.studentId);

        // Load cached assessments
        await loadCachedAssessments();

        // Initialize dashboard
        if (typeof EduTrackDashboard !== 'undefined') {
          EduTrackDashboard.init(state);
        }
      } else if (url.includes(state.adapter.login.url) || url.includes('/auth/login')) {
        console.log(`${LOG_PREFIX} On login page — waiting for credentials`);
      }

      // Listen for background messages
      setupMessageListener();

      // Set up keyboard shortcuts
      setupKeyboardShortcuts();

      // Expose scoped accessor for dashboard (not raw state)
      if (typeof EduTrackDashboard !== 'undefined') {
        EduTrackDashboard.__getState = getState;
      }

      console.log(`${LOG_PREFIX} Initialization complete`);
    } catch (err) {
      console.error(`${LOG_PREFIX} Initialization error:`, err);
    }
  }

  // ─── Extract Student ID from URL ───
  function extractStudentId(url) {
    try {
      const matches = url.match(/\/student\/([^\/\?]+)/);
      return matches ? matches[1] : null;
    } catch {
      return null;
    }
  }

  // ─── Load Cached Assessments ───
  async function loadCachedAssessments() {
    try {
      const data = await chrome.storage.local.get(['assessments']);
      if (data.assessments && Array.isArray(data.assessments)) {
        state.assessments = data.assessments;
        console.log(`${LOG_PREFIX} Loaded ${state.assessments.length} cached assessments`);
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} Cache load error:`, err);
    }
  }

  // ─── Message Listener ───
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      console.log(`${LOG_PREFIX} Content received message:`, message.type);

      switch (message.type) {
        case 'START_SCRAPE':
          handleStartScrape().then(sendResponse);
          return true;

        case 'START_LOGIN':
          handleStartLogin(message.payload).then(sendResponse);
          return true;

        case 'GET_STATE':
          sendResponse({ success: true, state: {
            isLoggedIn: state.isLoggedIn,
            studentId: state.studentId,
            assessmentCount: state.assessments.length
          }});
          return false;

        default:
          sendResponse({ success: false, error: 'Unknown message type' });
          return false;
      }
    });
  }

  // ─── Handle Login ───
  async function handleStartLogin({ username, password }) {
    try {
      if (!state.adapter) {
        return { success: false, error: 'Adapter not loaded' };
      }

      console.log(`${LOG_PREFIX} Starting automated login...`);
      const result = await EduTrackLogin.execute(state.adapter, username, password);

      if (result.success) {
        state.isLoggedIn = true;
        state.studentId = result.studentId;
        console.log(`${LOG_PREFIX} Login successful. Student ID:`, state.studentId);
      }

      return result;
    } catch (err) {
      console.error(`${LOG_PREFIX} Login error:`, err);
      return { success: false, error: err.message };
    }
  }

  // ─── Handle Scrape ───
  async function handleStartScrape() {
    try {
      if (!state.adapter) {
        return { success: false, error: 'Adapter not loaded' };
      }

      console.log(`${LOG_PREFIX} Starting assessment scrape...`);

      // Navigate to assessments if needed
      const navigated = await EduTrackNavigator.goToAssessments(state.adapter);
      if (!navigated) {
        console.warn(`${LOG_PREFIX} Navigation failed, attempting scrape on current page`);
      }

      // Scrape assessments
      const rawAssessments = await EduTrackScraper.scrapeAll(state.adapter);
      console.log(`${LOG_PREFIX} Raw scraped:`, rawAssessments.length, 'assessments');

      // Normalize and deduplicate
      const normalized = EduTrackNormalizer.process(rawAssessments);
      console.log(`${LOG_PREFIX} Normalized:`, normalized.length, 'unique assessments');

      // Update state
      state.assessments = normalized;

      // Send to background for storage + reminder scheduling
      const bgResponse = await chrome.runtime.sendMessage({
        type: 'ASSESSMENTS_SCRAPED',
        payload: normalized
      });

      // Update dashboard
      if (typeof EduTrackDashboard !== 'undefined') {
        EduTrackDashboard.update(state);
      }

      return { success: true, count: normalized.length };
    } catch (err) {
      console.error(`${LOG_PREFIX} Scrape error:`, err);
      return { success: false, error: err.message };
    }
  }

  // ─── Keyboard Shortcuts ───
  function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Backtick → toggle dashboard
      if (e.key === '`' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        const tag = e.target.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        e.preventDefault();
        if (typeof EduTrackDashboard !== 'undefined') {
          EduTrackDashboard.toggle();
        }
      }

      // ] → stealth mode
      if (e.key === ']' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        const tag = e.target.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        e.preventDefault();
        if (typeof EduTrackDashboard !== 'undefined') {
          EduTrackDashboard.stealth();
        }
      }
    });
  }

  // ─── Auto-Login on Login Page ───
  async function checkAutoLogin() {
    const url = window.location.href;
    if (url.includes('/auth/login')) {
      try {
        const data = await chrome.storage.local.get(['hasCredentials']);
        if (data.hasCredentials) {
          console.log(`${LOG_PREFIX} Credentials found, auto-login available`);
        }
      } catch (err) {
        console.error(`${LOG_PREFIX} Auto-login check error:`, err);
      }
    }
  }

  // ─── Global Error Handler (scoped to EduTrack) ───
  window.addEventListener('unhandledrejection', (event) => {
    if (event.reason && event.reason.stack && event.reason.stack.includes('EduTrack')) {
      console.error(`${LOG_PREFIX} Unhandled promise rejection:`, event.reason);
    }
  });

  // ─── Start ───
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initialize();
      checkAutoLogin();
    });
  } else {
    initialize();
    checkAutoLogin();
  }
})();
