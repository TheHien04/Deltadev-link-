import { trackOptionalAnalyticsEvent } from './services/Analytics.js';

const language = () => document.documentElement.lang === 'vi' ? 'vi' : 'en';

function readLocalStorage(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeLocalStorage(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch {
        // The current page can still operate when browser storage is blocked.
    }
}

function showToast(type, messageEn, messageVi) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const currentLanguage = language();
    const message = currentLanguage === 'vi' ? (messageVi || messageEn) : messageEn;
    const colors = {
        success: 'bg-green-700',
        error: 'bg-red-700',
        warning: 'bg-amber-700',
        info: 'bg-blue-700'
    };
    const icons = {
        success: 'M5 12l4 4L19 6',
        error: 'M6 6l12 12M18 6L6 18',
        warning: 'M12 9v4m0 4h.01M10.3 3.9L2.5 17.4A1.8 1.8 0 004 20h16a1.8 1.8 0 001.5-2.6L13.7 3.9a2 2 0 00-3.4 0z',
        info: 'M12 11v5m0-8h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
    };

    const toast = document.createElement('div');
    toast.className = `${colors[type] || colors.info} text-white px-5 py-4 rounded-xl shadow-xl flex items-center gap-3 min-w-[min(300px,calc(100vw-2rem))] max-w-md pointer-events-auto`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '2');
    icon.setAttribute('aria-hidden', 'true');
    icon.classList.add('w-5', 'h-5', 'shrink-0');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', icons[type] || icons.info);
    icon.append(path);

    const content = document.createElement('span');
    content.className = 'flex-1 font-medium';
    content.textContent = message;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'rounded p-1 hover:bg-white/20 transition-colors';
    close.setAttribute('aria-label', currentLanguage === 'vi' ? 'Đóng thông báo' : 'Dismiss notification');
    close.textContent = '×';
    close.addEventListener('click', () => toast.remove());
    toast.append(icon, content, close);
    container.append(toast);

    const removeTimer = window.setTimeout(() => toast.remove(), 4_000);
    close.addEventListener('click', () => window.clearTimeout(removeTimer), { once: true });
    trackOptionalAnalyticsEvent('toast_shown', { event_category: 'Notification', event_label: type });
}

const backToTopButton = document.getElementById('backToTop');
const scrollProgress = document.getElementById('scroll-progress');
let scrollUpdatePending = false;

function updateScrollIndicators() {
    scrollUpdatePending = false;
    if (backToTopButton) {
        const visible = window.scrollY > 300;
        backToTopButton.classList.toggle('opacity-0', !visible);
        backToTopButton.classList.toggle('invisible', !visible);
        backToTopButton.classList.toggle('opacity-100', visible);
        backToTopButton.classList.toggle('visible', visible);
    }
    if (scrollProgress) {
        const scrollableHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
        const progress = scrollableHeight > 0 ? (window.scrollY / scrollableHeight) * 100 : 0;
        scrollProgress.style.width = `${Math.min(100, Math.max(0, progress))}%`;
    }
}

window.addEventListener('scroll', () => {
    if (scrollUpdatePending) return;
    scrollUpdatePending = true;
    window.requestAnimationFrame(updateScrollIndicators);
}, { passive: true });
updateScrollIndicators();

backToTopButton?.addEventListener('click', () => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    trackOptionalAnalyticsEvent('back_to_top_click', { event_category: 'Navigation' });
});

document.querySelectorAll('.faq-question').forEach((button, index) => {
    const answer = button.nextElementSibling;
    if (!answer) return;
    const panelId = answer.id || `faq-panel-${index + 1}`;
    answer.id = panelId;
    button.setAttribute('aria-controls', panelId);
    button.setAttribute('aria-expanded', 'false');
    answer.setAttribute('aria-hidden', 'true');
    answer.inert = true;
    answer.style.maxHeight = '0px';

    button.addEventListener('click', () => {
        const isOpen = button.getAttribute('aria-expanded') === 'true';
        document.querySelectorAll('.faq-question').forEach((other) => {
            if (other === button) return;
            other.setAttribute('aria-expanded', 'false');
            if (other.nextElementSibling) {
                other.nextElementSibling.style.maxHeight = '0px';
                other.nextElementSibling.setAttribute('aria-hidden', 'true');
                other.nextElementSibling.inert = true;
            }
            other.querySelector('.faq-icon')?.style.setProperty('transform', 'rotate(0deg)');
        });

        button.setAttribute('aria-expanded', String(!isOpen));
        answer.style.maxHeight = isOpen ? '0px' : `${answer.scrollHeight}px`;
        answer.setAttribute('aria-hidden', String(isOpen));
        answer.inert = isOpen;
        button.querySelector('.faq-icon')?.style.setProperty('transform', isOpen ? 'rotate(0deg)' : 'rotate(180deg)');
    });
});

let deferredInstallPrompt = null;
const installPrompt = document.getElementById('pwa-install-prompt');
const installButton = document.getElementById('pwa-install-btn');
const dismissInstallButton = document.getElementById('pwa-dismiss-btn');

function setInstallPromptVisible(visible) {
    if (!installPrompt) return;
    const focusWasInside = installPrompt.contains(document.activeElement);
    installPrompt.inert = !visible;
    installPrompt.setAttribute('aria-hidden', String(!visible));
    installPrompt.style.transform = visible ? 'translateY(0)' : 'translateY(100%)';
    if (!visible && focusWasInside) document.querySelector('.brand-lockup')?.focus({ preventScroll: true });
}

