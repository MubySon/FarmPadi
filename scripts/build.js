/**
 * build.js — assembles public/ from templates/ and shared/.
 *
 *  - public/index.html  ← templates/landing.html (self-contained as authored)
 *  - public/chat.html   ← templates/chat.template.html with the <!--INJECT:ENGINE-->
 *                         placeholder replaced by: the KB + training corpus
 *                         (as browser globals) plus the four shared UMD modules.
 *
 * This is how the same NLP engine that powers /api/message also runs inside the
 * browser when the server is unreachable (offline demo mode) — no source
 * duplication, single place to edit the data (data/*.json).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function read(p) { return fs.readFileSync(p, 'utf8'); }

const kb = JSON.parse(read(path.join(ROOT, 'data', 'knowledge_base.json')));
const corpus = JSON.parse(read(path.join(ROOT, 'data', 'training_utterances.json')));

/* Guard against a closing </script> anywhere in data (paranoia for JSON text). */
function safe(json) { return JSON.stringify(json).replace(/<\//g, '<\\/'); }

const bundle = [
  '<script>',
  '/* Injected by scripts/build.js — do not edit public/chat.html directly. */',
  'window.FARMPADI_KB = ' + safe(kb) + ';',
  'window.FARMPADI_UTTERANCES = ' + safe(corpus.utterances) + ';',
  '<\/script>',
  '<script>',
  read(path.join(ROOT, 'shared', 'tokeniser.js')),
  read(path.join(ROOT, 'shared', 'classifier.js')),
  read(path.join(ROOT, 'shared', 'entities.js')),
  read(path.join(ROOT, 'shared', 'responder.js')),
  read(path.join(ROOT, 'shared', 'engine.js')),
  '<\/script>',
].join('\n');

const outDir = path.join(ROOT, 'public');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

/* landing page */
fs.writeFileSync(path.join(outDir, 'index.html'), read(path.join(ROOT, 'templates', 'landing.html')));

/* chat page */
const tpl = read(path.join(ROOT, 'templates', 'chat.template.html'));
if (!tpl.includes('<!--INJECT:ENGINE-->')) throw new Error('placeholder missing in chat template');
fs.writeFileSync(path.join(outDir, 'chat.html'), tpl.replace('<!--INJECT:ENGINE-->', bundle));

console.log('Built public/index.html and public/chat.html ✔');
console.log(`  KB crops: ${Object.keys(kb.crops).length} · training utterances: ${corpus.utterances.length}`);
