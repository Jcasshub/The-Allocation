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
  // Demo sign-in: open the dashboard (with its boot sequence). Nothing is stored
  // except a first name for the greeting, in this browser tab only.
  document.querySelectorAll('form[data-go]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      try {
        sessionStorage.setItem('ta-boot', '1');
        // Remember the plan picked at sign-up so the dashboard opens on it (until real accounts exist).
        var plan = form.querySelector('[name=plan]:checked');
        if (plan) localStorage.setItem('ta-plan', plan.value);
        var first = form.querySelector('[name=first_name]');
        if (first && first.value.trim()) sessionStorage.setItem('ta-name', first.value.trim().split(/\s+/)[0]);
      } catch (err) {}
      location.href = form.getAttribute('data-go');
    });
  });
  document.querySelectorAll('[data-placeholder-btn]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      say(btn, btn.getAttribute('data-placeholder-btn'));
    });
  });
})();