if (installPrompt) {
    installPrompt.inert = true;
    installPrompt.setAttribute('aria-hidden', 'true');
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (readLocalStorage('pwa-dismissed')) return;

    window.setTimeout(() => {
        if (!deferredInstallPrompt || !installPrompt) return;
        setInstallPromptVisible(true);
        trackOptionalAnalyticsEvent('pwa_prompt_shown', { event_category: 'PWA' });
    }, 15_000);
});

installButton?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    try {
        await deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
            showToast('success', 'App installed successfully!', 'Đã cài đặt ứng dụng thành công!');
            trackOptionalAnalyticsEvent('pwa_installed', { event_category: 'PWA', event_label: 'accepted' });
        } else {
            trackOptionalAnalyticsEvent('pwa_install_rejected', { event_category: 'PWA', event_label: 'dismissed' });
        }
    } catch {
        showToast('error', 'The app could not be installed right now.', 'Hiện chưa thể cài đặt ứng dụng.');
    } finally {
        setInstallPromptVisible(false);
        deferredInstallPrompt = null;
    }
});

dismissInstallButton?.addEventListener('click', () => {
    setInstallPromptVisible(false);
    writeLocalStorage('pwa-dismissed', 'true');
    trackOptionalAnalyticsEvent('pwa_prompt_dismissed', { event_category: 'PWA' });
});

const lightbox = document.getElementById('lightboxModal');
const lightboxImage = document.getElementById('lightboxImage');
const lightboxCaption = document.getElementById('lightboxCaption');
const closeLightboxButton = document.getElementById('closeLightboxButton');
let lastLightboxTrigger = null;

document.querySelectorAll('.about-image img').forEach((image) => {
    image.tabIndex = 0;
    image.classList.add('cursor-zoom-in');
    image.setAttribute('role', 'button');
    image.setAttribute('aria-haspopup', 'dialog');
    image.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openLightbox(image, image);
    });
});

function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.add('hidden');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    lastLightboxTrigger?.focus();
    lastLightboxTrigger = null;
}

function openLightbox(image, trigger) {
    if (!lightbox || !lightboxImage || !lightboxCaption) return;
    lastLightboxTrigger = trigger;
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-haspopup', 'dialog');
    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt || '';
    lightboxCaption.textContent = image.alt || image.closest('.product-card')?.querySelector('h3')?.textContent?.trim() || '';
    lightbox.classList.remove('hidden');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    closeLightboxButton?.focus();
}

closeLightboxButton?.addEventListener('click', closeLightbox);
lightbox?.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
});
document.addEventListener('click', (event) => {
    const image = event.target.closest?.('.about-image img');
    if (image) openLightbox(image, image);
});
document.addEventListener('keydown', (event) => {
    if (!lightbox || lightbox.classList.contains('hidden')) return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'Tab') {
        event.preventDefault();
        closeLightboxButton?.focus();
    }
});

const cookieBanner = document.getElementById('cookieConsent');
const consentKey = 'cookieConsent';
const cookieSettingsButton = document.getElementById('cookieSettings');

function openCookieBanner(focusChoice = false) {
    if (!cookieBanner) return;
    cookieBanner.inert = false;
    cookieBanner.setAttribute('aria-hidden', 'false');
    cookieBanner.classList.add('show');
    if (focusChoice) document.getElementById('cookieReject')?.focus();
}

function closeCookieBanner() {
    if (!cookieBanner) return;
    const focusWasInside = cookieBanner.contains(document.activeElement);
    cookieBanner.classList.remove('show');
    cookieBanner.setAttribute('aria-hidden', 'true');
    cookieBanner.inert = true;
    if (focusWasInside) cookieSettingsButton?.focus();
}

function clearAnalyticsCookies() {
    try {
        for (const cookie of document.cookie.split(';')) {
            const name = cookie.split('=')[0]?.trim();
            if (!name || !/^_(ga|gid|gat)/i.test(name)) continue;
            document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
        }
    } catch {
        // Analytics stays disabled even when the browser blocks cookie access.
    }
}

function saveConsent(consent) {
    writeLocalStorage(consentKey, consent);
    closeCookieBanner();
    document.dispatchEvent(new CustomEvent('cookieConsentUpdated', { detail: { consent } }));
}

if (cookieBanner) {
    cookieBanner.inert = true;
    cookieBanner.setAttribute('aria-hidden', 'true');
}

if (!readLocalStorage(consentKey)) {
    window.setTimeout(openCookieBanner, 1_000);
}

cookieSettingsButton?.addEventListener('click', () => openCookieBanner(true));
document.getElementById('cookieAccept')?.addEventListener('click', () => {
    saveConsent('analytics');
    showToast('success', 'Cookie preferences saved.', 'Đã lưu lựa chọn cookie.');
});
document.getElementById('cookieReject')?.addEventListener('click', () => {
    saveConsent('essential');
    clearAnalyticsCookies();
    showToast('info', 'Only essential storage is enabled.', 'Chỉ bật bộ nhớ cần thiết.');
});

document.addEventListener('cookieConsentUpdated', (event) => {
    if (event.detail?.consent !== 'analytics' && event.detail?.consent !== 'all') clearAnalyticsCookies();
});
