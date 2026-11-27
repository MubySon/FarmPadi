/**
 * logger.js — FR-7: Log chat sessions and collect user satisfaction ratings.
 *
 * Storage adapter pattern: events are appended as JSON Lines under data/logs/.
 * Swap this module for a SQLite implementation (better-sqlite3 / node:sqlite)
 * without touching the server routes — see README "Storage adapter".
 */
'use strict';

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', 'data', 'logs');
const MESSAGES_FILE = path.join(LOG_DIR, 'messages.jsonl');
const FEEDBACK_FILE = path.join(LOG_DIR, 'feedback.jsonl');
const SESSIONS_FILE = path.join(LOG_DIR, 'sessions.jsonl');

function ensureDir() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
}

function append(file, record) {
  try {
    ensureDir();
    fs.appendFileSync(file, JSON.stringify(record) + '\n', 'utf8');
  } catch (err) {
    console.error('[logger] write failed:', err.message);
  }
}

function readAll(file) {
  try {
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => { try { return JSON.parse(line); } catch { return null; } })
      .filter(Boolean);
  } catch {
    return [];
  }
}

module.exports = {
  /** Log one farmer message + bot response meta. */
  logMessage(meta) {
    append(MESSAGES_FILE, { kind: 'message', ts: new Date().toISOString(), ...meta });
  },

  /** Log one satisfaction rating (FR-7). rating: 'up' | 'down' | 1..5 */
  logFeedback(meta) {
    append(FEEDBACK_FILE, { kind: 'feedback', ts: new Date().toISOString(), ...meta });
  },

  /** First message of a session (for session counting). */
  touchSession(sessionId, meta) {
    const existing = readAll(SESSIONS_FILE).some((r) => r.sessionId === sessionId);
    if (!existing) append(SESSIONS_FILE, { kind: 'session', ts: new Date().toISOString(), sessionId, ...(meta || {}) });
  },

  /** Aggregate stats for /api/stats and the thesis evaluation. */
  stats() {
    const messages = readAll(MESSAGES_FILE);
    const feedback = readAll(FEEDBACK_FILE);
    const sessions = readAll(SESSIONS_FILE);

    const intentDist = {};
    let totalRt = 0;
    messages.forEach((m) => {
      if (m.intent) intentDist[m.intent] = (intentDist[m.intent] || 0) + 1;
      if (typeof m.responseTimeMs === 'number') totalRt += m.responseTimeMs;
    });

    const ups = feedback.filter((f) => f.rating === 'up' || Number(f.rating) >= 4).length;
    const avgRating =
      feedback.length && feedback.some((f) => typeof f.rating === 'number')
        ? feedback.reduce((a, f) => a + (Number(f.rating) || 0), 0) / feedback.length
        : null;

    return {
      totalSessions: sessions.length,
      totalMessages: messages.length,
      totalFeedback: feedback.length,
      avgResponseTimeMs: messages.length ? Math.round(totalRt / messages.length) : 0,
      intentDistribution: intentDist,
      satisfactionPositivePct: feedback.length ? Math.round((ups / feedback.length) * 100) : null,
      avgRating,
      window: {
        firstEvent: messages.length ? messages[0].ts : null,
        lastEvent: messages.length ? messages[messages.length - 1].ts : null,
      },
    };
  },

  paths: { LOG_DIR, MESSAGES_FILE, FEEDBACK_FILE, SESSIONS_FILE },
};
