// Readiness Score scoring: pure functions, shared by the browser (window.PNSScore) and the unit tests (require).
// The result is ALWAYS shown in words. Numbers here never reach the page.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNSScore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mean(xs) { return xs.length ? xs.reduce(function (a, b) { return a + b; }, 0) / xs.length : 0; }

  // { areaCode: average answer (0-4) } for the areas in data.areas.
  function areaMeans(answers, data) {
    var out = {};
    data.areas.forEach(function (a) {
      out[a.code] = mean(data.questions.filter(function (q) { return q.area === a.code; }).map(function (q) { return Number(answers[q.code]) || 0; }));
    });
    return out;
  }

  // Share of the maximum, 0..1: mean of all scored answers / 4.
  function overall(answers, data) {
    return mean(data.questions.map(function (q) { return Number(answers[q.code]) || 0; })) / 4;
  }

  // Band code for a share: first band whose `below` is above it.
  function bandFor(share, data) {
    for (var i = 0; i < data.bands.length; i++) if (share < data.bands[i].below) return data.bands[i].code;
    return data.bands[data.bands.length - 1].code;
  }

  // Lowest area; a tie goes to the area listed first in data.areas.
  function startArea(means, data) {
    var best = null;
    data.areas.forEach(function (a) { if (best === null || means[a.code] < means[best]) best = a.code; });
    return best;
  }

  // Questions in an area answered 0 or 1, in question order.
  function gaps(answers, data, area) {
    return data.questions.filter(function (q) { return q.area === area && (Number(answers[q.code]) || 0) <= 1; }).map(function (q) { return q.code; });
  }

  // Everything the result screen and the GHL record need.
  function compute(answers, data) {
    var means = areaMeans(answers, data);
    var share = overall(answers, data);
    var start = startArea(means, data);
    var order = data.areas.map(function (a) { return a.code; });
    var rest = order.filter(function (c) { return c !== start; });
    var byMean = function (x, y) { return means[x] - means[y] || order.indexOf(x) - order.indexOf(y); };
    var next = rest.filter(function (c) { return means[c] < data.goodFrom; }).sort(byMean);
    var good = rest.filter(function (c) { return means[c] >= data.goodFrom; });
    var group = function (c) { return c === start ? 'start' : next.indexOf(c) !== -1 ? 'next' : 'good'; };
    return {
      band: bandFor(share, data),
      start: start,
      next: next,
      good: good,
      gaps: gaps(answers, data, start),
      areas: order.map(function (c) { return c + ':' + group(c); }).join(';'),
    };
  }

  // Compact answer string for GHL / Netlify Forms: "p1=house;p2=3_4;p3=children,pets;p4=100_500;plan1=2;..."
  function answerString(profile, answers, data) {
    var parts = data.profile.map(function (p) {
      var v = profile[p.code];
      return p.code + '=' + (Array.isArray(v) ? v.join(',') : (v == null ? '' : v));
    });
    data.questions.forEach(function (q) { parts.push(q.code + '=' + (answers[q.code] == null ? '' : answers[q.code])); });
    return parts.join(';');
  }

  return { mean: mean, areaMeans: areaMeans, overall: overall, bandFor: bandFor, startArea: startArea, gaps: gaps, compute: compute, answerString: answerString };
});
