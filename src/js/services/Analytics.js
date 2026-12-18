/**
 * Consent-aware analytics loader.
 * Google Analytics is injected only after analytics consent and a real ID are configured.
 * @module services/Analytics
 */

import { isConfiguredId } from '../utils/security.js';
import logger from '../utils/logger.js';

const CONSENT_KEY = 'cookieConsent';

function readConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}

function applyConsentDefaults() {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500
  });
}

function updateConsent(granted) {
  if (typeof window.gtag !== 'function') return;
  window.gtag('consent', 'update', {
    analytics_storage: granted ? 'granted' : 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied'
  });
}

export function trackOptionalAnalyticsEvent(eventName, eventData = {}) {
  const consent = readConsent();
  if ((consent === 'analytics' || consent === 'all') && typeof window.gtag === 'function') {
    window.gtag('event', eventName, eventData);
  }
}

function loadScript(src, attrs = {}) {
  if (document.querySelector(`script[src="${src}"]`)) return;
  const script = document.createElement('script');
  script.src = src;
  script.async = true;
  Object.entries(attrs).forEach(([key, value]) => {
    script.setAttribute(key, value);
  });
  document.head.appendChild(script);
}

export function initAnalytics(config = {}) {
  applyConsentDefaults();

  const gaId = config.googleAnalyticsId;

  const enable = () => {
    updateConsent(true);

    if (isConfiguredId(gaId)) {
      loadScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`);
      window.gtag('js', new Date());
      window.gtag('config', gaId, { anonymize_ip: true });
      logger.info('[Analytics]', 'Google Analytics enabled');
    }

  };

  const disable = () => {
    updateConsent(false);
    logger.info('[Analytics]', 'Non-essential tracking disabled');
  };

  const consent = readConsent();
  if (consent === 'analytics' || consent === 'all') enable();
  else disable();

  document.addEventListener('cookieConsentUpdated', (event) => {
    if (event.detail?.consent === 'analytics' || event.detail?.consent === 'all') enable();
    else disable();
  });
}

export default { initAnalytics };
