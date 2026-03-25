/**
 * EduTrack Pro — Reminders Module
 * Schedules and manages assessment deadline reminders
 * Works with chrome.alarms API (scheduled via background.js)
 */

const EduTrackReminders = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Reminders]';

  /**
   * Request the background to reschedule all reminders
   * Call this after assessments are updated
   */
  async function reschedule(assessments) {
    try {
      if (!assessments || assessments.length === 0) {
        console.log(`${LOG_PREFIX} No assessments to schedule reminders for`);
        return;
      }

      // Reminders are scheduled by background.js when it receives ASSESSMENTS_SCRAPED
      // This function is informational only — do NOT re-send ASSESSMENTS_SCRAPED
      // to avoid a feedback loop (store → schedule → re-store → re-schedule...)
      console.log(`${LOG_PREFIX} ${assessments.length} assessments available for reminders`);
      console.log(`${LOG_PREFIX} Reminders will be scheduled by background service worker`);
    } catch (err) {
      console.error(`${LOG_PREFIX} Reschedule error:`, err);
    }
  }

  /**
   * Get upcoming reminders info for display
   */
  function getUpcomingReminders(assessments) {
    const now = Date.now();
    const reminders = [];

    const settings = {
      triggers: [
        { label: '24 hours', ms: 24 * 60 * 60 * 1000 },
        { label: '2 hours', ms: 2 * 60 * 60 * 1000 },
        { label: '30 minutes', ms: 30 * 60 * 1000 }
      ]
    };

    for (const assessment of assessments) {
      if (!assessment.dueDate || assessment.markedDone) continue;

      const dueTime = new Date(assessment.dueDate).getTime();
      if (isNaN(dueTime) || dueTime <= now) continue;

      for (const trigger of settings.triggers) {
        const reminderTime = dueTime - trigger.ms;
        if (reminderTime > now) {
          reminders.push({
            assessmentName: assessment.name,
            course: assessment.course,
            triggerLabel: trigger.label,
            reminderTime: new Date(reminderTime).toISOString(),
            dueTime: assessment.dueDate
          });
        }
      }
    }

    // Sort by reminder time
    reminders.sort((a, b) => new Date(a.reminderTime) - new Date(b.reminderTime));

    return reminders;
  }

  return { reschedule, getUpcomingReminders };
})();
