/**
 * entities.js — FR-4: Extract entities (crop, location, pest, month) from a query.
 * Gazetteer (dictionary) approach: longest-match over variant-normalised text.
 * Crop aliases come straight from the knowledge base, so new crops added to
 * the KB automatically become extractable (NFR-5 modularity).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./tokeniser'));
  } else {
    root.PidginEntities = factory(root.PidginTokeniser);
  }
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  /* Extra crop spellings not stored as KB aliases (typos, vernacular). */
  var EXTRA_CROP_ALIASES = {
    maize: ['masa', 'mealie', 'mealies', 'corn'],
    cassava: ['kasava', 'akpu'],
    yam: ['nyami'],
    rice: ['shinkafa'],
    soybean: ['soya'],
    sorghum: ['guinea corn', 'guineacorn', 'guinea-con', 'dawa'],
    groundnut: ['peanut', 'gyada', 'granut', 'granuts', 'ground nut', 'groundnuts'],
    cowpea: ['beans', 'wake', 'black eyed pea', 'blackeyed pea', 'cow pea', 'cowpeas']
  };

  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  var PEST_TERMS = [
    'armyworm', 'fall armyworm', 'stem borer', 'stemborer', 'shoot fly', 'leaf folder',
    'mealybug', 'green mite', 'grasshopper', 'termite', 'aphid', 'pod borer',
    'pod sucking bug', 'weevil', 'quelea', 'bird', 'striga', 'witch weed', 'thrips',
    'maruca', 'beetle', 'yam beetle', 'millipede', 'leafhopper', 'gall midge',
    'caterpillar', 'worm', 'insect', 'pest', 'whitefly', 'white fly'
  ];

  var DISEASE_TERMS = [
    'blast', 'leaf spot', 'anthracnose', 'mosaic', 'rot', 'rust', 'blight',
    'mold', 'rosette', 'streak', 'wilt', 'aflatoxin', 'mildew', 'pustule',
    'yellow mottle', 'bacterial blight', 'disease'
  ];

  /**
   * Build gazetteer from KB.
   * @returns { {crops: Map(alias->cropId), } }
   */
  function buildGazetteer(kb) {
    var crops = {};
    Object.keys(kb.crops).forEach(function (id) {
      var aliases = (kb.crops[id].aliases || []).concat(EXTRA_CROP_ALIASES[id] || []);
      aliases.push(id, kb.crops[id].display.toLowerCase());
      aliases.forEach(function (a) {
        var k = T.normalise(a);
        if (k) crops[k] = id;
      });
    });
    var locations = {};
    (kb.locations || []).forEach(function (loc) {
      var k = T.normalise(loc);
      if (k) locations[k] = loc;
    });
    var markets = {};
    (kb.markets || []).forEach(function (m) {
      var k = T.normalise(m);
      if (k) markets[k] = m;
    });
    return { crops: crops, locations: locations, markets: markets };
  }

  /** Longest-match scan of normalised text against a phrase->value map. */
  function scan(normalised, map) {
    var found = {};
    if (!normalised) return [];
    var padded = ' ' + normalised + ' ';
    Object.keys(map).forEach(function (phrase) {
      var needle = ' ' + phrase + ' ';
      if (padded.indexOf(needle) !== -1) found[map[phrase]] = true;
      // tolerant: allow trailing s (plurals already stemmed mostly)
    });
    return Object.keys(found);
  }

  /**
   * Extract entities.
   * @param {string} text raw user text
   * @returns {{crops:string[], locations:string[], pests:string[], diseases:string[], months:string[], markets:string[]}}
   */
  function extract(text, gaz) {
    var norm = T.normalise(T.tokenise(text).join(' '));
    var normRaw = T.normalise(text);
    var use = normRaw + ' ' + norm; // both raw-normalised and stemmed views

    var crops = scan(use, gaz.crops);
    var locations = scan(normRaw, gaz.locations);
    var markets = scan(normRaw, gaz.markets);

    var pests = [];
    PEST_TERMS.forEach(function (p) {
      if ((' ' + use + ' ').indexOf(' ' + p + ' ') !== -1) pests.push(p);
    });
    var diseases = [];
    DISEASE_TERMS.forEach(function (d) {
      if ((' ' + use + ' ').indexOf(' ' + d + ' ') !== -1) diseases.push(d);
    });
    var months = [];
    MONTHS.forEach(function (m) {
      if ((' ' + normRaw + ' ').indexOf(' ' + m + ' ') !== -1) months.push(m);
    });

    return { crops: crops, locations: locations, pests: unique(pests), diseases: unique(diseases), months: months, markets: markets };
  }

  function unique(arr) {
    var seen = {}, out = [];
    arr.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  return { buildGazetteer: buildGazetteer, extract: extract };
});
