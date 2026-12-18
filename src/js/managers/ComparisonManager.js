/**
 * Product Comparison Manager
 * Handles product comparison functionality
 * @module managers/ComparisonManager
 */

import { formatDisplayMoney } from '../services/CurrencyService.js';
import logger from '../utils/logger.js';
import { escapeHtml } from '../utils/security.js';

export class ComparisonManager {
    constructor(appState, config) {
        this.appState = appState;
        this.config = config;
        this.compareList = [];
        this.maxCompare = 3;
        this.panel = null;
        this.button = null;
    }

    /**
     * Initialize comparison manager
     */
    init() {
        logger.info('[ComparisonManager] Initializing...');
        
        this.loadCompareList();
        this.createComparisonUI();
        this.attachEventListeners();
        this.updateCompareCount();
        
        logger.info('[ComparisonManager] Initialized with', this.compareList.length, 'items');
    }

    /**
     * Load comparison list from localStorage
     */
    loadCompareList() {
        try {
            const saved = localStorage.getItem('compare');
            const parsed = saved ? JSON.parse(saved) : [];
            const normalized = new Map();
            if (Array.isArray(parsed)) {
                parsed.forEach((item) => {
                    if (typeof item?.id !== 'string' || normalized.size >= this.maxCompare || normalized.has(item.id)) return;
                    const product = this.getCatalogProduct(item.id);
                    if (product) normalized.set(product.id, product);
                });
            }
            this.compareList = Array.from(normalized.values());
            this.saveCompareList();
        } catch (error) {
            logger.error('[ComparisonManager] Failed to load compare list:', error);
            this.compareList = [];
        }
    }

    getCatalogProduct(productId) {
        const button = Array.from(document.querySelectorAll('.product-card .add-to-cart'))
            .find((candidate) => candidate.dataset.productId === productId);
        if (!button) return null;
        const price = Number.parseInt(button.dataset.productPrice, 10);
        if (!Number.isSafeInteger(price) || price <= 0) return null;
        return {
            id: button.dataset.productId,
            name: button.dataset.productName || button.dataset.productNameVi || button.dataset.productNameEn || '',
            nameEn: button.dataset.productNameEn || button.dataset.productName || '',
            nameVi: button.dataset.productNameVi || button.dataset.productName || '',
            price,
            image: button.dataset.productImage || '',
            unit: button.dataset.productUnit || 'kg'
        };
    }

    /**
     * Save comparison list to localStorage
     */
    saveCompareList() {
        try {
            localStorage.setItem('compare', JSON.stringify(this.compareList));
        } catch (error) {
            logger.error('[ComparisonManager] Failed to save compare list:', error);
        }
    }

    /**
     * Create comparison UI (button + modal)
     */
    createComparisonUI() {
        // Create comparison button in navbar
        const nav = document.querySelector('nav .container');
        if (nav) {
            const compareBtn = document.createElement('button');
            compareBtn.type = 'button';
            compareBtn.id = 'compareButton';
            compareBtn.className = 'nav-icon-button hidden';
            compareBtn.setAttribute('aria-controls', 'comparisonModal');
            compareBtn.setAttribute('aria-label', 'Compare selected products');
            compareBtn.innerHTML = `
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                </svg>
                <span id="compareCount" class="nav-badge">0</span>
            `;
            
            // Insert before wishlist or cart button
            const wishlistBtn = document.getElementById('wishlistButton');
            const cartBtn = document.querySelector('[data-cart-button]');
            const beforeElement = wishlistBtn || cartBtn;
            
            if (beforeElement) {
                beforeElement.parentNode.insertBefore(compareBtn, beforeElement);
            } else {
                nav.appendChild(compareBtn);
            }
            this.button = compareBtn;
        }

        // Create comparison modal
        const modal = document.createElement('div');
        modal.id = 'comparisonModal';
        modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm hidden z-[100] flex items-center justify-center p-4';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.innerHTML = `
            <div class="bg-white rounded-3xl max-w-7xl w-full max-h-[90vh] overflow-y-auto relative">
                <!-- Close Button -->
                <button id="closeComparisonModal" class="absolute top-4 right-4 w-10 h-10 bg-white rounded-full shadow-lg flex items-center justify-center hover:bg-gray-100 transition z-10">
                    <svg class="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                </button>

                <!-- Comparison Content -->
                <div class="p-6 md:p-8">
                    <h2 class="text-3xl font-bold mb-6 flex items-center gap-2">
                        <svg class="w-8 h-8 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                        </svg>
                        <span data-en="Compare Products" data-vi="So sánh sản phẩm">So sánh sản phẩm</span>
                    </h2>
                    
                    <!-- Empty State -->
                    <div id="comparisonEmpty" class="text-center py-12 hidden">
                        <svg class="w-24 h-24 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/>
                        </svg>
                        <p class="text-gray-500" data-en="Add products to compare" data-vi="Thêm sản phẩm để so sánh">Thêm sản phẩm để so sánh (tối đa 3)</p>
                    </div>
                    
                    <!-- Comparison Table -->
                    <div id="comparisonTable" class="hidden">
                        <!-- Table will be injected here -->
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        this.panel = modal;
    }

