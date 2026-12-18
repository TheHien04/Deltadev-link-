/**
 * Application Configuration
 * Central configuration file for the entire application
 * @module config/app.config
 */

import { deepFreeze } from '../utils/security.js';

export const APP_CONFIG = {
    // Application Info
    app: {
        name: 'DeltaDev Link',
        version: '3.6.1',
        description: 'Bilingual storefront with server-backed order requests and shop confirmation',
        author: 'DeltaDev Link Team',
        buildDate: '2026-12-18'
    },

    // Contact Information
    contact: {
        businessName: 'DeltaDev Link',
        phone: '+84373948649',
        phoneDisplay: '0373 948 649',
        email: 'thesundaybite@gmail.com',
        address: 'Mekong Delta, Vietnam',
        addressShort: 'Mekong Delta, Vietnam',
        zaloNumber: '84373948649', // Without + for Zalo deep link
    },

    // Language Configuration
    language: {
        default: 'vi',
        supported: ['en', 'vi'],
        fallback: 'en'
    },

    // Animation Configuration
    animation: {
        aos: {
            duration: 800,
            offset: 100,
            easing: 'ease-in-out',
            once: true,
            mirror: false
        },
        gsap: {
            duration: 1,
            ease: 'power2.out'
        }
    },

    // Products Configuration
    products: {
        classic: {
            id: 'classic',
            price: 200000,
            currency: '₫',
            unit: 'kg'
        },
        gift: {
            id: 'gift',
            price: 205000,
            currency: '₫',
            unit: 'box'
        },
        lean: {
            id: 'lean',
            price: 230000,
            currency: '₫',
            unit: 'kg'
        }
    },

    // Form Configuration
    form: {
        validation: {
            phone: {
                pattern: /^(0|\+84)(3|5|7|8|9)\d{8}$/,
                message: 'Please enter a valid Vietnamese mobile number'
            },
            name: {
                minLength: 2,
                message: 'Name must be at least 2 characters'
            }
        }
    },

    // Performance Monitoring
    performance: {
        enabled: true,
        reportInterval: 30000, // 30 seconds
        thresholds: {
            lcp: 2500, // Largest Contentful Paint
            fid: 100,  // First Input Delay
            cls: 0.1   // Cumulative Layout Shift
        }
    },

    // API Endpoints (if needed in future)
    api: {
        baseUrl: '',
        endpoints: {
            order: '/api/orders',
            contact: '/api/contact'
        }
    },

    // Feature Flags
    features: {
        enableServiceWorker: true,
        enableAnalytics: true,
        enableChatWidget: true,
        enableShoppingCart: true
    },

    // Shopping Cart Configuration
    cart: {
        currency: 'VNĐ',
        maxQuantityPerItem: 20
    },

    // Live Chat Configuration
    liveChat: {
        zalo: {
            enabled: true
        },
        facebook: {
            enabled: true,
            pageId: 'nthehien04',
            pageUrl: 'https://www.facebook.com/nthehien04',
            appId: ''
        },
        whatsapp: {
            enabled: true,
            phoneNumber: '84373948649' // International format without +
        }
    },

    // SEO Configuration
    seo: {
        siteName: 'DeltaDev Link',
        siteUrl: 'https://deltadevlink.com',
        twitterHandle: '@deltadevlink',
        ogImage: '/src/assets/images/delta-mekong-buffalo-app.png'
    },

    // Analytics — leave empty until real IDs are issued. Placeholders are never loaded.
    analytics: {
        googleAnalyticsId: ''
    },

    payments: {
        acceptedMethods: ['COD', 'Bank transfer', 'MoMo', 'ZaloPay', 'VNPay'],
        instructions: 'Confirm payment instructions with the shop on Zalo.'
    }
};

deepFreeze(APP_CONFIG);

export default APP_CONFIG;
