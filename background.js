/**
 * EduTrack Pro — Background Service Worker
 * Handles: message routing, alarms, notifications, orchestration, AI queries
 */

const LOG_PREFIX = '[EduTrack BG]';

// ─── Scan Lock (prevents duplicate concurrent scans) ───
let scanInProgress = false;

// ─── Crypto Utilities (Web Crypto API) ───

async function deriveKey(passphrase, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptData(plaintext, passphrase) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(plaintext)
  );
  return {
    salt: Array.from(salt),
    iv: Array.from(iv),
    data: Array.from(new Uint8Array(ciphertext))
  };
}

async function decryptData(encrypted, passphrase) {
  const salt = new Uint8Array(encrypted.salt);
  const iv = new Uint8Array(encrypted.iv);
  const data = new Uint8Array(encrypted.data);
  const key = await deriveKey(passphrase, salt);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );
  return new TextDecoder().decode(decrypted);
}

// ─── Message Handler ───

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log(`${LOG_PREFIX} Received message:`, message.type);

  switch (message.type) {
    case 'SAVE_CREDENTIALS':
      handleSaveCredentials(message.payload).then(sendResponse);
      return true;

    case 'SAVE_NOTION_SETTINGS':
      handleSaveNotionSettings(message.payload).then(sendResponse);
      return true;

    case 'SAVE_SETTINGS':
      handleSaveSettings(message.payload).then(sendResponse);
      return true;

    case 'TRIGGER_SYNC':
      handleTriggerSync().then(sendResponse);
      return true;

    case 'TRIGGER_NOTION_SYNC':
      handleTriggerNotionSync().then(sendResponse);
      return true;

    case 'GET_CREDENTIALS':
      handleGetCredentials(message.payload).then(sendResponse);
      return true;

    case 'ASSESSMENTS_SCRAPED':
      handleAssessmentsScraped(message.payload).then(sendResponse);
      return true;

    case 'GET_ASSESSMENTS':
      handleGetAssessments().then(sendResponse);
      return true;

    case 'AI_QUERY':
      handleAIQuery(message.payload).then(sendResponse);
      return true;

    case 'SCRAPE_STATUS':
      console.log(`${LOG_PREFIX} Scrape status:`, message.payload);
      sendResponse({ success: true });
      return false;

    default:
      console.warn(`${LOG_PREFIX} Unknown message type:`, message.type);
      sendResponse({ success: false, error: 'Unknown message type' });
      return false;
  }
});

// ─── Handlers ───

async function handleSaveCredentials({ username, password, passphrase, portalUrl }) {
  try {
    const encryptedUsername = await encryptData(username, passphrase);
    const encryptedPassword = await encryptData(password, passphrase);

    await chrome.storage.local.set({
      encryptedCredentials: { username: encryptedUsername, password: encryptedPassword },
      portalUrl: portalUrl,
      hasCredentials: true
    });

    console.log(`${LOG_PREFIX} Credentials encrypted and saved`);
    return { success: true };
  } catch (err) {
    console.error(`${LOG_PREFIX} Credential save error:`, err);
    return { success: false, error: err.message };
  }
}

async function handleGetCredentials({ passphrase }) {
  try {
    const data = await chrome.storage.local.get(['encryptedCredentials', 'portalUrl']);
    if (!data.encryptedCredentials) {
      return { success: false, error: 'No credentials stored' };
    }

    const username = await decryptData(data.encryptedCredentials.username, passphrase);
    const password = await decryptData(data.encryptedCredentials.password, passphrase);

    return { success: true, username, password, portalUrl: data.portalUrl };
  } catch (err) {
    console.error(`${LOG_PREFIX} Credential decrypt error:`, err);
    return { success: false, error: 'Wrong passphrase or corrupted credentials' };
  }
}

