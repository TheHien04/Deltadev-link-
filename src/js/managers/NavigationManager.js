/**
 * Navigation Manager
 * Handles navigation, mobile menu, smooth scrolling, and scroll effects
 * @module managers/NavigationManager
 */

import logger from '../utils/logger.js';
import appState from '../state/AppState.js';

class NavigationManager {
    constructor() {
        this.navbar = null;
        this.mobileMenuToggle = null;
        this.mobileMenu = null;
        this.navLinks = [];
        this.mobileNavLinks = [];
        this.isMenuOpen = false;
        this.lastScrollTop = 0;
    }

    /**
     * Initialize navigation manager
     */
    init() {
        logger.info('[NavigationManager] Initializing...');
        
        this.cacheElements();
        this.setupMobileMenu();
        this.setupSmoothScrolling();
        this.setupScrollEffects();
        this.setupActiveSection();
        
        logger.info('[NavigationManager] Initialized');
    }

    /**
     * Cache DOM elements
     */
    cacheElements() {
        this.navbar = document.getElementById('navbar');
        this.mobileMenuToggle = document.getElementById('mobileMenuToggle');
        this.mobileMenu = document.getElementById('mobileMenu');
        this.navLinks = Array.from(document.querySelectorAll('.nav-link'));
        this.mobileNavLinks = Array.from(document.querySelectorAll('.mobile-nav-link'));
    }

    /**
     * Setup mobile menu toggle
     */
    setupMobileMenu() {
        if (!this.mobileMenuToggle || !this.mobileMenu) {
            logger.warn('[NavigationManager] Mobile menu elements not found');
            return;
        }
        this.mobileMenu.inert = true;
        this.mobileMenu.setAttribute('aria-hidden', 'true');

        // Toggle menu on button click
        this.mobileMenuToggle.addEventListener('click', () => {
            this.toggleMobileMenu();
        });

        // Close menu on link click
        this.mobileNavLinks.forEach(link => {
            link.addEventListener('click', () => {
                this.closeMobileMenu(true);
            });
        });

        // Close menu on outside click
        document.addEventListener('click', (e) => {
            if (this.isMenuOpen && 
                !this.mobileMenu.contains(e.target) && 
                !this.mobileMenuToggle.contains(e.target)) {
                this.closeMobileMenu();
            }
        });

        // Close menu on escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isMenuOpen) {
                this.closeMobileMenu(true);
            }
        });
    }

    /**
     * Toggle mobile menu
     */
    toggleMobileMenu() {
        this.isMenuOpen = !this.isMenuOpen;
        
        this.mobileMenu.classList.toggle('active');
        this.mobileMenuToggle.classList.toggle('active');
        this.mobileMenuToggle.setAttribute('aria-expanded', this.isMenuOpen);
        this.mobileMenu.setAttribute('aria-hidden', String(!this.isMenuOpen));
        this.mobileMenu.inert = !this.isMenuOpen;
        
        // Prevent body scroll when menu is open
        document.body.style.overflow = this.isMenuOpen ? 'hidden' : '';
        if (this.isMenuOpen) this.mobileMenuLinks[0]?.focus();
        
        // Update state
        appState.set('isMenuOpen', this.isMenuOpen);
    }

    /**
     * Close mobile menu
     */
    closeMobileMenu(returnFocus = false) {
        if (!this.isMenuOpen) return;
        
        this.isMenuOpen = false;
        this.mobileMenu.classList.remove('active');
        this.mobileMenuToggle.classList.remove('active');
        this.mobileMenuToggle.setAttribute('aria-expanded', 'false');
        this.mobileMenu.setAttribute('aria-hidden', 'true');
        this.mobileMenu.inert = true;
        document.body.style.overflow = '';
        if (returnFocus) this.mobileMenuToggle.focus();
        
        appState.set('isMenuOpen', false);
    }

    /**
     * Setup smooth scrolling for anchor links
     */
    setupSmoothScrolling() {
        const allLinks = [...this.navLinks, ...this.mobileNavLinks];
        
        allLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const href = link.getAttribute('href');
                
                if (href && href.startsWith('#')) {
                    e.preventDefault();
                    
                    const targetId = href.substring(1);
                    const targetElement = document.getElementById(targetId);
                    
                    if (targetElement) {
                        this.scrollToElement(targetElement);
                    }
                }
            });
        });
    }

    /**
     * Scroll to element smoothly
     * @param {HTMLElement} element - Target element
     */
    scrollToElement(element) {
        const navbarHeight = this.navbar?.offsetHeight || 80;
        const elementPosition = element.getBoundingClientRect().top + window.pageYOffset;
        const offsetPosition = elementPosition - navbarHeight;
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        window.scrollTo({
            top: offsetPosition,
            behavior: reduceMotion ? 'auto' : 'smooth'
        });
    }

    /**
     * Setup scroll effects (navbar background, hide/show)
     */
    setupScrollEffects() {
        let ticking = false;

        window.addEventListener('scroll', () => {
            if (!ticking) {
                window.requestAnimationFrame(() => {
                    this.handleScroll();
                    ticking = false;
                });
                ticking = true;
            }
        });
    }

    /**
     * Handle scroll events
     */
    handleScroll() {
        const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
        
        // Update state
        appState.set('scrollPosition', scrollTop);

        // Add/remove scrolled class to navbar
        if (this.navbar) {
            if (scrollTop > 50) {
                this.navbar.classList.add('scrolled');
                appState.set('isScrolled', true);
            } else {
                this.navbar.classList.remove('scrolled');
                appState.set('isScrolled', false);
            }
        }

        this.lastScrollTop = scrollTop;
    }

    /**
     * Setup active section highlighting
     */
    setupActiveSection() {
        const sections = Array.from(document.querySelectorAll('section[id]'));
        
        if (sections.length === 0) return;

        const observerOptions = {
            root: null,
            rootMargin: '-20% 0px -70% 0px',
            threshold: 0
        };

        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const sectionId = entry.target.id;
                    this.setActiveLink(sectionId);
                    appState.set('currentSection', sectionId);
                }
            });
        }, observerOptions);

        sections.forEach(section => {
            observer.observe(section);
        });
    }

    /**
     * Set active navigation link
     * @param {string} sectionId - Active section ID
     */
    setActiveLink(sectionId) {
        // Desktop links
        this.navLinks.forEach(link => {
            const href = link.getAttribute('href').substring(1);
            if (href === sectionId) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });

        // Mobile links
        this.mobileNavLinks.forEach(link => {
            const href = link.getAttribute('href').substring(1);
            if (href === sectionId) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });
    }
}

export default NavigationManager;
