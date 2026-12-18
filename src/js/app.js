/**
 * Main Application Controller
 * Orchestrates all managers and initializes the app
 * @module app
 */

import APP_CONFIG from './config/app.config.js';
import appState from './state/AppState.js';
import LanguageManager from './managers/LanguageManager.js';
import CurrencyManager from './managers/CurrencyManager.js';
import NavigationManager from './managers/NavigationManager.js';
import FormHandler from './managers/FormHandler.js';
import AnimationManager from './managers/AnimationManager.js';
import ImageLoader from './utils/ImageLoader.js';
import ShoppingCartManager from './managers/ShoppingCartManager.js';
import LiveChatWidget from './managers/LiveChatWidget.js';
import ProductSearchManager from './managers/ProductSearchManager.js';
import ProductDetailsManager from './managers/ProductDetailsManager.js';
import WishlistManager from './managers/WishlistManager.js';
import ComparisonManager from './managers/ComparisonManager.js';
import { initAnalytics } from './services/Analytics.js';
import { storefrontApi } from './services/StorefrontApi.js';
import { formatDisplayMoney } from './services/CurrencyService.js';
import { ENV } from './config/env.config.js';
import logger from './utils/logger.js';

class App {
    constructor() {
        this.managers = {};
        this.initialized = false;
    }

    /**
     * Initialize application
     */
    async init() {
        logger.info('[App]', `${APP_CONFIG.app.name} - v${APP_CONFIG.app.version}`);
        
        try {
            appState.set('isLoading', true);
            
            await this.waitForDOM();
            initAnalytics(APP_CONFIG.analytics);
            await this.initializeCatalog();
            await this.initializeManagers();
            this.setupEventListeners();
            
            if (APP_CONFIG.features.enableServiceWorker && ENV.features.enableServiceWorker) {
                this.registerServiceWorker();
            }
            
            appState.set('isLoading', false);
            this.initialized = true;
            
            logger.info('[App]', 'Initialization complete');
            this.logPerformanceMetrics();
            
        } catch (error) {
            logger.error('[App]', 'Initialization failed:', error);
            appState.set('isLoading', false);
            throw error;
        }
    }

    async initializeCatalog() {
        try {
            const payload = await storefrontApi.getCatalog();
            if (!Array.isArray(payload.products)) return;
            const language = document.documentElement.lang === 'en' ? 'en' : 'vi';
            payload.products.forEach((product) => {
                const button = Array.from(document.querySelectorAll('.product-card .add-to-cart'))
                    .find((candidate) => candidate.dataset.productId === product.id);
                const card = button?.closest('.product-card');
                if (!button || !card) return;

                const title = card.querySelector('.product-info h3');
                const price = card.querySelector('.product-info [data-price-vnd]');
                const unit = card.querySelector('[data-product-unit-label]');
                const stock = card.querySelector('[data-stock-status]');
                if (title) {
                    title.dataset.en = product.nameEn;
                    title.dataset.vi = product.nameVi;
                    title.textContent = language === 'en' ? product.nameEn : product.nameVi;
                }
                if (price) {
                    price.dataset.priceVnd = String(product.priceVnd);
                    price.textContent = formatDisplayMoney(product.priceVnd, language);
                }
                if (unit) {
                    const englishUnit = product.unit === 'box' ? '/box' : `/${product.unit}`;
                    const vietnameseUnit = product.unit === 'box' ? '/hộp' : `/${product.unit}`;
                    unit.dataset.en = englishUnit;
                    unit.dataset.vi = vietnameseUnit;
                    unit.textContent = language === 'en' ? englishUnit : vietnameseUnit;
                }

                button.dataset.productPrice = String(product.priceVnd);
                button.dataset.productUnit = product.unit;
                button.dataset.productCategory = product.category;
                button.dataset.productName = product.nameVi;
                button.dataset.productNameVi = product.nameVi;
                button.dataset.productNameEn = product.nameEn;
                button.disabled = product.inStock === false;
                button.setAttribute('aria-disabled', String(product.inStock === false));
                if (stock) {
                    stock.dataset.en = product.stockKnown ? (product.inStock ? 'In stock — availability confirmed by shop' : 'Out of stock') : 'Availability confirmed by shop';
                    stock.dataset.vi = product.stockKnown ? (product.inStock ? 'Còn hàng — shop xác nhận khi nhận đơn' : 'Tạm hết hàng') : 'Shop xác nhận tình trạng hàng';
                    stock.textContent = stock.getAttribute(`data-${language}`);
                }

                const option = document.querySelector(`#product option[value="${CSS.escape(product.id)}"]`);
                if (option) {
                    option.disabled = product.inStock === false;
                    option.dataset.price = String(product.priceVnd);
                    option.dataset.productNameEn = product.nameEn;
                    option.dataset.productNameVi = product.nameVi;
                    option.dataset.unitEn = product.unit === 'box' ? '/box' : `/${product.unit}`;
                    option.dataset.unitVi = product.unit === 'box' ? '/hộp' : `/${product.unit}`;
                    option.dataset.en = `${product.nameEn} - ${formatDisplayMoney(product.priceVnd, 'en')}${option.dataset.unitEn}`;
                    option.dataset.vi = `${product.nameVi} - ${formatDisplayMoney(product.priceVnd, 'vi')}${option.dataset.unitVi}`;
                    option.textContent = `${language === 'en' ? product.nameEn : product.nameVi} — ${formatDisplayMoney(product.priceVnd, language)}${language === 'en' ? option.dataset.unitEn : option.dataset.unitVi}`;
                }
            });
        } catch (error) {
            logger.info('[App]', `Live catalogue unavailable; using published catalogue copy (${error.message})`);
        }
    }