async function handleSaveNotionSettings({ notionApiKey, notionParentPageId, backendUrl, passphrase }) {
  try {
    // Use user's main passphrase if provided, otherwise use a per-session derived key
    const encryptionKey = passphrase || await getNotionEncryptionKey();
    const encryptedKey = await encryptData(notionApiKey, encryptionKey);

    await chrome.storage.local.set({
      encryptedNotionKey: encryptedKey,
      notionParentPageId,
      backendUrl,
      hasNotionKey: true,
      // Store a flag indicating which encryption method was used
      notionKeyMethod: passphrase ? 'user-passphrase' : 'derived'

    });

    console.log(`${LOG_PREFIX} Notion settings saved`);
    return { success: true };
  } catch (err) {
    console.error(`${LOG_PREFIX} Notion settings save error:`, err);
    return { success: false, error: err.message };
  }
}

/**
 * Derive a Notion encryption key from the extension's install ID
 * Better than a hardcoded string — unique per installation
 */
async function getNotionEncryptionKey() {
  let data = await chrome.storage.local.get(['installId']);
  if (!data.installId) {
    // Generate a random install-specific ID
    const arr = crypto.getRandomValues(new Uint8Array(32));
    data.installId = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
    await chrome.storage.local.set({ installId: data.installId });
  }
  return `edutrack-notion-${data.installId.substring(0, 16)}`;
}

async function handleSaveSettings(settings) {
  try {
    await chrome.storage.local.set({ settings });

    // Update auto-sync alarm
    await chrome.alarms.clear('autoSync');
    if (settings.syncInterval > 0) {
      chrome.alarms.create('autoSync', {
        delayInMinutes: settings.syncInterval,
        periodInMinutes: settings.syncInterval
      });
      console.log(`${LOG_PREFIX} Auto-sync alarm set: every ${settings.syncInterval} min`);
    }

    console.log(`${LOG_PREFIX} Settings saved`);
    return { success: true };
  } catch (err) {
    console.error(`${LOG_PREFIX} Settings save error:`, err);
    return { success: false, error: err.message };
  }
}

async function handleTriggerSync() {
  // Prevent duplicate concurrent scans
  if (scanInProgress) {
    console.warn(`${LOG_PREFIX} Scan already in progress, skipping`);
    return { success: false, error: 'Scan already in progress' };
  }

  try {
    scanInProgress = true;

    // Find the ERP portal tab
    const tabs = await chrome.tabs.query({ url: 'https://erp.aurora.ac.in/*' });

    if (tabs.length === 0) {
      // Open the portal
      const data = await chrome.storage.local.get(['portalUrl']);
      const url = data.portalUrl || 'https://erp.aurora.ac.in';
      await chrome.tabs.create({ url, active: true });

      scanInProgress = false;
      return { success: true, message: 'Portal opened — sync will start after login' };
    }

    // Send scrape command to content script
    const response = await chrome.tabs.sendMessage(tabs[0].id, {
      type: 'START_SCRAPE'
    });

    scanInProgress = false;
    return response || { success: true };
  } catch (err) {
    scanInProgress = false;
    console.error(`${LOG_PREFIX} Trigger sync error:`, err);
    return { success: false, error: err.message };
  }
}

async function handleAssessmentsScraped(assessments) {
  try {
    if (!Array.isArray(assessments)) {
      return { success: false, error: 'Invalid assessments data' };
    }

    // Merge with existing: preserve user-set fields (markedDone, etc.)
    const existing = await chrome.storage.local.get(['assessments']);
    const existingMap = new Map();
    if (existing.assessments) {
      for (const a of existing.assessments) {
        existingMap.set(a.id, a);
      }
    }

    const merged = assessments.map(a => {
      const prev = existingMap.get(a.id);
      if (prev) {
        return {
          ...a,
          markedDone: prev.markedDone || false,
          syncedToNotion: prev.syncedToNotion || false,
          notionPageId: prev.notionPageId || null,
          reminderSet: true
        };
      }
      return a;
    });

    // Store assessments
    await chrome.storage.local.set({
      assessments: merged,
      lastSyncTime: new Date().toISOString()
    });

    console.log(`${LOG_PREFIX} Stored ${merged.length} assessments`);

    // Schedule reminders
    await scheduleReminders(merged);

    return { success: true, count: merged.length };
  } catch (err) {
    console.error(`${LOG_PREFIX} Assessment storage error:`, err);
    return { success: false, error: err.message };
  }
}

