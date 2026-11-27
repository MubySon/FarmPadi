/**
 * classifier.js — FR-3: Classify the farming intent of a Pidgin query.
 *
 * Hybrid design (matches the theoretical framework in the thesis):
 *   1. Statistical model — TF-IDF vectors (unigram + bigram terms) with a
 *      Rocchio-style centroid per intent; cosine similarity scores the query.
 *   2. Rule fallback/boost — domain keyword gazetteers nudge borderline cases.
 * Queries below the confidence threshold route to `fallback`.
 *
 * UMD: used by the Express API and by the browser offline engine.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./tokeniser'));
  } else {
    root.PidginClassifier = factory(root.PidginTokeniser);
  }
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  /* Domain keyword gazetteers: intent -> {strong:[], weak:[]}
     strong words are nearly unambiguous; weak words add support. */
  var RULES = {
    greeting: { strong: ['hello', 'sannu', 'morning', 'afternoon', 'evening', 'hi', 'far', 'hi_how', 'good_morning', 'good_afternoon', 'good_evening', 'bawo', 'bawo_ni'], weak: ['padi', 'bodi', 'happen'] },
    help: { strong: ['who', 'help', 'question'], weak: ['wetin'] },
    crop_cultivation: {
      strong: ['how_to', 'grow', 'cultivate', 'spacing', 'space', 'deep', 'ridge', 'weed', 'weed_1', 'cultivation', 'nursery', 'land', 'prepare'],
      weak: ['how', 'step', 'farm', 'soil', 'teach', 'show']
    },
    pest_disease: {
      strong: ['insect', 'worm', 'armyworm', 'pest', 'disease', 'termite', 'weevil', 'striga', 'blast', 'mold', 'rot', 'rosette', 'mosaic', 'spot', 'chop', 'kill', 'caterpillar', 'bird', 'disease_1', 'curl', 'yellow'],
      weak: ['spray', 'medicine', 'leaf', 'die', 'damage', 'attack', 'infection']
    },
    planting_calendar: {
      strong: ['which_month', 'when', 'month', 'season', 'calendar', 'time', 'date'],
      weak: ['start', 'ready', 'long', 'mature', 'november', 'december', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october']
    },
    input_guidance: {
      strong: ['fertiliser', 'npk', 'urea', 'fertilise', 'herbicide', 'inoculant', 'rhizobium', 'variety', 'seed_1', 'chemical_buy', 'agro'],
      weak: ['seed', 'buy', 'input', 'rate', 'bag', 'treat', 'improved', 'stem']
    },
    market_guidance: {
      strong: ['price', 'how_much', 'market', 'sell', 'buyer', 'cost', 'store'],
      weak: ['money', 'high', 'low', 'demand', 'pay']
    },
    thanks: { strong: ['thank', 'thanks', 'bless', 'appreciate', 'ese'], weak: ['much', 'well_1'] },
    goodbye: { strong: ['bye', 'later', 'night', 'tomorrow', 'go_farm'], weak: ['see', 'come'] }
  };

  function df(counts, term) { return counts[term] || 0; }

  /**
   * Train a classifier.
   * @param {Array<{text:string,intent:string}>} utterances labelled training data
   */
  function createClassifier(utterances) {
    var docs = [];           // per-utterance raw term-count maps
    var docFreq = {};        // term -> # utterances containing it
    var intentsSeen = {};

    (utterances || []).forEach(function (u) {
      var tset = {}, terms = T.terms(u.text);
      terms.forEach(function (t) { tset[t] = (tset[t] || 0) + 1; });
      Object.keys(tset).forEach(function (t) {
        docFreq[t] = (docFreq[t] || 0) + 1;
      });
      docs.push({ intent: u.intent, terms: tset });
      intentsSeen[u.intent] = true;
    });

    var N = docs.length || 1;
    var idf = {};
    Object.keys(docFreq).forEach(function (t) {
      idf[t] = Math.log((1 + N) / (1 + docFreq[t])) + 1;
    });

    // Build per-intent centroid (Rocchio): average tf-idf vector per class.
    var byIntent = {};
    docs.forEach(function (d) {
      if (!byIntent[d.intent]) byIntent[d.intent] = { vec: {}, n: 0 };
      byIntent[d.intent].n++;
      Object.keys(d.terms).forEach(function (t) {
        var w = d.terms[t] * (idf[t] || 1);
        byIntent[d.intent].vec[t] = (byIntent[d.intent].vec[t] || 0) + w;
      });
    });

    var centroids = {};
    Object.keys(byIntent).forEach(function (intent) {
      var c = byIntent[intent], vec = {};
      Object.keys(c.vec).forEach(function (t) { vec[t] = c.vec[t] / c.n; });
      // precompute magnitude
      var mag = 0;
      Object.keys(vec).forEach(function (t) { mag += vec[t] * vec[t]; });
      centroids[intent] = { vec: vec, mag: Math.sqrt(mag) };
    });

    function vectorize(text) {
      var terms = T.terms(text), vec = {};
      terms.forEach(function (t) {
        vec[t] = (vec[t] || 0) + 1;
      });
      Object.keys(vec).forEach(function (t) { vec[t] = vec[t] * (idf[t] || 0.5); });
      var mag = 0;
      Object.keys(vec).forEach(function (t) { mag += vec[t] * vec[t]; });
      return { vec: vec, mag: Math.sqrt(mag) };
    }

    function cosine(qv, cv) {
      if (!qv.mag || !cv.mag) return 0;
      var dot = 0;
      Object.keys(qv.vec).forEach(function (t) {
        if (cv.vec[t]) dot += qv.vec[t] * cv.vec[t];
      });
      return dot / (qv.mag * cv.mag);
    }

    /**
     * Classify raw user text.
     * @returns {{intent:string, confidence:number, scores:Object, matchedRules:Object}}
     */
    function classify(text) {
      var qv = vectorize(text);
      var scores = {};
      Object.keys(centroids).forEach(function (intent) {
        scores[intent] = cosine(qv, centroids[intent]);
      });

      // Rule boost: strong keyword hit adds +0.28, weak +0.10 (once per class)
      var terms = T.terms(text);
      var boosted = {};
      terms.forEach(function (t) {
        Object.keys(RULES).forEach(function (intent) {
          if (typeof scores[intent] === 'undefined') return;
          if (RULES[intent].strong.indexOf(t) !== -1) boosted[intent] = Math.max(boosted[intent] || 0, 0.28);
          else if (RULES[intent].weak.indexOf(t) !== -1) boosted[intent] = (boosted[intent] || 0) + 0.10;
        });
      });
      Object.keys(boosted).forEach(function (intent) {
        scores[intent] = (scores[intent] || 0) + Math.min(boosted[intent], 0.48);
      });

      // Pick best
      var best = null, bestScore = -1, second = -1;
      Object.keys(scores).forEach(function (intent) {
        var s = scores[intent];
        if (s > bestScore) { second = bestScore; bestScore = s; best = intent; }
        else if (s > second) second = s;
      });

      var hasRule = best && Object.prototype.hasOwnProperty.call(boosted, best);
      var CONFIDENCE_FLOOR = 0.11;
      var intent = best || 'fallback';
      if (!best || (bestScore < CONFIDENCE_FLOOR && !hasRule)) intent = 'fallback';

      // confidence: normalise winner vs runner-up a little
      var confidence = bestScore;
      if (intent !== 'fallback') {
        confidence = Math.max(0, Math.min(1, bestScore + (bestScore - second) * 0.15));
      } else {
        confidence = 0;
      }

      return { intent: intent, confidence: confidence, scores: scores };
    }

    return {
      classify: classify,
      intents: Object.keys(centroids)
    };
  }

  return { createClassifier: createClassifier, RULES: RULES };
});
