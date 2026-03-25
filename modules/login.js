/**
 * EduTrack Pro — Login Automation Module
 * Handles automated login to portals using adapter config
 * Supports React SPAs with proper event dispatch
 */

const EduTrackLogin = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Login]';

  /**
   * Execute the login flow
   * @param {Object} adapter - Portal adapter config
   * @param {string} username
   * @param {string} password
   * @returns {Promise<{ success: boolean, studentId?: string, error?: string }>}
   */
  async function execute(adapter, username, password) {
    const { selectors, timeoutMs, redirectTimeoutMs, successUrlPattern } = adapter.login;

    try {
      console.log(`${LOG_PREFIX} Starting login for portal: ${adapter.name}`);

      // Step 1: Wait for login form to be ready
      const form = await waitForElements(selectors, timeoutMs || 15000);
      if (!form) {
        return { success: false, error: 'Login form not found within timeout' };
      }

      console.log(`${LOG_PREFIX} Login form detected`);

      // Step 2: Fill username
      await setReactInputValue(form.username, username);
      console.log(`${LOG_PREFIX} Username entered`);

      // Step 3. Fill password
      await setReactInputValue(form.password, password);
      console.log(`${LOG_PREFIX} Password entered`);

      // Step 4: Small delay for React state to settle
      await delay(300);

      // Step 5: Click submit
      form.submit.click();
      form.submit.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      console.log(`${LOG_PREFIX} Submit clicked`);

      // Step 6: Wait for redirect (login success)
      const redirected = await waitForUrlChange(
        successUrlPattern,
        redirectTimeoutMs || 10000
      );

      if (redirected) {
        const studentId = extractStudentId(window.location.href);
        console.log(`${LOG_PREFIX} Login successful — Student ID: ${studentId}`);
        return { success: true, studentId };
      }

      // Step 7: Check for error messages on page
      const errorMsg = detectLoginError();
      return {
        success: false,
        error: errorMsg || 'Login failed — no redirect detected'
      };

    } catch (err) {
      console.error(`${LOG_PREFIX} Login error:`, err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Wait for all login form elements to appear in DOM
   */
  function waitForElements(selectors, timeoutMs) {
    return new Promise((resolve) => {
      const startTime = Date.now();

      function check() {
        const username = document.querySelector(selectors.username);
        const password = document.querySelector(selectors.password);
        const submit = document.querySelector(selectors.submit);

        if (username && password && submit) {
          resolve({ username, password, submit });
          return;
        }

        if (Date.now() - startTime > timeoutMs) {
          console.warn(`${LOG_PREFIX} Form element timeout. Found:`, {
            username: !!username,
            password: !!password,
            submit: !!submit
          });
          resolve(null);
          return;
        }

        // Use MutationObserver for SPA detection
        requestAnimationFrame(check);
      }

      check();
    });
  }

  /**
   * Set input value in a React-compatible way
   * React overrides standard value setters, so we use the native setter
   */
  function setReactInputValue(element, value) {
    return new Promise((resolve) => {
      // Get the native input value setter
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value'
      ).set;

      // Set value using native setter
      nativeInputValueSetter.call(element, value);

      // Dispatch events that React listens to
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));

      // Also dispatch React's synthetic event trigger
      const reactEvent = new Event('input', { bubbles: true });
      Object.defineProperty(reactEvent, 'target', {
        writable: false,
        value: element
      });
      element.dispatchEvent(reactEvent);

      // Focus events for validation
      element.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
      element.dispatchEvent(new FocusEvent('blur', { bubbles: true }));

      setTimeout(resolve, 100);
    });
  }

  /**
   * Wait for URL to contain the success pattern
   */
  function waitForUrlChange(pattern, timeoutMs) {
    return new Promise((resolve) => {
      if (window.location.href.includes(pattern)) {
        resolve(true);
        return;
      }

      const startTime = Date.now();

      // Use MutationObserver on document for SPA navigation
      const observer = new MutationObserver(() => {
        if (window.location.href.includes(pattern)) {
          observer.disconnect();
          resolve(true);
        }
      });

      observer.observe(document, {
        subtree: true,
        childList: true,
        attributes: true
      });

      // Also poll URL for pushState navigations
      const interval = setInterval(() => {
        if (window.location.href.includes(pattern)) {
          clearInterval(interval);
          observer.disconnect();
          resolve(true);
          return;
        }

        if (Date.now() - startTime > timeoutMs) {
          clearInterval(interval);
          observer.disconnect();
          resolve(false);
        }
      }, 300);
    });
  }

  /**
   * Extract student ID from URL path
   */
  function extractStudentId(url) {
    try {
      const match = url.match(/\/student\/([^\/\?#]+)/);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  }

  /**
   * Look for error messages on the login page
   */
  function detectLoginError() {
    const errorSelectors = [
      '.error', '.alert-danger', '[class*="error"]', '[class*="Error"]',
      '.MuiAlert-root', '[role="alert"]', '.toast-error'
    ];

    for (const selector of errorSelectors) {
      const el = document.querySelector(selector);
      if (el && el.textContent.trim()) {
        return el.textContent.trim();
      }
    }
    return null;
  }

  /**
   * Simple delay helper
   */
  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  return { execute };
})();