    /**
     * Wait for DOM to be ready
     */
    waitForDOM() {
        return new Promise((resolve) => {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', resolve);
            } else {
                resolve();
            }
        });
    }

    /**
     * Initialize all managers
     */
    async initializeManagers() {
        logger.info('[App]', 'Initializing managers...');
        
        // Language Manager
        this.managers.language = new LanguageManager();
        this.managers.language.init();

        // Currency selection only changes displayed prices. The checkout stays VND.
        this.managers.currency = new CurrencyManager();
        this.managers.currency.init();
        
        // Navigation Manager
        this.managers.navigation = new NavigationManager();
        this.managers.navigation.init();
        
        // Form Handler
        this.managers.form = new FormHandler();
        this.managers.form.init();
        
        // Image Loader
        this.managers.imageLoader = new ImageLoader();
        this.managers.imageLoader.init();
        
        // Shopping Cart Manager
        if (APP_CONFIG.features.enableShoppingCart) {
            this.managers.cart = new ShoppingCartManager(appState, APP_CONFIG);
            this.managers.cart.init();
        }
        
        // Live Chat Widget
        if (APP_CONFIG.features.enableChatWidget) {
            this.managers.liveChat = new LiveChatWidget(appState, APP_CONFIG);
            this.managers.liveChat.init();
        }
        
        // Product Search & Filter Manager
        this.managers.productSearch = new ProductSearchManager(appState, APP_CONFIG);
        this.managers.productSearch.init();
        
        // Product Details Manager (catalogue details modal)
        this.managers.productDetails = new ProductDetailsManager(appState, APP_CONFIG);
        this.managers.productDetails.init();
        
        // Wishlist Manager (favorite products)
        this.managers.wishlist = new WishlistManager(appState, APP_CONFIG);
        this.managers.wishlist.init();
        
        // Comparison Manager (compare up to 3 products)
        this.managers.comparison = new ComparisonManager(appState, APP_CONFIG);
        this.managers.comparison.init();
        
        // Animation Manager (wait for external libraries)
        this.managers.animation = new AnimationManager();
        await this.managers.animation.init();
        
        logger.info('[App]', 'All managers initialized');
    }

    /**
     * Setup global event listeners
     */
    setupEventListeners() {
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this.managers.animation) {
                this.managers.animation.refreshAOS();
            }
        });

        window.addEventListener('online', () => {
            this.showNotification('You are back online', 'success');
        });

        window.addEventListener('offline', () => {
            this.showNotification('You are offline. Some features may be unavailable.', 'warning');
        });

        window.addEventListener('error', (event) => {
            logger.error('[App]', 'Global error:', event.error);
        });

        window.addEventListener('unhandledrejection', (event) => {
            logger.error('[App]', 'Unhandled promise rejection:', event.reason);
        });

        window.addEventListener('beforeunload', () => {
            appState.persist();
        });
    }

    /**
     * Register service worker for PWA
     */
    async registerServiceWorker() {
        if (!('serviceWorker' in navigator)) {
            return;
        }

        try {
            const registration = await navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
            logger.info('[App]', 'Service Worker registered:', registration.scope);
            
            registration.addEventListener('updatefound', () => {
                const newWorker = registration.installing;
                newWorker?.addEventListener('statechange', () => {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        this.showNotification('A new version is available. Refresh to update.', 'info');
                    }
                });
            });
        } catch (error) {
            logger.warn('[App]', 'Service Worker registration failed:', error);
        }
    }

    /**
     * Show notification toast
     * @param {string} message - Notification message
     * @param {string} type - Notification type (success, warning, error, info)
     */
    showNotification(message, type = 'info') {
        const bgColors = {
            success: 'var(--color-success)',
            warning: 'var(--color-warning)',
            error: 'var(--color-danger)',
            info: 'var(--color-info)'
        };

        const toast = document.createElement('div');
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.style.cssText = `
            position: fixed;
            bottom: 2rem;
            right: 2rem;
            background: ${bgColors[type]};
            color: white;
            padding: 1rem 1.5rem;
            border-radius: 0.5rem;
            box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
            z-index: 9999;
            max-width: 400px;
            animation: slideInUp 0.3s ease-out;
        `;
        toast.textContent = message;

        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.3s';
            setTimeout(() => toast.remove(), 300);
        }, 5000);
    }

    /**
     * Log performance metrics
     */
    logPerformanceMetrics() {
        if (!logger.enabled || typeof performance === 'undefined') return;

        const nav = performance.getEntriesByType?.('navigation')?.[0];
        const paint = performance.getEntriesByType?.('paint') || [];
        const firstPaint = paint.find((entry) => entry.name === 'first-contentful-paint')?.startTime;

        logger.info('[Perf]', {
            domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
            loadEvent: nav ? Math.round(nav.loadEventEnd) : null,
            firstContentfulPaint: firstPaint ? Math.round(firstPaint) : null
        });
    }

    /**
     * Get manager instance
     * @param {string} name - Manager name
     * @returns {object} Manager instance
     */
    getManager(name) {
        return this.managers[name];
    }

    /**
     * Check if app is initialized
     * @returns {boolean} Is initialized
     */
    isInitialized() {
        return this.initialized;
    }
}

// Create and export singleton instance
const app = new App();

export default app;
