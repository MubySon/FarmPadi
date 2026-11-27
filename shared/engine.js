/**
 * engine.js — the full chatbot pipeline (one message in, one Pidgin reply out).
 *
 *   text -> tokenise (FR-2) -> classify intent (FR-3) -> extract entities (FR-4)
 *        -> retrieve KB advice (FR-5) -> generate Pidgin reply (FR-6)
 *
 * Single engine instance serves every session; per-session dialogue context
 * (last crop, last intent) is passed in and updated by reference.
 *
 * UMD: the Express server uses it for /api/message; the chat page uses the same
 * code offline when the API is unreachable.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./tokeniser'),
      require('./classifier'),
      require('./entities'),
      require('./responder')
    );
  } else {
    root.FarmPadiEngine = factory(
      root.PidginTokeniser, root.PidginClassifier, root.PidginEntities, root.PidginResponder
    );
  }
})(typeof self !== 'undefined' ? self : this, function (T, C, E, R) {
  'use strict';

  /**
   * @param {Object} data { kb, utterances }
   */
  function createEngine(data) {
    var kb = data.kb;
    var gazetteer = E.buildGazetteer(kb);
    var classifier = C.createClassifier(data.utterances);

    /**
     * Answer one farmer message.
     * @param {string} text raw Pidgin query
     * @param {Object} ctx per-session context (mutated in place)
     * @returns {Object} { reply, intent, confidence, entities, suggestions, responseTimeMs }
     */
    function answer(text, ctx) {
      ctx = ctx || {};
      var start = (typeof performance !== 'undefined' ? performance : Date).now
        ? (typeof performance !== 'undefined' ? performance.now() : Date.now())
        : Date.now();

      var clean = String(text || '').slice(0, 500);
      ctx.__lastText = clean;

      var cls = classifier.classify(clean);
      var ent = E.extract(clean, gazetteer);
      var gen = R.respond(kb, cls, ent, ctx);

      var end = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        reply: gen.text,
        intent: cls.intent,
        confidence: Math.round(cls.confidence * 1000) / 1000,
        entities: ent,
        suggestions: gen.suggestions || [],
        responseTimeMs: Math.max(1, Math.round(end - start))
      };
    }

    return { answer: answer, kb: kb, classifier: classifier, gazetteer: gazetteer };
  }

  return { createEngine: createEngine };
});
