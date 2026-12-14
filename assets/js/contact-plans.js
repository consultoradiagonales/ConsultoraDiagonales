(function () {
  function boot() {
    const form = document.querySelector('[data-whatsapp-contact-form]');
    if (!form) return;
    const select = form.elements.service;
    function choose(key) {
      const option = Array.from(select.options).find(item => item.dataset.plan === key);
      if (!option) return;
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    choose(new URLSearchParams(location.search).get('plan'));
    document.querySelectorAll('[data-contact-plan]').forEach(link => {
      link.addEventListener('click', () => choose(link.dataset.contactPlan));
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
