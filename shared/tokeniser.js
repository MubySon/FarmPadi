/**
 * tokeniser.js — FR-2: Preprocess and tokenise farmer queries.
 * UMD module: works in Node (server) and in the browser (offline demo mode).
 *
 * Handles Nigerian Pidgin spelling variants so that, e.g.
 * "wetting", "wetin", "watin" all map to the same normal form.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PidginTokeniser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Frequent Pidgin spelling variants -> canonical form. */
  var VARIANTS = {
    wetin: 'wetin', wetting: 'wetin', watin: 'wetin', weting: 'wetin', weti: 'wetin', whatin: 'wetin',
    dey: 'dey', day: 'dey', de: 'dey',
    abeg: 'abeg', beg: 'abeg',
    howfa: 'how far', howfar: 'how far',
    haw: 'how', hau: 'how',
    wia: 'where', were: 'where', wher: 'where', wich: 'which', wichplace: 'which place',
    una: 'una', u: 'you',
    wan: 'want', oh: 'o',
    dat: 'that', dis: 'this', dem: 'them',
    padi: 'padi', padí: 'padi', frnd: 'friend',
    tank: 'thank', tanks: 'thanks', tnk: 'thanks', tnx: 'thanks', tenk: 'thank',
    gud: 'good', gd: 'good',
    gow: 'go', goh: 'go',
    knw: 'know', kno: 'know',
    4: 'for', 2: 'to', wit: 'with',
    bcos: 'because', cus: 'because', cos: 'because',
    pls: 'please', plz: 'please',
    nw: 'now', nau: 'now',
    beta: 'better', betta: 'better',
    wahala: 'wahala', palava: 'wahala',
    smalll: 'small', smal: 'small',
    kom: 'come', cam: 'come',
    don: 'don', d0n: 'don',
    makey: 'make', mak: 'make',
    plantin: 'planting', plantng: 'planting',
    farmr: 'farmer',
    haro: 'hello', halo: 'hello', hlo: 'hello', ello: 'hello', helo: 'hello',
    sannou: 'sannu', sanu: 'sannu',
    shinkafa: 'rice', masara: 'maize', doya: 'yam', gyada: 'groundnut', wake: 'cowpea',
    kasava: 'cassava',
    fertilize: 'fertiliser', fertilizer: 'fertiliser', fertliser: 'fertiliser', fertlizer: 'fertiliser', fartelizer: 'fertiliser', manure: 'fertiliser',
    cemical: 'chemical', kemical: 'chemical',
    medcin: 'medicine', medecin: 'medicine',
    agric: 'agriculture', agricul: 'agriculture',
    extention: 'extension',
    mont: 'month', mounth: 'month', munth: 'month',
    harvast: 'harvest', arvest: 'harvest',
    prise: 'price', pryce: 'price',
    cel: 'sell', sel: 'sell',
    byer: 'buyer',
    stur: 'store', stor: 'store',
    wosop: 'whats up',
    pesiticide: 'pesticide', pestcide: 'pesticide',
    inset: 'insect', insct: 'insect',
    weevill: 'weevil', wevil: 'weevil',
    turmite: 'termite', termit: 'termite',
    catterpilar: 'caterpillar', catapila: 'caterpillar',
    helthy: 'healthy', helth: 'health'
  };

  /** Very small stopword list — Pidgin function words carry little intent signal. */
  var STOPWORDS = {
    i: 1, me: 1, my: 1, you: 1, your: 1, we: 1, our: 1, am: 1, is: 1, be: 1, the: 1,
    a: 1, an: 1, of: 1, on: 1, in: 1, at: 1, to: 1, and: 1, or: 1, if: 1, it: 1,
    o: 1, sef: 1, sha: 1, too: 1, very: 1, just: 1, so: 1, but: 1, na: 1, ni: 1, e: 1,
    abeg: 1, please: 1, make: 1, person: 1, fit: 1, sup: 1, eh: 1, ehhn: 1
  };

  /**
   * Normalise raw text: lowercase, unify Pidgin variants, strip noise.
   * @param {string} text
   * @param {boolean} keepStopwords
   * @returns {string[]}
   */
  function normalise(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/["“”]/g, ' ')
      .replace(/([a-z])-([a-z])/g, '$1 $2')
      .replace(/[^a-z0-9\s']/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Tokenise + variant normalisation.
   * @returns {string[]} canonical tokens (stopwords removed by default)
   */
  function tokenise(text, opts) {
    opts = opts || {};
    var keepStops = opts.keepStopwords === true;
    var norm = normalise(text);
    if (!norm) return [];
    var out = [];
    var raw = norm.split(' ');
    for (var i = 0; i < raw.length; i++) {
      var w = raw[i];
      if (!w) continue;
      if (Object.prototype.hasOwnProperty.call(VARIANTS, w)) w = VARIANTS[w];
      // light stemming: strip common suffixes for fuzzy matching
      w = w.replace(/(.{4,})(ing|ed|es|s)$/, function (m, stem) { return stem; });
      if (!w) continue;
      if (keepStops || !STOPWORDS[w]) out.push(w);
    }
    return out;
  }

  /**
   * Tokenise preserving bigram phrases such as "how much", "good morning"
   * (bigrams give the classifier strong intent cues).
   */
  function terms(text) {
    var toks = tokenise(text);
    var out = toks.slice();
    for (var i = 0; i < toks.length - 1; i++) out.push(toks[i] + '_' + toks[i + 1]);
    return out;
  }

  return { normalise: normalise, tokenise: tokenise, terms: terms, VARIANTS: VARIANTS };
});
