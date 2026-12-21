// Readiness Score v2 math (Dr. Stella's own, from her /js/assessment.js): pure functions, shared by the browser
// (window.PNSScore), the register function (which recomputes everything from the 30 answers) and the unit tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNSScore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function maxValue(data) { return Math.max.apply(null, data.scale.map(function (s) { return s.v; })); }
  function val(answers, code) { return Number(answers[code]) || 0; }

  // Her tier lookup: the first band where pct <= max.
  function bandFor(pct, data) {
    for (var i = 0; i < data.bands.length; i++) if (pct <= data.bands[i].max) return data.bands[i].code;
    return data.bands[data.bands.length - 1].code;
  }

  // answers: { q1: 0..4, ... }. Everything the result screen and the GHL record need.
  function compute(answers, data) {
    var top = maxValue(data);
    var score = data.questions.reduce(function (s, q) { return s + val(answers, q.code); }, 0);
    var pct = Math.round(score / (data.questions.length * top) * 100);
    var areas = data.areas.map(function (a, idx) {
      var qs = data.questions.filter(function (q) { return q.area === a.code; });
      var sum = qs.reduce(function (s, q) { return s + val(answers, q.code); }, 0);
      var gaps = qs.filter(function (q) { return val(answers, q.code) <= data.gapMax; }).map(function (q) { return q.code; });
      var p = Math.round(sum / (qs.length * top) * 100);
      return { code: a.code, index: idx, pct: p, low: p < 50, gaps: gaps };
    });
    // Her card order: areas with gaps first, then lowest %, then most gaps (ties keep her area order).
    var sorted = areas.slice().sort(function (a, b) {
      return ((b.gaps.length > 0) - (a.gaps.length > 0)) || (a.pct - b.pct) || (b.gaps.length - a.gaps.length) || (a.index - b.index);
    });
    // "Your lowest area": the lowest %; a tie goes to the one with more gaps, then her area order.
    var lowest = areas.slice().sort(function (a, b) { return (a.pct - b.pct) || (b.gaps.length - a.gaps.length) || (a.index - b.index); })[0];
    var lowestArea = data.areas[lowest.index];
    var priorityCount = areas.reduce(function (n, a) { return n + a.gaps.length; }, 0);
    return {
      score: score,
      pct: pct,
      band: bandFor(pct, data),
      areas: areas,          // her order
      sorted: sorted,        // the "What should you do next?" order
      lowest: lowestArea.code,
      night: lowestArea.night,
      priorityCount: priorityCount,
      gapAreas: areas.filter(function (a) { return a.gaps.length; }).length,
    };
  }

  // The 30 answers in her order, comma-separated ("4,3,1,..."): GHL pns_rs_answers.
  function answerString(answers, data) {
    return data.questions.map(function (q) { return answers[q.code] == null ? '' : String(answers[q.code]); }).join(',');
  }
  // The reverse; null unless it is exactly one 0..top digit per question.
  function parseAnswers(s, data) {
    var parts = String(s == null ? '' : s).split(',');
    var top = maxValue(data);
    if (parts.length !== data.questions.length) return null;
    var out = {};
    for (var i = 0; i < parts.length; i++) {
      if (!/^\d$/.test(parts[i]) || Number(parts[i]) > top) return null;
      out[data.questions[i].code] = Number(parts[i]);
    }
    return out;
  }

  // Household answers: { field: 'code' | ['code', ...] } -> { field: 'code' | 'code,code' } or null if anything is
  // not on the allow-list, a required one is missing, a "pick up to" limit is broken or an exclusive is mixed.
  function cleanHousehold(h, data) {
    var out = {};
    var qs = data.household.questions;
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i], raw = h ? h[q.field] : null;
      var allowed = q.options.map(function (o) { return o.code; });
      var list = raw == null || raw === '' ? [] : Array.isArray(raw) ? raw.map(String) : String(raw).split(',');
      list = list.map(function (x) { return x.trim(); }).filter(Boolean);
      if (list.some(function (x) { return allowed.indexOf(x) === -1; })) return null;
      list = allowed.filter(function (c) { return list.indexOf(c) !== -1; }); // dedupe, option order
      if (!list.length) { if (q.optional) { out[q.field] = ''; continue; } return null; }
      if (!q.multi && list.length > 1) return null;
      if (q.max && list.length > q.max) return null;
      var excl = q.options.filter(function (o) { return o.exclusive; }).map(function (o) { return o.code; });
      if (list.length > 1 && list.some(function (x) { return excl.indexOf(x) !== -1; })) return null;
      out[q.field] = list.join(',');
    }
    return out;
  }

  // The questions in the order they are ASKED: areas in data.displayOrder (else her order), her order inside each area.
  // Display only: compute(), answerString() and the server always use data.questions / data.areas (her order).
  function displayQuestions(data) {
    var order = data.displayOrder || data.areas.map(function (a) { return a.code; });
    var out = [];
    order.forEach(function (code) { data.questions.forEach(function (q) { if (q.area === code) out.push(q); }); });
    return out;
  }

  return { displayQuestions: displayQuestions, maxValue: maxValue, bandFor: bandFor, compute: compute, answerString: answerString, parseAnswers: parseAnswers, cleanHousehold: cleanHousehold };
});
