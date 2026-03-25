/**
 * EduTrack Pro — AI Engine Module
 * Provides AI-powered insights: summarization, conflict detection, smart reminders
 * Supports Groq Cloud API and local Ollama (Llama3)
 */

const EduTrackAI = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack AI]';

  // ─── Prompt Templates ───

  const PROMPTS = {
    summarize: (assessments) => {
      const now = new Date().toISOString();
      const list = assessments.map(a => {
        const status = a.markedDone ? '✅ DONE' : (a.dueDate && new Date(a.dueDate) < new Date() ? '🔴 OVERDUE' : '⏳ PENDING');
        return `- ${a.name} | ${a.type} | ${a.course || 'N/A'} | Due: ${a.dueDate || 'N/A'} | ${status}`;
      }).join('\n');

      return `Summarize the following college assessments for a student. Group by urgency (overdue first, then due today, this week, later). Be concise.

Current time: ${now}

Assessments:
${list || 'No assessments found.'}`;
    },

    conflicts: (assessments) => {
      const active = assessments.filter(a => !a.markedDone && a.dueDate);
      const list = active.map(a =>
        `- ${a.name} | ${a.course || 'N/A'} | Start: ${a.startDate || 'N/A'} | Due: ${a.dueDate} | Duration: ${a.duration || 'N/A'}`
      ).join('\n');

      return `Analyze these assessments for scheduling conflicts. A conflict exists when two assessments overlap in time (their active windows intersect) or are due within 2 hours of each other. List ALL conflicts found. If none, say "No conflicts detected."

Assessments:
${list || 'No active assessments.'}`;
    },

    reminders: (assessments) => {
      const pending = assessments.filter(a => !a.markedDone && a.dueDate && new Date(a.dueDate) > new Date());
      const list = pending.map(a =>
        `- ${a.name} | ${a.type} | ${a.course || 'N/A'} | Due: ${a.dueDate} | Duration: ${a.duration || 'N/A'}`
      ).join('\n');

      return `Based on these upcoming assessments, suggest an optimal study/preparation schedule. Consider:
1. Assessment type (exams need more prep than quizzes)
2. Time until deadline
3. Likely preparation time needed

Be specific with time recommendations. Current time: ${new Date().toISOString()}

Assessments:
${list || 'No upcoming assessments.'}`;
    },

    query: (assessments, userQuery) => {
      const list = assessments.map(a => {
        const status = a.markedDone ? 'DONE' : (a.dueDate && new Date(a.dueDate) < new Date() ? 'OVERDUE' : 'PENDING');
        return `- ${a.name} | ${a.type} | ${a.course || 'N/A'} | Due: ${a.dueDate || 'N/A'} | Status: ${status} | Duration: ${a.duration || 'N/A'}`;
      }).join('\n');

      return `You are EduTrack Pro AI, a smart academic assistant. Answer the student's question based on their assessment data. Be concise and helpful.

Current time: ${new Date().toISOString()}

Student's assessments:
${list || '(No assessments loaded)'}

Student's question: ${userQuery}`;
    }
  };

  // ─── Public API ───

  /**
   * Send a natural language query about assessments
   */
  async function query(userQuery, assessments) {
    const prompt = PROMPTS.query(assessments || [], userQuery);
    return await sendToBackground(prompt, userQuery);
  }

  /**
   * Get a summary of all assessments grouped by urgency
   */
  async function summarize(assessments) {
    const prompt = PROMPTS.summarize(assessments || []);
    return await sendToBackground(prompt, 'Summarize my assessments');
  }

  /**
   * Detect scheduling conflicts between assessments
   */
  async function detectConflicts(assessments) {
    const prompt = PROMPTS.conflicts(assessments || []);
    return await sendToBackground(prompt, 'Check for scheduling conflicts');
  }

  /**
   * Get smart study/preparation reminders
   */
  async function getSmartReminders(assessments) {
    const prompt = PROMPTS.reminders(assessments || []);
    return await sendToBackground(prompt, 'Suggest study schedule');
  }

  /**
   * Send AI query to background for processing
   */
  async function sendToBackground(prompt, displayQuery) {
    try {
      // Get AI settings
      const data = await chrome.storage.local.get(['settings', 'assessments']);
      const settings = data.settings || {};

      const response = await chrome.runtime.sendMessage({
        type: 'AI_QUERY',
        payload: {
          query: prompt,
          assessments: data.assessments || [],
          provider: settings.aiProvider || 'auto',
          apiKey: settings.groqApiKey || '',
          ollamaUrl: settings.ollamaUrl || 'http://localhost:11434'
        }
      });

      if (response && response.success) {
        console.log(`${LOG_PREFIX} AI response received via ${response.provider}`);
        return {
          success: true,
          response: response.response,
          provider: response.provider,
          query: displayQuery
        };
      }

      return {
        success: false,
        error: response?.error || 'AI query failed',
        query: displayQuery
      };
    } catch (err) {
      console.error(`${LOG_PREFIX} AI query error:`, err);
      return {
        success: false,
        error: err.message,
        query: displayQuery
      };
    }
  }

  return { query, summarize, detectConflicts, getSmartReminders, PROMPTS };
})();
