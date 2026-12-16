(function () {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  const keyName = 'cd:admin_upload_key';
  const config = window.CD_SUPABASE || {};
  const base = config.url && new URL('/functions/v1/', config.url);
  let currentToken = '';
  let exchange = null;
  let hadSession = false;
  function clear() {
    currentToken = '';
    sessionStorage.removeItem(keyName);
    sessionStorage.removeItem('cd:admin_unlocked');
  }
  function unexpired(token) {
    try {
      if (!token.startsWith('cdas1.')) return false;
      const value = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return value.exp * 1000 > Date.now() + 5000;
    } catch (_) { return false; }
  }
  const stored = sessionStorage.getItem(keyName) || '';
  if (unexpired(stored)) { currentToken = stored; hadSession = true; }
  else if (stored.startsWith('cdas1.')) clear();

  window.CDAdminSession = { current: () => currentToken, clear };
  window.fetch = async function (input, init) {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    const key = headers.get('x-admin-key');
    if (!base || url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || key === null || (!key && !hadSession)) return nativeFetch(input, init);
    if (!unexpired(currentToken)) {
      if (!exchange) exchange = (async () => {
        // An expired session is renewed in place so unsaved work is not lost.
        let secret = key;
        if (!secret || secret.startsWith('cdas1.')) secret = window.prompt('La sesión venció. Clave de administrador para continuar:') || '';
        if (!secret) return null;
        const response = await nativeFetch(new URL('admin-session', base), {
          method: 'POST', headers: { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}`, 'x-admin-key': secret },
          credentials: 'omit', cache: 'no-store',
        });
        if (!response.ok) return null;
        const data = await response.json();
        if (!unexpired(data.token || '')) return null;
        currentToken = data.token;
        hadSession = true;
        sessionStorage.setItem(keyName, currentToken);
        return currentToken;
      })().finally(() => { exchange = null; });
      // Never fall back to sending a permanent key when the exchange fails.
      if (!await exchange) return Response.json({ error: key && !key.startsWith('cdas1.') ? 'unauthorized' : 'session_expired' }, { status: 401 });
    }
    headers.set('x-admin-key', currentToken);
    const response = await nativeFetch(input, { ...init, headers });
    // Drop only the token: the panel stays open and the next action asks for the key.
    if (response.status === 401) { currentToken = ''; sessionStorage.removeItem(keyName); }
    return response;
  };
  document.addEventListener('DOMContentLoaded', () => {
    const logout = document.createElement('button');
    logout.type = 'button'; logout.className = 'secondary-link'; logout.textContent = 'Cerrar sesión';
    logout.addEventListener('click', () => { clear(); location.reload(); });
    (document.querySelector('.desktop-nav') || document.querySelector('main'))?.append(logout);
  });
})();
