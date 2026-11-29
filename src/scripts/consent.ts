const STORAGE_KEY = 'fekio-cookie-consent';
const CONSENT_VERSION = 1;
const CONSENT_LIFETIME = 180 * 24 * 60 * 60 * 1000;

type Choice = 'accepted' | 'rejected';
type Consent = { version: number; choice: Choice; updatedAt: number };
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

export function initializeConsent() {
  const banner = document.querySelector<HTMLElement>('#fekio-privacy-panel');
  const close = document.querySelector<HTMLButtonElement>('#fekio-privacy-close');
  const status = document.querySelector<HTMLElement>('#fekio-privacy-status');
  if (!banner || !close || !status) return;

  const analyticsWindow = window;
  const analyticsId = document.querySelector<HTMLMetaElement>('meta[name="google-analytics-id"]')?.content;
  let consent = readConsent();
  let analyticsLoaded = false;
  let storageFailed = false;
  let returnFocus: HTMLElement | null = null;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;

  function readConsent(): Consent | null {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (value?.version === CONSENT_VERSION &&
          (value.choice === 'accepted' || value.choice === 'rejected') &&
          typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) &&
          value.updatedAt <= Date.now() && Date.now() - value.updatedAt < CONSENT_LIFETIME) {
        return value;
      }
    } catch { /* Missing, blocked or damaged storage never grants consent. */ }
    return null;
  }

  function clearAnalyticsCookies() {
    // Include parent domains and path variants to remove cookies from the old tag too.
    const domains = new Set(['']);
    const labels = location.hostname.split('.');
    for (let i = 0; i < labels.length - 1; i++) {
      const domain = labels.slice(i).join('.');
      domains.add(domain);
      domains.add(`.${domain}`);
    }
    const paths = new Set(['/']);
    const segments = location.pathname.split('/');
    for (let i = 1; i < segments.length; i++) {
      const path = segments.slice(0, i + 1).join('/');
      paths.add(path);
      paths.add(`${path}/`);
    }
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.trim().split('=')[0];
      if (!/^(_ga(?:_|$)|_gid$|_gat(?:_|$)|_gac_|__utm)/.test(name)) continue;
      for (const domain of domains) {
        for (const path of paths) {
          document.cookie = `${name}=; Max-Age=0; Path=${path}; SameSite=Lax${domain ? `; Domain=${domain}` : ''}${location.protocol === 'https:' ? '; Secure' : ''}`;
        }
      }
    }
  }

  function startAnalytics() {
    if (!analyticsId || analyticsLoaded || consent?.choice !== 'accepted') return;
    analyticsLoaded = true;
    analyticsWindow[`ga-disable-${analyticsId}`] = false;
    analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
    analyticsWindow.gtag = function () { analyticsWindow.dataLayer!.push(arguments); };
    const gtag = analyticsWindow.gtag;
    // Basic consent mode: even the Google script is absent until affirmative consent.
    gtag('consent', 'default', {
      analytics_storage: 'denied', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied',
    });
    gtag('consent', 'update', { analytics_storage: 'granted' });
    gtag('js', new Date());
    gtag('config', analyticsId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: Math.max(1, Math.floor((consent.updatedAt + CONSENT_LIFETIME - Date.now()) / 1000)),
      cookie_update: false,
      cookie_path: '/',
    });
    const script = document.createElement('script');
    script.id = 'consented-google-analytics';
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(analyticsId)}`;
    document.head.append(script);
  }

  function stopAnalytics() {
    if (analyticsId) analyticsWindow[`ga-disable-${analyticsId}`] = true;
    document.getElementById('consented-google-analytics')?.remove();
    clearAnalyticsCookies();
  }

  function render() {
    banner!.hidden = consent !== null;
    close!.hidden = consent === null;
    status!.textContent = consent ? `Analytics is ${consent.choice === 'accepted' ? 'allowed' : 'off'}.` : '';
  }

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    if (!consent) return;
    expiryTimer = setTimeout(refresh, Math.min(consent.updatedAt + CONSENT_LIFETIME - Date.now(), 2_147_483_647));
  }

  function refresh() {
    if (storageFailed) { stopAnalytics(); return; }
    consent = readConsent();
    if (consent?.choice === 'accepted') startAnalytics();
    else {
      stopAnalytics();
      // Unload the running library and its event listeners after withdrawal/expiry.
      if (analyticsLoaded) { location.reload(); return; }
    }
    render();
    scheduleExpiry();
  }

  function choose(choice: Choice) {
    const next: Consent = { version: CONSENT_VERSION, choice, updatedAt: Date.now() };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Fail closed if a choice cannot be persisted; never fall back to tracking.
      stopAnalytics();
      storageFailed = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* Storage may be entirely blocked. */ }
      status!.textContent = 'Your browser could not save this choice. Analytics is off. Allow site storage to save your preference.';
      return;
    }
    storageFailed = false;
    if (choice === 'accepted' && analyticsLoaded && analyticsId && analyticsWindow[`ga-disable-${analyticsId}`]) {
      location.reload();
      return;
    }
    consent = next;
    refresh();
    returnFocus?.focus();
  }

  document.querySelectorAll<HTMLButtonElement>('[data-consent-choice]').forEach(button => {
    button.addEventListener('click', () => choose(button.dataset.consentChoice as Choice));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-cookie-settings]').forEach(button => {
    button.hidden = false;
    button.addEventListener('click', () => {
      returnFocus = button;
      close.hidden = consent === null;
      banner.hidden = false;
      banner.focus();
    });
  });
  function closeSettings() {
    if (!consent) return;
    banner!.hidden = true;
    returnFocus?.focus();
  }
  close.addEventListener('click', closeSettings);
  banner.addEventListener('keydown', event => { if (event.key === 'Escape') closeSettings(); });
  window.addEventListener('storage', event => { if (event.key === STORAGE_KEY || event.key === null) refresh(); });
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  refresh();
}
