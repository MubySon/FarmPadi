/**
 * responder.js — FR-5 (retrieve advice from the Nasarawa knowledge base)
 * and FR-6 (generate and return a response in Pidgin English).
 *
 * Template-based generation: KB facts are slotted into Pidgin templates,
 * with light dialogue management (session context remembers the last crop
 * discussed so short follow-ups like "which fertiliser good?" still work).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./tokeniser'));
  } else {
    root.PidginResponder = factory(root.PidginTokeniser);
  }
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  var GREETINGS = [
    'Sannu! How you dey? Na me be FarmPadi, your farm padi for Nasarawa.',
    'Haro! Welcome o. Na FarmPadi be this — I dey help farmers with better advice.',
    'How far! FarmPadi dey for you. Ask me anything about your farm.'
  ];

  var THANKS = [
    'You welcome well well! Anytime you need farm advice, I dey here.',
    'No wahala at all! Na wetin I dey here for be that.',
    'Glad say e help you! Beta harvest dey come your way, I sure.'
  ];

  var GOODBYES = [
    'Bye bye! Make you go farm with fresh mind — I dey here anytime.',
    'Later o! Beta harvest dey wait you. Ask me anything next time.',
    'Safe! No forget say FarmPadi dey your corner for any farm question.'
  ];

  function pick(arr, ctx) {
    ctx.__rng = (ctx.__rng || 0) + 1;
    return arr[ctx.__rng % arr.length];
  }

  function listCrops(kb) {
    return Object.keys(kb.crops).map(function (id) { return kb.crops[id].display; });
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function bullets(steps) {
    return steps.map(function (s, i) { return (i + 1) + ') ' + s; }).join('\n');
  }

  function pestLines(items, limit) {
    return items.slice(0, limit || 3).map(function (p) {
      return '• ' + p.name + ': ' + p.sign + ' Wetin to do: ' + p.control;
    }).join('\n');
  }

  function diseaseLines(items, limit) {
    return items.slice(0, limit || 2).map(function (p) {
      return '• ' + p.name + ': ' + p.sign + ' Control: ' + p.control;
    }).join('\n');
  }

  /**
   * Find specific pest/disease entry inside a crop KB record.
   */
  function findPestInCrop(crop, terms) {
    var all = (crop.pests || []).concat(crop.diseases || []);
    for (var i = 0; i < terms.length; i++) {
      var t = terms[i];
      for (var j = 0; j < all.length; j++) {
        if (all[j].name.toLowerCase().indexOf(t) !== -1) return all[j];
      }
    }
    return null;
  }

  function makeHelp(kb) {
    return 'I be Pidgin chatbot for agricultural extension — my work na to answer wetin concern farming for Nasarawa State.\n' +
      'I know about these crops: ' + listCrops(kb).join(', ') + '.\n' +
      'You fit ask me about:\n' +
      '• How to take plant and grow any of the crops\n' +
      '• The best time/month to plant (planting calendar)\n' +
      '• Fertiliser, seed variety and other input matter\n' +
      '• Pest and disease wahala and how to take control dem\n' +
      '• Market matter — where and when to sell for better price\n' +
      'Just type your question for Pidgin, e.g. "Which fertiliser good for maize?"';
  }

  function makeFallback(kb) {
    return 'Hmm, I no too sure wetin you mean. I sabi farm matter pass — try ask me about ' +
      listCrops(kb).slice(0, 4).join(', ') + ' and other crops wey we cover.\n' +
      'For example: "Wetin be the best time to plant maize?" or "Which pest dey chop cassava leaf?"';
  }

  function monthWord(m) { return m.charAt(0).toUpperCase() + m.slice(1); }

  /** Calendar answer with optional month entity ("i fit plant maize for november?"). */
  function calendarCheck(crop, months) {
    if (!months.length || !crop.seasonCalendar) return null;
    var ok = [], bad = [];
    months.forEach(function (m) {
      var idx = ['january','february','march','april','may','june','july','august','september','october','november','december'].indexOf(m);
      if (idx >= 0) (crop.seasonCalendar[idx] ? ok : bad).push(monthWord(m));
    });
    if (ok.length && !bad.length) {
      return 'Yes — ' + ok.join(' and ') + ' dey inside the correct planting window for ' + crop.display.toLowerCase() + '.';
    }
    if (bad.length && !ok.length) {
      return bad.join(' and ') + ' no fall inside the normal window o — ' + crop.plantingTime;
    }
    return 'Small small window dey: ' + ok.join(', ') + ' fit work, but ' + bad.join(', ') + ' tight. ' + crop.plantingTime;
  }

  /**
   * Generate the reply.
   * @param {Object} kb knowledge base
   * @param {Object} res classifier result {intent, confidence}
   * @param {Object} ent entities from entities.extract
   * @param {Object} ctx session context (mutable): keeps lastCrop/lastIntent
   * @returns {{text:string, suggestions:string[], contextUpdate:Object}}
   */
  function respond(kb, res, ent, ctx) {
    ctx = ctx || {};
    var intent = res.intent;
    var crop = ent.crops.length ? kb.crops[ent.crops[0]] : (ctx.lastCrop ? kb.crops[ctx.lastCrop] : null);
    var loc = ent.locations.length ? cap(ent.locations[0]) : null;
    var sug = [];
    var text = '';

    function cropSugs(c) {
      return [
        'Which fertiliser good for ' + c.display.toLowerCase() + '?',
        'Best time to plant ' + c.display.toLowerCase() + ' na when?',
        'Which pest dey disturb ' + c.display.toLowerCase() + '?'
      ];
    }

    switch (intent) {
      case 'greeting':
        text = pick(GREETINGS, ctx) + '\nYou fit ask me about planting time, pest wahala, fertiliser or market for yam, cassava, maize, rice, soybean, sorghum, groundnut and cowpea.';
        sug = ['How I go take plant maize?', 'Which month I go plant rice?', 'How much dem dey sell bag of yam?'];
        break;

      case 'help':
        text = makeHelp(kb);
        sug = ['How I go take plant cassava?', 'Wetin be best fertiliser for maize?', 'Which time soybean season dey start?'];
        break;

      case 'crop_cultivation':
        if (!crop) {
          text = 'I fit teach you how to plant plenty crop o. Which one you wan grow — ' + listCrops(kb).join(', ') + '?';
          sug = listCrops(kb).slice(0, 3).map(function (c) { return 'How I go take plant ' + c.toLowerCase() + '?'; });
        } else {
          text = cap(crop.display) + ' — ' + crop.summary + '\n\n' +
            'Better na to plant am: ' + crop.plantingTime + '\n\n' +
            'Steps to plant am:\n' + bullets(crop.howToPlant) +
            '\n\nHarvest: ' + crop.harvest;
          if (loc) text += '\n\nFor ' + loc + ' side: ' + kb.general.soil;
          sug = cropSugs(crop);
          ctx.lastCrop = crop.id;
        }
        break;

      case 'planting_calendar': {
        if (!crop) {
          text = 'Na good question! For Nasarawa, ' + kb.general.seasons.text +
            '\n\nTell me which crop you get for mind (maize, cassava, yam, rice, soybean, sorghum, groundnut or cowpea) and I go tell you the exact window.';
          sug = listCrops(kb).slice(0, 3).map(function (c) { return 'Best time to plant ' + c.toLowerCase() + '?'; });
        } else {
          var check = calendarCheck(crop, ent.months);
          text = cap(crop.display) + ' planting matter: ' + crop.plantingTime +
            (check ? '\n\n' + check : '') +
            '\n\nGeneral season talk: ' + kb.general.seasons.text +
            '\n\nTime to mature: ' + crop.harvest;
          if (loc) text += '\n\nFor ' + loc + ', follow the same calendar — just watch how rain take behave for your side.';
          sug = cropSugs(crop);
          ctx.lastCrop = crop.id;
        }
        break;
      }

      case 'input_guidance':
        if (!crop) {
          text = 'Input matter dey important well well. Which crop you wan buy input for — ' + listCrops(kb).join(', ') + '?\n\nAnd remember: ' + kb.general.safety;
          sug = listCrops(kb).slice(0, 3).map(function (c) { return 'Which fertiliser good for ' + c.toLowerCase() + '?'; });
        } else {
          text = cap(crop.display) + ' input advice: ' + crop.fertiliser +
            '\n\nSafety first: ' + kb.general.safety +
            '\n\nWhere to get am: ' + kb.general.extension;
          sug = cropSugs(crop);
          ctx.lastCrop = crop.id;
        }
        break;

      case 'pest_disease': {
        if (crop && (ent.pests.length || ent.diseases.length)) {
          var hit = findPestInCrop(crop, ent.pests.concat(ent.diseases));
          if (hit) {
            text = 'Na ' + hit.name + ' dey worry your ' + crop.display.toLowerCase() + ' be that o.\n\nHow you go know am: ' + hit.sign +
              '\n\nWetin you go do: ' + hit.control +
              '\n\nIf e pass your hand, ' + kb.general.extension;
            sug = ['Which other pest dey worry ' + crop.display.toLowerCase() + '?', 'Which fertiliser good for ' + crop.display.toLowerCase() + '?'];
            ctx.lastCrop = crop.id;
            break;
          }
        }
        if (!crop) {
          text = 'Pest and disease fit spoil season if you no act fast. Which crop wey the wahala dey — ' + listCrops(kb).join(', ') + '?\n' +
            'If you fit tell me the sign (yellow leaf, hole for leaf, rot, insect wey you see), I go point you to the exact cure.';
          sug = ['Insect dey chop my maize leaf', 'My cassava leaf dey yellow', 'Weevil don enter my beans'];
        } else {
          text = cap(crop.display) + ' common wahala and their cure:\n' +
            pestLines(crop.pests || [], 3) +
            ((crop.diseases && crop.diseases.length) ? '\n\nDisease dem:\n' + diseaseLines(crop.diseases, 2) : '') +
            '\n\nSafety: ' + kb.general.safety;
          sug = cropSugs(crop);
          ctx.lastCrop = crop.id;
        }
        break;
      }

      case 'market_guidance':
        if (!crop) {
          text = 'Market na where the money dey! Major Nasarawa markets na: ' + (kb.markets || []).slice(0, 5).join(', ') + '.\n' +
            'Tell me which crop you wan sell and I go give you the correct gist.';
          sug = listCrops(kb).slice(0, 3).map(function (c) { return 'Where I fit sell my ' + c.toLowerCase() + '?'; });
        } else {
          var timingNote = '';
          if (/stor|keep|hold|wait|later/.test(T.normalise(ctx.__lastText || ''))) {
            timingNote = '\nStorage matter: ' + crop.storage;
          }
          text = cap(crop.display) + ' market gist: ' + crop.market + timingNote;
          if (loc) text += '\n\nSince you dey ' + loc + ', the nearest big markets na among: ' + (kb.markets || []).slice(0, 4).join(', ') + '.';
          sug = cropSugs(crop);
          ctx.lastCrop = crop.id;
        }
        break;

      case 'thanks':
        text = pick(THANKS, ctx);
        sug = ['Wetin be the planting time for maize?', 'Which pest dey attack cassava?', 'How much soybean dey sell for Doma?'];
        break;

      case 'goodbye':
        text = pick(GOODBYES, ctx);
        sug = [];
        break;

      default:
        text = makeFallback(kb);
        sug = ['How I go take plant yam?', 'Which fertiliser good for maize?', 'Wetin you fit do?'];
    }

    return { text: text, suggestions: sug };
  }

  return { respond: respond, GREETINGS: GREETINGS, listCrops: listCrops };
});
