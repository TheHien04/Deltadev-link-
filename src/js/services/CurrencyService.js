const CURRENCY_STORAGE_KEY = 'deltadev-display-currency-v1';
const RATE_STORAGE_KEY = 'deltadev-display-rates-v1';
const RATE_URL = 'https://open.er-api.com/v6/latest/USD';
const SUPPORTED_CURRENCIES = new Set(['VND', 'USD', 'EUR']);

function hasValidRates(snapshot) {
  const euro = Number(snapshot?.rates?.EUR);
  const dong = Number(snapshot?.rates?.VND);
  return snapshot?.base === 'USD'
    && Number.isFinite(euro) && euro > 0.1 && euro < 5
    && Number.isFinite(dong) && dong > 1_000 && dong < 1_000_000;
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Currency selection and live conversion still work for this page session.
  }
}

function readRates() {
  try {
    const cached = JSON.parse(readStorage(RATE_STORAGE_KEY) || 'null');
    if (hasValidRates(cached)) return cached;
  } catch {
    // Ignore unavailable or outdated local data.
  }
  return null;
}

let currentCurrency = SUPPORTED_CURRENCIES.has(readStorage(CURRENCY_STORAGE_KEY))
  ? readStorage(CURRENCY_STORAGE_KEY)
  : 'VND';
let rateSnapshot = readRates();
let rateRequest = null;

export function getDisplayCurrency() {
  return currentCurrency;
}

export function hasDisplayRates() {
  return hasValidRates(rateSnapshot);
}

export function getRateSnapshot() {
  return rateSnapshot ? { ...rateSnapshot, rates: { ...rateSnapshot.rates } } : null;
}

export function displayAmountFromVnd(amount) {
  const vndAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  if (currentCurrency === 'USD' && hasDisplayRates()) return vndAmount / rateSnapshot.rates.VND;
  if (currentCurrency === 'EUR' && hasDisplayRates()) return (vndAmount / rateSnapshot.rates.VND) * rateSnapshot.rates.EUR;
  return vndAmount;
}

export function displayAmountToVnd(amount) {
  const displayAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  if (currentCurrency === 'USD' && hasDisplayRates()) return displayAmount * rateSnapshot.rates.VND;
  if (currentCurrency === 'EUR' && hasDisplayRates()) return (displayAmount / rateSnapshot.rates.EUR) * rateSnapshot.rates.VND;
  return displayAmount;
}

export function setDisplayCurrency(currency) {
  if (!SUPPORTED_CURRENCIES.has(currency) || (currency !== 'VND' && !hasDisplayRates())) return false;
  if (currentCurrency === currency) return true;

  currentCurrency = currency;
  writeStorage(CURRENCY_STORAGE_KEY, currency);
  document.dispatchEvent(new CustomEvent('currencyChanged', { detail: { currency } }));
  return true;
}

export function formatDisplayMoney(amount, language = document.documentElement.lang) {
  const vndAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  let value = vndAmount;
  let currency = currentCurrency;

  if (currency !== 'VND' && hasDisplayRates()) {
    value = displayAmountFromVnd(vndAmount);
  } else {
    currency = 'VND';
  }

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'VND' ? 0 : 2,
    minimumFractionDigits: currency === 'VND' ? 0 : 2
  }).format(value);
}

export async function loadDisplayRates() {
  if (rateRequest) return rateRequest;
  const nextUpdate = Number(rateSnapshot?.nextUpdateUnix) * 1000;
  if (hasDisplayRates() && nextUpdate > Date.now()) return rateSnapshot;

  rateRequest = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(RATE_URL, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        headers: { accept: 'application/json' }
      });
      const payload = await response.json();
      const euro = Number(payload?.rates?.EUR);
      const dong = Number(payload?.rates?.VND);
      if (!response.ok || payload?.result !== 'success'
          || !(euro > 0.1 && euro < 5) || !(dong > 1_000 && dong < 1_000_000)) {
        throw new Error('Exchange rate service returned invalid data.');
      }

      rateSnapshot = {
        base: 'USD',
        rates: { USD: 1, EUR: euro, VND: dong },
        updatedUtc: payload.time_last_update_utc || '',
        nextUpdateUnix: Number(payload.time_next_update_unix) || 0
      };
      writeStorage(RATE_STORAGE_KEY, JSON.stringify(rateSnapshot));
      document.dispatchEvent(new CustomEvent('exchangeRatesUpdated', { detail: getRateSnapshot() }));
      return rateSnapshot;
    } catch {
      document.dispatchEvent(new CustomEvent('exchangeRatesUnavailable', {
        detail: { hasCachedRates: hasDisplayRates() }
      }));
      return rateSnapshot;
    } finally {
      clearTimeout(timeout);
      rateRequest = null;
    }
  })();

  return rateRequest;
}
