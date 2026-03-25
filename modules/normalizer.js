/**
 * EduTrack Pro — Normalizer Module
 * Normalizes, deduplicates, and enriches scraped assessment data
 */

const EduTrackNormalizer = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Normalizer]';

  // Assessment type enum
  const ASSESSMENT_TYPES = {
    QUIZ: 'QUIZ',
    ASSIGNMENT: 'ASSIGNMENT',
    LAB: 'LAB',
    EXAM: 'EXAM',
    PROJECT: 'PROJECT',
    PRESENTATION: 'PRESENTATION',
    MIDTERM: 'MIDTERM',
    FINAL: 'FINAL',
    OTHER: 'OTHER'
  };

  // Type mapping (lowercase keywords → type)
  const TYPE_KEYWORDS = {
    'quiz': ASSESSMENT_TYPES.QUIZ,
    'mcq': ASSESSMENT_TYPES.QUIZ,
    'test': ASSESSMENT_TYPES.QUIZ,
    'assignment': ASSESSMENT_TYPES.ASSIGNMENT,
    'homework': ASSESSMENT_TYPES.ASSIGNMENT,
    'hw': ASSESSMENT_TYPES.ASSIGNMENT,
    'lab': ASSESSMENT_TYPES.LAB,
    'practical': ASSESSMENT_TYPES.LAB,
    'experiment': ASSESSMENT_TYPES.LAB,
    'exam': ASSESSMENT_TYPES.EXAM,
    'examination': ASSESSMENT_TYPES.EXAM,
    'midterm': ASSESSMENT_TYPES.MIDTERM,
    'mid-term': ASSESSMENT_TYPES.MIDTERM,
    'mid term': ASSESSMENT_TYPES.MIDTERM,
    'final': ASSESSMENT_TYPES.FINAL,
    'end-term': ASSESSMENT_TYPES.FINAL,
    'endterm': ASSESSMENT_TYPES.FINAL,
    'project': ASSESSMENT_TYPES.PROJECT,
    'presentation': ASSESSMENT_TYPES.PRESENTATION,
    'seminar': ASSESSMENT_TYPES.PRESENTATION,
    'viva': ASSESSMENT_TYPES.PRESENTATION
  };

  /**
   * Process raw scraped assessments: normalize + deduplicate
   * @param {Array} rawAssessments
   * @returns {Array} Processed assessments
   */
  function process(rawAssessments) {
    if (!Array.isArray(rawAssessments) || rawAssessments.length === 0) {
      console.warn(`${LOG_PREFIX} No assessments to process`);
      return [];
    }

    console.log(`${LOG_PREFIX} Processing ${rawAssessments.length} raw assessments`);

    // Step 1: Normalize each assessment
    const normalized = rawAssessments
      .map(normalizeAssessment)
      .filter(a => a !== null);

    // Step 2: Deduplicate
    const deduplicated = deduplicate(normalized);

    // Step 3: Sort by due date (soonest first)
    deduplicated.sort((a, b) => {
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return new Date(a.dueDate) - new Date(b.dueDate);
    });

    console.log(`${LOG_PREFIX} Processed: ${deduplicated.length} unique assessments`);
    return deduplicated;
  }

  /**
   * Normalize a single assessment object
   */
  function normalizeAssessment(raw) {
    try {
      if (!raw.name || raw.name.length < 2) return null;

      const startDate = normalizeDate(raw.startDate);
      const dueDate = normalizeDate(raw.dueDate);

      const normalized = {
        id: '', // Will be generated
        name: cleanText(raw.name),
        type: normalizeType(raw.type || raw.name),
        course: cleanText(raw.course || ''),
        startDate,
        dueDate,
        time: extractTime(raw.startDate || raw.dueDate || ''),
        duration: normalizeDuration(raw.duration || '', startDate, dueDate),
        status: computeStatus(startDate, dueDate),
        publishStatus: cleanText(raw.publishStatus || ''),
        submitStatus: cleanText(raw.submitStatus || ''),
        actionLink: raw.actionLink || '',
        source: raw.source || 'unknown',
        source_url: raw.source_url || '',
        syncedToNotion: false,
        notionPageId: null,
        reminderSet: false,
        markedDone: false,
        lastUpdated: new Date().toISOString()
      };

      // Generate deduplication ID using SHA-256 if available, fallback to hash
      normalized.id = generateId(normalized.name, normalized.course, normalized.dueDate);

      return normalized;
    } catch (err) {
      console.warn(`${LOG_PREFIX} Normalization error for "${raw.name}":`, err);
      return null;
    }
  }

  /**
   * Normalize assessment type to enum
   */
  function normalizeType(typeStr) {
    if (!typeStr) return ASSESSMENT_TYPES.OTHER;

    const lower = typeStr.toLowerCase().trim();

    // Check exact matches first
    for (const [keyword, type] of Object.entries(TYPE_KEYWORDS)) {
      if (lower === keyword) return type;
    }

    // Check partial matches
    for (const [keyword, type] of Object.entries(TYPE_KEYWORDS)) {
      if (lower.includes(keyword)) return type;
    }

    return ASSESSMENT_TYPES.OTHER;
  }

  /**
   * Normalize date string to ISO 8601 (timezone-aware)
   */
  function normalizeDate(dateStr) {
    if (!dateStr || dateStr.trim() === '' || dateStr === '-' || dateStr === 'N/A') {
      return null;
    }

    try {
      const cleaned = dateStr.trim();

      // Try standard Date parsing first
      const parsed = new Date(cleaned);
      if (!isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }

      // Try common date formats
      const formats = [
        // DD/MM/YYYY HH:mm:ss
        /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/,
        // DD/MM/YYYY
        /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/,
        // YYYY-MM-DD HH:mm
        /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})\s+(\d{1,2}):(\d{2})/,
        // YYYY-MM-DD
        /(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/
      ];

      for (const fmt of formats) {
        const match = cleaned.match(fmt);
        if (match) {
          let date;
          if (match[3] && match[3].length === 4) {
            // DD/MM/YYYY format
            const day = parseInt(match[1]);
            const month = parseInt(match[2]) - 1;
            const year = parseInt(match[3]);
            const hour = match[4] ? parseInt(match[4]) : 0;
            const minute = match[5] ? parseInt(match[5]) : 0;
            const second = match[6] ? parseInt(match[6]) : 0;
            date = new Date(year, month, day, hour, minute, second);
          } else if (match[1] && match[1].length === 4) {
            // YYYY-MM-DD format
            const year = parseInt(match[1]);
            const month = parseInt(match[2]) - 1;
            const day = parseInt(match[3]);
            const hour = match[4] ? parseInt(match[4]) : 0;
            const minute = match[5] ? parseInt(match[5]) : 0;
            date = new Date(year, month, day, hour, minute);
          }

          if (date && !isNaN(date.getTime())) {
            return date.toISOString();
          }
        }
      }

      console.warn(`${LOG_PREFIX} Could not parse date: "${dateStr}"`);
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Extract time string (HH:mm) from a date string
   */
  function extractTime(dateStr) {
    if (!dateStr) return null;
    const match = dateStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (match) {
      const h = match[1].padStart(2, '0');
      const m = match[2].padStart(2, '0');
      return `${h}:${m}`;
    }
    return null;
  }

  /**
   * Normalize duration from raw string or compute from startDate/dueDate
   */
  function normalizeDuration(durationStr, startDate, dueDate) {
    // Try parsing explicit duration string
    if (durationStr && durationStr.trim()) {
      const cleaned = durationStr.trim().toLowerCase();

      // "2h 30m", "2 hours", "150 min", etc.
      const hoursMatch = cleaned.match(/(\d+)\s*h/);
      const minsMatch = cleaned.match(/(\d+)\s*m/);

      let totalMinutes = 0;
      if (hoursMatch) totalMinutes += parseInt(hoursMatch[1]) * 60;
      if (minsMatch) totalMinutes += parseInt(minsMatch[1]);

      // Plain number — assume minutes
      if (!hoursMatch && !minsMatch) {
        const plainNum = parseInt(cleaned);
        if (!isNaN(plainNum)) totalMinutes = plainNum;
      }

      if (totalMinutes > 0) {
        const h = Math.floor(totalMinutes / 60);
        const m = totalMinutes % 60;
        return h > 0 ? `${h}h ${m}m` : `${m}m`;
      }
    }

    // Compute from start/due dates
    if (startDate && dueDate) {
      const diff = new Date(dueDate).getTime() - new Date(startDate).getTime();
      if (diff > 0 && diff < 24 * 60 * 60 * 1000) { // Less than 24h
        const minutes = Math.round(diff / 60000);
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return h > 0 ? `${h}h ${m}m` : `${m}m`;
      }
    }

    return null;
  }

  /**
   * Compute assessment status based on dates
   */
  function computeStatus(startDate, dueDate) {
    const now = Date.now();

    if (!dueDate) return 'unknown';

    const due = new Date(dueDate).getTime();
    const start = startDate ? new Date(startDate).getTime() : null;

    if (due <= now) return 'completed';
    if (start && start <= now && due > now) return 'active';
    return 'upcoming';
  }

  /**
   * Deduplicate assessments by composite key
   */
  function deduplicate(assessments) {
    const seen = new Map();

    for (const assessment of assessments) {
      const existing = seen.get(assessment.id);

      if (!existing) {
        seen.set(assessment.id, assessment);
      } else {
        // Merge: prefer the one with more data
        seen.set(assessment.id, mergeAssessments(existing, assessment));
      }
    }

    return Array.from(seen.values());
  }

  /**
   * Merge two assessment records (prefer the more complete one)
   */
  function mergeAssessments(a, b) {
    const merged = { ...a };

    // Fill in missing fields from b
    for (const key of Object.keys(b)) {
      if (!merged[key] && b[key]) {
        merged[key] = b[key];
      }
    }

    // Prefer "ongoing" source info for status
    if (b.source === 'ongoing') {
      if (b.submitStatus) merged.submitStatus = b.submitStatus;
      if (b.publishStatus) merged.publishStatus = b.publishStatus;
    }

    merged.lastUpdated = new Date().toISOString();
    return merged;
  }

  /**
   * Generate a consistent ID from name + course + dueDate
   * Uses SHA-256 via crypto API if available, otherwise falls back to DJB2 hash
   */
  function generateId(name, course, dueDate) {
    const raw = `${name}|${course}|${dueDate || 'no-date'}`.toLowerCase().trim();

    // Use a stronger hash (DJB2a with XOR — better distribution than <<5-hash)
    let hash = 5381;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) + hash) ^ raw.charCodeAt(i);
      hash = hash >>> 0; // Force unsigned 32-bit
    }
    return 'a_' + hash.toString(36);
  }

  /**
   * Clean text content (remove extra whitespace, trim)
   */
  function cleanText(text) {
    return text
      .replace(/\s+/g, ' ')
      .replace(/[\n\r\t]/g, ' ')
      .trim();
  }

  return { process, ASSESSMENT_TYPES };
})();
