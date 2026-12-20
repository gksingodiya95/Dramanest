// Countdowns, browse filters, copy buttons. No libraries needed.
(function () {
  // Countdown to release dates
  var today = new Date(); today.setHours(0, 0, 0, 0);
  document.querySelectorAll('.countdown[data-date]').forEach(function (el) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(el.dataset.date)) return;
    var d = new Date(el.dataset.date + 'T00:00:00');
    if (isNaN(d)) return;
    var days = Math.round((d - today) / 864e5);
    el.textContent = days > 1 ? 'in ' + days + ' days' : days === 1 ? 'tomorrow' : days === 0 ? 'out today' : '';
  });

  // Copy buttons
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = document.getElementById(b.dataset.copy).textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { b.textContent = 'Copied'; })
        .catch(function () { var r = document.createRange(); r.selectNodeContents(document.getElementById(b.dataset.copy)); var s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    });
  });

  // Browse page filters
  var form = document.getElementById('filters');
  if (!form) return;
  var items = Array.prototype.slice.call(document.querySelectorAll('#results > [data-item]'));
  items.forEach(function (el) { el._d = JSON.parse(el.dataset.item); });
  var params = new URLSearchParams(location.search);
  ['q', 'type', 'country', 'genre', 'status', 'sort'].forEach(function (k) {
    var f = document.getElementById('f-' + k); if (f && params.get(k)) f.value = params.get(k);
  });
  function apply() {
    var v = function (k) { return document.getElementById('f-' + k).value; };
    var q = v('q').trim().toLowerCase();
    var shown = items.filter(function (el) {
      var d = el._d;
      var ok = (!v('type') || d.type === v('type')) && (!v('country') || d.country === v('country')) &&
        (!v('genre') || d.genres.indexOf(v('genre')) > -1) && (!v('status') || d.status === v('status')) &&
        (!q || (d.title + ' ' + d.native + ' ' + (d.searchable || '')).toLowerCase().indexOf(q) > -1);
      el.hidden = !ok; return ok;
    });
    var s = v('sort'), box = document.getElementById('results');
    shown.sort(function (a, b) {
      if (s === 'rating') return (Number(b._d.rating) || 0) - (Number(a._d.rating) || 0);
      if (s === 'az') return a._d.title.localeCompare(b._d.title);
      return b._d.release.localeCompare(a._d.release);
    }).forEach(function (el) { box.appendChild(el); });
    document.getElementById('count').textContent = shown.length + ' title' + (shown.length === 1 ? '' : 's');
    document.getElementById('empty').hidden = shown.length > 0;
  }
  form.addEventListener('input', apply);\n  form.addEventListener('change', apply);
  form.addEventListener('submit', function (e) { e.preventDefault(); });
  apply();
})();
