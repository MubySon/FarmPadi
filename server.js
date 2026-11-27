/**
 * FarmPadi — Pidgin English Agricultural Extension Chatbot (Nasarawa State)
 * ------------------------------------------------------------------------
 * Express.js back end on Node.js (thesis §3.3.3). Serves:
 *   GET  /              Landing page
 *   GET  /chat          Chat application
 *   POST /api/message   One Pidgin query in, Pidgin advice out (FR-1..FR-6)
 *   POST /api/feedback  User satisfaction rating (FR-7)
 *   GET  /api/stats     Aggregate usage stats (evaluation support)
 *   GET  /api/health    Liveness probe
 *
 * Response contract for /api/message: JSON
 *   { ok, data: { reply, intent, confidence, entities, suggestions, responseTimeMs } }
 */
'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const { createEngine } = require('./shared/engine');
const logger = require('./src/logger');

const PORT = process.env.PORT || 5000;
const app = express();

/* ---------- Load knowledge base + training corpus (JSON, FR-5 / NFR-5) ---- */
const kb = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'knowledge_base.json'), 'utf8'));
const corpus = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'training_utterances.json'), 'utf8'));
const engine = createEngine({ kb, utterances: corpus.utterances });

/* Per-session dialogue context (in-memory; fine for a single-node deployment) */
const sessions = new Map();
function ctxFor(sessionId) {
  let ctx = sessions.get(sessionId);
  if (!ctx) { ctx = {}; sessions.set(sessionId, ctx); }
  return ctx;
}

/* Naïve rate limiting: 40 messages / minute / session (farm-friendly, bot-safe) */
const buckets = new Map();
function rateOk(sessionId) {
  const now = Date.now();
  const b = buckets.get(sessionId) || { count: 0, reset: now + 60_000 };
  if (now > b.reset) { b.count = 0; b.reset = now + 60_000; }
  b.count += 1;
  buckets.set(sessionId, b);
  return b.count <= 40;
}

app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

/* --------------------------------- Pages -------------------------------- */
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/chat', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'chat.html')));

/* --------------------------------- API ---------------------------------- */
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'farmpadi', crops: Object.keys(kb.crops).length, uptime: process.uptime() });
});

app.post('/api/message', (req, res) => {
  const started = Date.now();
  const body = req.body || {};
  const sessionId = String(body.sessionId || 'anonymous').slice(0, 64);
  const text = String(body.text || '').trim().slice(0, 500);

  if (!text) {
    return res.status(400).json({ ok: false, error: 'Text is required — abeg type your question.' });
  }
  if (!rateOk(sessionId)) {
    return res.status(429).json({ ok: false, error: 'You don ask plenty small small — wait one minute, abeg.' });
  }

  const ctx = ctxFor(sessionId);
  const out = engine.answer(text, ctx);

  logger.touchSession(sessionId, { ua: String(req.headers['user-agent'] || '').slice(0, 120) });
  logger.logMessage({
    sessionId,
    text,
    intent: out.intent,
    confidence: out.confidence,
    entities: out.entities,
    suggestions: out.suggestions,
    responseTimeMs: out.responseTimeMs,
    serverMs: Date.now() - started,
  });

  const time = Date.now() - started;
  res.setHeader('X-Response-Time', `${time}ms`);
  res.json({ ok: true, data: { ...out, responseTimeMs: Math.max(out.responseTimeMs, time) } });
});

app.post('/api/feedback', (req, res) => {
  const body = req.body || {};
  const rating = body.rating;
  const valid = rating === 'up' || rating === 'down' || (Number(rating) >= 1 && Number(rating) <= 5);
  if (!valid) return res.status(400).json({ ok: false, error: 'Invalid rating' });

  logger.logFeedback({
    sessionId: String(body.sessionId || 'anonymous').slice(0, 64),
    messageIndex: typeof body.messageIndex === 'number' ? body.messageIndex : null,
    rating,
    comment: String(body.comment || '').slice(0, 300),
  });
  res.json({ ok: true, message: 'Tank you! Your feedback dey help us make FarmPadi better.' });
});

app.get('/api/stats', (_req, res) => {
  res.json({ ok: true, data: { ...logger.stats(), cropsCovered: Object.keys(kb.crops).length } });
});

/* ------------------------------- Fallbacks ------------------------------- */
app.use((_req, res) => res.status(404).json({ ok: false, error: 'Route no dey o (404)' }));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ ok: false, error: 'Server get small wahala — try again.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('  🌱 FarmPadi — Pidgin Agri-Extension Chatbot');
  console.log(`  ➜  Landing page : http://localhost:${PORT}/`);
  console.log(`  ➜  Chat app     : http://localhost:${PORT}/chat`);
  console.log(`  ➜  API          : http://localhost:${PORT}/api/message`);
  console.log('');
});