    /**
     * Attach event listeners
     */
    attachEventListeners() {
        // Open comparison modal
        this.button?.addEventListener('click', () => this.openComparison());
        
        // Close comparison modal
        document.getElementById('closeComparisonModal')?.addEventListener('click', () => this.closeComparison());
        
        // Close on outside click
        this.panel?.addEventListener('click', (e) => {
            if (e.target === this.panel) this.closeComparison();
        });
        
        // ESC key to close
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !this.panel?.classList.contains('hidden')) {
                this.closeComparison();
            }
        });
        
        // Listen for compare updates from other managers
        document.addEventListener('compareUpdated', () => {
            this.loadCompareList();
            this.updateCompareCount();
            this.renderComparison();
        });
        document.addEventListener('languageChanged', () => this.renderComparison());
        document.addEventListener('currencyChanged', () => this.renderComparison());
        document.addEventListener('exchangeRatesUpdated', () => this.renderComparison());
    }

    /**
     * Toggle product in comparison
     */
    toggleCompare(product) {
        product = this.getCatalogProduct(product?.id);
        if (!product) return false;
        const exists = this.compareList.find(p => p.id === product.id);
        
        if (exists) {
            this.compareList = this.compareList.filter(p => p.id !== product.id);
            this.showNotification('info', 'Đã xóa khỏi so sánh');
        } else {
            if (this.compareList.length >= this.maxCompare) {
                this.showNotification('error', `Chỉ có thể so sánh tối đa ${this.maxCompare} sản phẩm`);
                return false;
            }
            this.compareList.push(product);
            this.showNotification('success', '✓ Đã thêm vào so sánh!');
        }
        
        this.saveCompareList();
        this.updateCompareCount();
        this.renderComparison();
        
        // Dispatch event
        document.dispatchEvent(new CustomEvent('compareUpdated'));
        
        return true;
    }

    /**
     * Update comparison count badge
     */
    updateCompareCount() {
        const count = this.compareList.length;
        const countBadge = document.getElementById('compareCount');
        
        if (countBadge) {
            countBadge.textContent = count;
        }
        
        // Show/hide compare button
        if (this.button) {
            this.button.classList.toggle('hidden', count === 0);
        }
    }

    updateComparisonLanguage() {
        const language = document.documentElement.lang || 'vi';
        this.panel?.querySelectorAll('[data-en], [data-vi]').forEach((element) => {
            const text = element.getAttribute(`data-${language}`);
            if (text) element.textContent = text;
        });
    }

    /**
     * Render comparison table
     */
    renderComparison() {
        const table = document.getElementById('comparisonTable');
        const emptyState = document.getElementById('comparisonEmpty');
        
        if (!table || !emptyState) return;
        
        if (this.compareList.length === 0) {
            table.classList.add('hidden');
            emptyState.classList.remove('hidden');
            return;
        }
        
        table.classList.remove('hidden');
        emptyState.classList.add('hidden');
        const language = document.documentElement.lang || 'vi';
        
        // Compare only catalogue facts currently available on the page.
        table.innerHTML = `
            <div class="overflow-x-auto">
                <table class="w-full border-collapse">
                    <thead>
                        <tr class="border-b-2 border-gray-200">
                            <th class="p-4 text-left font-semibold sticky left-0 bg-white z-10" data-en="Product" data-vi="Sản phẩm">Product</th>
                            ${this.compareList.map(product => {
                                const name = language === 'en' ? product.nameEn : product.nameVi;
                                return `
                                <th class="p-4 text-center min-w-[200px]">
                                    <div class="relative">
                                        <button type="button" class="remove-from-compare absolute top-0 right-0 w-6 h-6 bg-red-500 text-white rounded-full" data-product-id="${escapeHtml(product.id)}" aria-label="Remove product">×</button>
                                        <img src="${escapeHtml(product.image || '')}" alt="${escapeHtml(name)}" class="w-32 h-32 object-cover rounded-lg mx-auto mb-3">
                                        <h3 class="font-bold text-sm">${escapeHtml(name)}</h3>
                                    </div>
                                </th>
                            `;
                            }).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        <tr class="border-b border-gray-100">
                            <td class="p-4 font-semibold sticky left-0 bg-white" data-en="Catalogue price" data-vi="Giá niêm yết">Catalogue price</td>
                            ${this.compareList.map(product => `
                                <td class="p-4 text-center">
                                    <span class="text-primary font-bold text-lg">${this.formatPrice(product.price)} / ${escapeHtml(product.unit || 'kg')}</span>
                                </td>
                            `).join('')}
                        </tr>
                        <tr>
                            <td class="p-4 font-semibold sticky left-0 bg-white" data-en="Availability" data-vi="Tình trạng hàng">Availability</td>
                            ${this.compareList.map(() => `
                                <td class="p-4 text-center text-gray-600" data-en="Confirm with the shop" data-vi="Shop xác nhận">Confirm with the shop</td>
                            `).join('')}
                        </tr>
                        <tr>
                            <td class="p-4 font-semibold sticky left-0 bg-white" data-en="Action" data-vi="Hành động">Action</td>
                            ${this.compareList.map(product => `
                                <td class="p-4 text-center">
                                    <button type="button" class="add-to-cart-from-compare px-4 py-2 bg-primary text-white rounded-lg w-full" data-product-id="${escapeHtml(product.id)}" data-en="Add to cart" data-vi="Thêm vào giỏ">Add to cart</button>
                                </td>
                            `).join('')}
                        </tr>
                    </tbody>
                </table>
            </div>
            <div class="mt-6 flex justify-center">
                <button type="button" id="clearComparison" class="px-6 py-3 border-2 border-gray-300 rounded-lg" data-en="Clear all" data-vi="Xóa tất cả">Clear all</button>
            </div>
        `;
        this.updateComparisonLanguage();
        
        // Attach event listeners
        table.querySelectorAll('.remove-from-compare').forEach(btn => {
            btn.addEventListener('click', () => {
                const productId = btn.dataset.productId;
                this.removeFromCompare(productId);
            });
        });
        
        table.querySelectorAll('.add-to-cart-from-compare').forEach((btn) => {
            btn.addEventListener('click', () => {
                const product = this.compareList.find((item) => item.id === btn.dataset.productId);
                if (product) document.dispatchEvent(new CustomEvent('addToCart', {
                    detail: { ...product, quantity: 1 }
                }));
            });
        });
        
        document.getElementById('clearComparison')?.addEventListener('click', () => {
            this.clearComparison();
        });
    }

    /**
     * Remove product from comparison
     */
    removeFromCompare(productId) {
        this.compareList = this.compareList.filter(p => p.id !== productId);
        this.saveCompareList();
        this.updateCompareCount();
        this.renderComparison();
        document.dispatchEvent(new CustomEvent('compareUpdated'));
    }

    /**
     * Clear all comparison
     */
    clearComparison() {
        this.compareList = [];
        this.saveCompareList();
        this.updateCompareCount();
        this.renderComparison();
        document.dispatchEvent(new CustomEvent('compareUpdated'));
        this.showNotification('info', 'Đã xóa tất cả');
    }

    /**
     * Open comparison modal
     */
    openComparison() {
        this.renderComparison();
        this.panel?.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }

    /**
     * Close comparison modal
     */
    closeComparison() {
        this.panel?.classList.add('hidden');
        document.body.style.overflow = '';
    }



    /**
     * Format price
     */
    formatPrice(price) {
        return formatDisplayMoney(price);
    }

    /**
     * Show notification
     */
    showNotification(type, message) {
        const notification = document.createElement('div');
        notification.className = `fixed top-24 right-8 px-6 py-3 rounded-lg shadow-lg z-[110] transform transition-all duration-300 ${
            type === 'success' ? 'bg-green-500 text-white' : 
            type === 'error' ? 'bg-red-500 text-white' : 
            'bg-blue-500 text-white'
        }`;
        notification.textContent = message;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.classList.add('opacity-0', 'translate-x-8');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

export default ComparisonManager;
