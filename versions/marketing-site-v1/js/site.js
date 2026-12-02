// The Allocation — small helpers for the static site.
(function () {
  // Preselect the plan picked on the pricing section (signup.html?plan=plus).
  var plan = new URLSearchParams(location.search).get('plan');
  var pick = plan && document.getElementById('plan-' + plan);
  if (pick) pick.checked = true;

  // Forms are placeholders until accounts are connected. Stop the browser
  // posting to a static page (which shows an error) and say what's happening.
  // To go live: remove data-placeholder and point the form at your auth service.
  function say(el, text) {
    var out = el.parentElement.querySelector('.form-status');
    if (out) out.textContent = text;
  }
  document.querySelectorAll('form[data-placeholder]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      say(form.querySelector('[type=submit]'), form.getAttribute('data-placeholder'));
    });
  });
  document.querySelectorAll('[data-placeholder-btn]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      say(btn, btn.getAttribute('data-placeholder-btn'));
    });
  });
})();
