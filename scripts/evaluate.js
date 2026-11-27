/**
 * evaluate.js — experimental evaluation of the intent classifier + engine.
 *
 * Reproduces the study's evaluation over the 120-query simulated Pidgin corpus:
 *   - 70/30 train/test split (seeded, deterministic)
 *   - intent-classification accuracy           (target ≥ 90%  — NFR-1)
 *   - per-intent precision / recall / F1
 *   - end-to-end average response time         (target < 3 s  — NFR-2)
 *   - fallback rate
 *
 * Run:  npm run evaluate
 */
'use strict';

const path = require('path');
const fs = require('fs');
const { createEngine } = require('../shared/engine');
const { createClassifier } = require('../shared/classifier');

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stratifiedSplit(utterances, ratio, seed) {
  const byIntent = {};
  utterances.forEach((u) => { (byIntent[u.intent] = byIntent[u.intent] || []).push(u); });
  const rnd = mulberry32(seed);
  const train = [], test = [];
  Object.keys(byIntent).forEach((intent) => {
    const items = byIntent[intent].slice().sort(() => rnd() - 0.5);
    const cut = Math.max(1, Math.round(items.length * ratio));
    items.forEach((u, i) => (i < cut ? train : test).push(u));
  });
  return { train, test: test.filter(Boolean) };
}

function main() {
  const corpus = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'data', 'training_utterances.json'), 'utf8')
  ).utterances;

  const { train, test } = stratifiedSplit(corpus, 0.7, 42);
  const clf = createClassifier(train);

  const perIntent = {};
  let correct = 0, fallbacks = 0;
  const confusion = [];

  test.forEach((u) => {
    const r = clf.classify(u.text);
    const ok = r.intent === u.intent;
    if (ok) correct += 1;
    if (r.intent === 'fallback') fallbacks += 1;
    if (!ok) confusion.push({ text: u.text, expected: u.intent, got: r.intent, confidence: +r.confidence.toFixed(3) });
    [u.intent, r.intent].forEach((i) => {
      perIntent[i] = perIntent[i] || { tp: 0, fp: 0, fn: 0 };
    });
    if (ok) perIntent[u.intent].tp += 1;
    else { perIntent[u.intent].fn += 1; perIntent[r.intent].fp += 1; }
  });

  const accuracy = correct / test.length;

  const metrics = {};
  const f1s = [];
  Object.keys(perIntent).forEach((i) => {
    const { tp, fp, fn } = perIntent[i];
    const p = tp / (tp + fp || 1);
    const r = tp / (tp + fn || 1);
    const f1 = (2 * p * r) / (p + r || 1e-9);
    metrics[i] = { precision: +p.toFixed(3), recall: +r.toFixed(3), f1: +f1.toFixed(3) };
    f1s.push(f1);
  });
  const macroF1 = f1s.reduce((a, b) => a + b, 0) / f1s.length;

  /* End-to-end latency across the whole corpus (engine incl. KB lookup). */
  const kb = JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'data', 'knowledge_base.json'), 'utf8')
  );
  const engine = createEngine({ kb, utterances: train });
  const ctx = {};
  let totalMs = 0;
  corpus.forEach((u) => { totalMs += engine.answer(u.text, ctx).responseTimeMs; });
  const avgMs = totalMs / corpus.length;

  const report = {
    corpusSize: corpus.length,
    trainSize: train.length,
    testSize: test.length,
    accuracy: +(accuracy * 100).toFixed(1),
    macroF1: +(macroF1 * 100).toFixed(1),
    fallbackRate: +((fallbacks / test.length) * 100).toFixed(1),
    avgResponseTimeMs: +avgMs.toFixed(2),
    targets: {
      accuracy: { target: '≥ 90%', pass: accuracy >= 0.9 },
      responseTime: { target: '< 3000 ms', pass: avgMs < 3000 },
    },
    perIntent: metrics,
    confusions: confusion,
    evaluatedAt: new Date().toISOString(),
  };

  console.log('===== FarmPadi evaluation (70/30 seeded split) =====');
  console.log(`Corpus           : ${corpus.length} utterances (${train.length} train / ${test.length} test)`);
  console.log(`Accuracy  (NFR-1): ${report.accuracy}%  ${report.targets.accuracy.pass ? 'PASS ✔' : 'FAIL ✘'}  (target ≥ 90%)`);
  console.log(`Macro F1         : ${report.macroF1}%`);
  console.log(`Fallback rate    : ${report.fallbackRate}%`);
  console.log(`Avg time  (NFR-2): ${report.avgResponseTimeMs} ms  ${report.targets.responseTime.pass ? 'PASS ✔' : 'FAIL ✘'}  (target < 3000 ms)`);
  console.log('\nPer-intent P / R / F1:');
  Object.keys(metrics).forEach((i) => {
    const m = metrics[i];
    console.log(`  ${i.padEnd(20)} P ${String(m.precision).padEnd(6)} R ${String(m.recall).padEnd(6)} F1 ${m.f1}`);
  });
  if (confusion.length) {
    console.log('\nMisclassified samples:');
    confusion.forEach((c) => console.log(`  "${c.text}"  expected=${c.expected} got=${c.got} (${c.confidence})`));
  }

  const outDir = path.join(__dirname, '..', 'data', 'logs');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'eval_results.json'), JSON.stringify(report, null, 2));
  console.log('\nSaved → data/logs/eval_results.json');
}

main();