async function handleGetAssessments() {
  try {
    const data = await chrome.storage.local.get(['assessments', 'lastSyncTime']);
    return {
      success: true,
      assessments: data.assessments || [],
      lastSyncTime: data.lastSyncTime || null
    };
  } catch (err) {
    console.error(`${LOG_PREFIX} Get assessments error:`, err);
    return { success: false, error: err.message, assessments: [] };
  }
}

async function handleTriggerNotionSync() {
  try {
    const data = await chrome.storage.local.get([
      'assessments', 'encryptedNotionKey', 'notionParentPageId', 'backendUrl', 'notionKeyMethod'
    ]);

    if (!data.assessments || data.assessments.length === 0) {
      return { success: false, error: 'No assessments to sync' };
    }

    if (!data.encryptedNotionKey) {
      return { success: false, error: 'Notion API key not configured' };
    }

    // Decrypt using the correct method
    const encryptionKey = await getNotionEncryptionKey();
    const notionApiKey = await decryptData(data.encryptedNotionKey, encryptionKey);
    const backendUrl = data.backendUrl || 'http://localhost:8000';

    const response = await fetch(`${backendUrl}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assessments: data.assessments,
        notionApiKey,
        parentPageId: data.notionParentPageId
      })
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Backend error: ${response.status} — ${errBody}`);
    }

    const result = await response.json();
    console.log(`${LOG_PREFIX} Notion sync complete:`, result);

    return { success: true, count: result.synced || data.assessments.length };
  } catch (err) {
    console.error(`${LOG_PREFIX} Notion sync error:`, err);
    return { success: false, error: err.message };
  }
}

// ─── AI Query Handler ───

async function handleAIQuery({ query, assessments, provider, apiKey, ollamaUrl }) {
  try {
    if (!query) return { success: false, error: 'No query provided' };

    const systemPrompt = buildAISystemPrompt(assessments || []);

    if (provider === 'groq' && apiKey) {
      return await queryGroq(query, systemPrompt, apiKey);
    } else if (provider === 'ollama') {
      const url = ollamaUrl || 'http://localhost:11434';
      return await queryOllama(query, systemPrompt, url);
    }

    // Try Groq first, then Ollama fallback
    if (apiKey) {
      try {
        return await queryGroq(query, systemPrompt, apiKey);
      } catch {
        console.warn(`${LOG_PREFIX} Groq failed, falling back to Ollama`);
      }
    }

    try {
      const url = ollamaUrl || 'http://localhost:11434';
      return await queryOllama(query, systemPrompt, url);
    } catch {
      return { success: false, error: 'Both Groq and Ollama are unavailable' };
    }
  } catch (err) {
    console.error(`${LOG_PREFIX} AI query error:`, err);
    return { success: false, error: err.message };
  }
}

function buildAISystemPrompt(assessments) {
  const now = new Date().toISOString();
  const summary = assessments.map(a => {
    const status = a.markedDone ? 'DONE' : (a.dueDate && new Date(a.dueDate) < new Date() ? 'OVERDUE' : 'PENDING');
    return `- ${a.name} | ${a.type} | ${a.course || 'N/A'} | Due: ${a.dueDate || 'N/A'} | Status: ${status}`;
  }).join('\n');

  return `You are EduTrack Pro AI, a smart academic assistant for college students.
Current time: ${now}

Student's assessments:
${summary || '(No assessments loaded)'}

Instructions:
- Be concise, helpful, and student-friendly
- When detecting conflicts: look for assessments due within 2 hours of each other
- For summaries: group by urgency (overdue > due today > this week > later)
- For study advice: consider assessment type and time remaining
- Always mention specific assessment names and dates`;
}

async function queryGroq(query, systemPrompt, apiKey) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'llama3-8b-8192',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: query }
      ],
      temperature: 0.7,
      max_tokens: 1024
    })
  });

  if (!response.ok) throw new Error(`Groq API error: ${response.status}`);
  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content || 'No response from AI';

  return { success: true, response: reply, provider: 'groq' };
}

async function queryOllama(query, systemPrompt, baseUrl) {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'llama3',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: query }
      ],
      stream: false
    })
  });

  if (!response.ok) throw new Error(`Ollama error: ${response.status}`);
  const data = await response.json();
  const reply = data.message?.content || 'No response from AI';

  return { success: true, response: reply, provider: 'ollama' };
}

// ─── Reminder Scheduling ───

async function scheduleReminders(assessments) {
  const data = await chrome.storage.local.get(['settings']);
  const settings = data.settings || { reminder24h: true, reminder2h: true, reminder30m: true };

  // Clear existing reminder alarms
  const allAlarms = await chrome.alarms.getAll();
  for (const alarm of allAlarms) {
    if (alarm.name.startsWith('reminder_')) {
      await chrome.alarms.clear(alarm.name);
    }
  }

  const now = Date.now();
  let scheduledCount = 0;

  for (const assessment of assessments) {
    if (!assessment.dueDate || assessment.markedDone) continue;

    const dueTime = new Date(assessment.dueDate).getTime();
    if (isNaN(dueTime) || dueTime <= now) continue;

    const triggers = [];
    if (settings.reminder24h) triggers.push({ label: '24h', ms: 24 * 60 * 60 * 1000 });
    if (settings.reminder2h) triggers.push({ label: '2h', ms: 2 * 60 * 60 * 1000 });
    if (settings.reminder30m) triggers.push({ label: '30m', ms: 30 * 60 * 1000 });

    for (const trigger of triggers) {
      const alarmTime = dueTime - trigger.ms;
      if (alarmTime > now) {
        const alarmName = `reminder_${assessment.id}_${trigger.label}`;
        chrome.alarms.create(alarmName, { when: alarmTime });
        scheduledCount++;
      }
    }
  }

  console.log(`${LOG_PREFIX} Scheduled ${scheduledCount} reminders`);
}

// ─── Alarm Handler ───

chrome.alarms.onAlarm.addListener(async (alarm) => {
  console.log(`${LOG_PREFIX} Alarm fired:`, alarm.name);

  if (alarm.name === 'autoSync') {
    await handleTriggerSync();
    return;
  }

  if (alarm.name.startsWith('reminder_')) {
    const parts = alarm.name.split('_');
    const assessmentId = parts[1];
    const triggerLabel = parts[2];

    const data = await chrome.storage.local.get(['assessments']);
    const assessment = (data.assessments || []).find(a => a.id === assessmentId);

    if (!assessment) return;

    const timeLabel = {
      '24h': '24 hours',
      '2h': '2 hours',
      '30m': '30 minutes'
    }[triggerLabel] || triggerLabel;

    chrome.notifications.create(alarm.name, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `⏰ ${assessment.name}`,
      message: `${assessment.course} — Due in ${timeLabel}`,
      priority: 2,
      requireInteraction: true
    });

    // Store the action link for notification click
    await chrome.storage.local.set({
      [`notif_${alarm.name}`]: assessment.actionLink || ''
    });
  }
});

// ─── Notification Click ───

chrome.notifications.onClicked.addListener(async (notificationId) => {
  console.log(`${LOG_PREFIX} Notification clicked:`, notificationId);

  const data = await chrome.storage.local.get([`notif_${notificationId}`]);
  const link = data[`notif_${notificationId}`];

  if (link) {
    chrome.tabs.create({ url: link });
    await chrome.storage.local.remove([`notif_${notificationId}`]);
  }

  chrome.notifications.clear(notificationId);
});

// ─── Extension Install ───

chrome.runtime.onInstalled.addListener((details) => {
  console.log(`${LOG_PREFIX} Extension installed/updated:`, details.reason);

  if (details.reason === 'install') {
    // Generate install-specific ID for Notion key encryption
    const arr = crypto.getRandomValues(new Uint8Array(32));
    const installId = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');

    // Set default settings
    chrome.storage.local.set({
      installId,
      settings: {
        syncInterval: 30,
        reminder24h: true,
        reminder2h: true,
        reminder30m: true,
        adapter: 'aurora'
      }
    });
  }
});

console.log(`${LOG_PREFIX} Service worker initialized`);
