/**
 * Product Details Manager
 * Handles the product details modal
 * @module managers/ProductDetailsManager
 */

import logger from '../utils/logger.js';
import { escapeHtml } from '../utils/security.js';
import { formatDisplayMoney } from '../services/CurrencyService.js';

export class ProductDetailsManager {
    constructor(appState, config) {
        this.appState = appState;
        this.config = config;
        this.modal = null;
        this.currentProduct = null;
        this.returnFocusTarget = null;
    }

    /**
     * Initialize product details manager
     */
    init() {
        logger.info('[ProductDetailsManager] Initializing...');
        
        this.createModal();
        this.attachEventListeners();
        document.addEventListener('currencyChanged', () => this.refreshDisplayedPrice());
        document.addEventListener('exchangeRatesUpdated', () => this.refreshDisplayedPrice());
        
        logger.info('[ProductDetailsManager] Initialized successfully');
    }

    /**
     * Create product details modal
     */
    createModal() {
        const modal = document.createElement('div');
        modal.id = 'productDetailsModal';
        modal.className = 'fixed inset-0 bg-black/70 backdrop-blur-sm hidden z-[100] flex items-center justify-center p-4';
        modal.setAttribute('aria-hidden', 'true');
        modal.inert = true;
        modal.innerHTML = `
            <div class="bg-white rounded-3xl max-w-6xl w-full max-h-[90vh] overflow-y-auto relative">
                <!-- Close Button -->
                <button id="closeProductModal" class="absolute top-4 right-4 w-10 h-10 bg-white rounded-full shadow-lg flex items-center justify-center hover:bg-gray-100 transition z-10">
                    <svg class="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                </button>

                <!-- Product Details Content -->
                <div id="modalContent" class="p-6 md:p-8">
                    <!-- Content will be injected here -->
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        this.modal = modal;
    }

    /**
     * Attach event listeners
     */
    attachEventListeners() {
        // Close modal
        document.getElementById('closeProductModal')?.addEventListener('click', () => this.closeModal());
        this.modal?.addEventListener('click', (e) => {
            if (e.target === this.modal) this.closeModal();
        });

        // Product card clicks - open details
        document.addEventListener('click', (e) => {
            // Check if clicked on add-to-cart button - let ShoppingCartManager handle it
            if (e.target.closest('.add-to-cart')) {
                return; // Don't open modal, let event bubble to ShoppingCartManager
            }
            
            const productCard = e.target.closest('.product-card');
            if (productCard && 
                !e.target.closest('.coming-soon') &&
                !e.target.closest('.social-proof') &&
                !e.target.closest('.stock-info') &&
                !e.target.closest('.wishlist-btn') &&
                !e.target.closest('.compare-btn')) {
                const button = productCard.querySelector('.add-to-cart');
                if (button) {
                    this.returnFocusTarget = e.target.closest('.product-details-trigger') || productCard;
                    productCard.tabIndex = -1;
                    this.showProductDetails({
                        id: button.dataset.productId,
                        name: productCard.querySelector('.product-info h3')?.textContent?.trim() || button.dataset.productName,
                        nameEn: productCard.querySelector('.product-info h3')?.getAttribute('data-en') || button.dataset.productNameEn,
                        nameVi: productCard.querySelector('.product-info h3')?.getAttribute('data-vi') || button.dataset.productName,
                        price: parseInt(button.dataset.productPrice),
                        unit: button.dataset.productUnit || 'kg',
                        image: button.dataset.productImage,
                        description: productCard.querySelector('.product-info p')?.textContent || ''
                    });
                }
            }
        });

        document.addEventListener('keydown', (event) => {
            if (!this.modal || this.modal.classList.contains('hidden')) return;
            if (event.key === 'Escape') this.closeModal();
            if (event.key === 'Tab') this.trapModalFocus(event);
        });
    }

    /**
     * Show product details modal
     */
    showProductDetails(product) {
        this.currentProduct = product;
        const modalContent = document.getElementById('modalContent');
        if (!modalContent) return;

        const language = this.appState.get('currentLanguage') || 'vi';
        const maxQuantity = this.config.cart.maxQuantityPerItem;
        document.getElementById('closeProductModal')?.setAttribute('aria-label', language === 'vi' ? 'Đóng chi tiết sản phẩm' : 'Close product details');
        const text = language === 'vi'
            ? { availability: 'Tình trạng hàng và chi tiết sản phẩm cần được shop xác nhận.', quantity: 'Số lượng', add: 'Thêm vào giỏ', wishlist: 'Yêu thích', compare: 'So sánh' }
            : { availability: 'Ask the shop to confirm availability and product details.', quantity: 'Quantity', add: 'Add to cart', wishlist: 'Add to wishlist', compare: 'Compare' };

        modalContent.innerHTML = `
            <div class="grid md:grid-cols-2 gap-8">
                <div class="aspect-square overflow-hidden rounded-2xl bg-gray-100">
                    <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" class="h-full w-full object-cover">
                </div>
                <div class="space-y-6">
                    <h2 id="modalProductTitle" class="text-3xl font-bold text-gray-800">${escapeHtml(product.name)}</h2>
                    <div class="border-y border-gray-200 py-4">
                        <span class="text-4xl font-bold text-primary">${this.formatPrice(product.price)}</span>
                        <span class="text-gray-500"> / ${escapeHtml(product.unit || 'kg')}</span>
                    </div>
                    <p class="leading-relaxed text-gray-600">${escapeHtml(product.description)}</p>
                    <p class="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">${text.availability}</p>
                    <div>
                        <label for="productQty" class="mb-2 block text-sm font-semibold">${text.quantity}</label>
                        <div class="flex items-center gap-3">
                            <button type="button" id="decreaseQty" class="rounded border px-3 py-2" aria-label="Decrease quantity">−</button>
                            <input type="number" id="productQty" value="1" min="1" max="${maxQuantity}" inputmode="numeric" class="w-20 rounded border px-3 py-2 text-center">
                            <button type="button" id="increaseQty" class="rounded border px-3 py-2" aria-label="Increase quantity">+</button>
                            <span class="text-gray-500">${escapeHtml(product.unit || 'kg')}</span>
                        </div>
                    </div>
                    <div class="flex flex-wrap gap-3">
                        <button type="button" id="modalAddToCart" class="rounded-xl bg-primary px-5 py-3 font-semibold text-white">${text.add}</button>
                        <button type="button" id="addToWishlist" class="rounded-xl border px-5 py-3">${text.wishlist}</button>
                        <button type="button" id="addToCompare" class="rounded-xl border px-5 py-3">${text.compare}</button>
                    </div>
                </div>
            </div>
        `;

        this.attachModalEventListeners(product);
        this.modal.classList.remove('hidden');
        this.modal.setAttribute('role', 'dialog');
        this.modal.setAttribute('aria-modal', 'true');
        this.modal.setAttribute('aria-labelledby', 'modalProductTitle');
        this.modal.setAttribute('aria-hidden', 'false');
        this.modal.inert = false;
        document.body.style.overflow = 'hidden';
        document.getElementById('closeProductModal')?.focus();
    }

    /**
     * Attach modal-specific event listeners
     */
    attachModalEventListeners(product) {
        // Product Variant Selection
        document.querySelectorAll('.variant-option').forEach(btn => {
            btn.addEventListener('click', () => {
                // Remove active from all
                document.querySelectorAll('.variant-option').forEach(b => {
                    b.classList.remove('active', 'border-primary', 'bg-primary/10', 'text-primary');
                    b.classList.add('border-gray-200');
                });
                // Add active to clicked
                btn.classList.add('active', 'border-primary', 'bg-primary/10', 'text-primary');
                btn.classList.remove('border-gray-200');
            });
        });
        
        // Quantity controls
        const qtyInput = document.getElementById('productQty');
        const decreaseBtn = document.getElementById('decreaseQty');
        const increaseBtn = document.getElementById('increaseQty');
        
        decreaseBtn?.addEventListener('click', () => {
            const current = Number.parseInt(qtyInput.value, 10) || 1;
            if (current > 1) qtyInput.value = current - 1;
        });
        
        increaseBtn?.addEventListener('click', () => {
            const current = Number.parseInt(qtyInput.value, 10) || 1;
            if (current < this.config.cart.maxQuantityPerItem) qtyInput.value = current + 1;
        });
        
        // Add to cart from modal
        document.getElementById('modalAddToCart')?.addEventListener('click', () => {
            const quantity = Number.parseInt(qtyInput.value, 10);
            this.addToCartFromModal(product, quantity);
        });
        
        // Wishlist
        document.getElementById('addToWishlist')?.addEventListener('click', () => {
            this.toggleWishlist(product);
        });
        
        // Compare
        document.getElementById('addToCompare')?.addEventListener('click', () => {
            this.toggleCompare(product);
        });
    }

    /**
     * Add to cart from modal with quantity
     */
    addToCartFromModal(product, quantity) {
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > this.config.cart.maxQuantityPerItem) {
            this.showNotification('error', `Số lượng phải từ 1 đến ${this.config.cart.maxQuantityPerItem}.`);
            return;
        }

        document.dispatchEvent(new CustomEvent('addToCart', {
            detail: { ...product, quantity }
        }));
        this.closeModal();
    }

    /**
     * Toggle wishlist
     */
    toggleWishlist(product) {
        let wishlist;
        try {
            const stored = JSON.parse(localStorage.getItem('wishlist') || '[]');
            wishlist = Array.isArray(stored) ? stored.filter((item) => typeof item?.id === 'string') : [];
        } catch {
            wishlist = [];
        }
        const exists = wishlist.some(p => p.id === product.id);
        
        const nextWishlist = exists
            ? wishlist.filter(p => p.id !== product.id)
            : [...wishlist, product];
        try {
            localStorage.setItem('wishlist', JSON.stringify(nextWishlist));
        } catch {
            this.showNotification('error', 'Không thể lưu danh sách yêu thích trong trình duyệt này.');
            return;
        }

        this.showNotification(exists ? 'info' : 'success', exists ? 'Đã xóa khỏi yêu thích' : 'Đã thêm vào yêu thích!');
        document.getElementById('addToWishlist')?.classList.toggle('bg-red-50', !exists);
        document.getElementById('addToWishlist')?.classList.toggle('border-red-500', !exists);
        document.getElementById('addToWishlist')?.classList.toggle('text-red-600', !exists);
        
        // Dispatch event
        document.dispatchEvent(new CustomEvent('wishlistUpdated'));
    }

    /**
     * Toggle compare
     */
    toggleCompare(product) {
        let compare;
        try {
            const stored = JSON.parse(localStorage.getItem('compare') || '[]');
            compare = Array.isArray(stored) ? stored.filter((item) => typeof item?.id === 'string') : [];
        } catch {
            compare = [];
        }
        const exists = compare.some(p => p.id === product.id);
        
        if (!exists && compare.length >= 3) {
            this.showNotification('error', 'Chỉ có thể so sánh tối đa 3 sản phẩm');
            return;
        }

        const nextCompare = exists ? compare.filter(p => p.id !== product.id) : [...compare, product];
        try {
            localStorage.setItem('compare', JSON.stringify(nextCompare));
        } catch {
            this.showNotification('error', 'Không thể lưu danh sách so sánh trong trình duyệt này.');
            return;
        }

        this.showNotification(exists ? 'info' : 'success', exists ? 'Đã xóa khỏi so sánh' : 'Đã thêm vào so sánh!');
        document.getElementById('addToCompare')?.classList.toggle('bg-blue-50', !exists);
        document.getElementById('addToCompare')?.classList.toggle('border-blue-500', !exists);
        document.getElementById('addToCompare')?.classList.toggle('text-blue-600', !exists);
        
        // Dispatch event
        document.dispatchEvent(new CustomEvent('compareUpdated'));
    }

    /**
     * Close modal
     */
    closeModal() {
        this.modal?.classList.add('hidden');
        this.modal?.setAttribute('aria-hidden', 'true');
        if (this.modal) this.modal.inert = true;
        document.body.style.overflow = '';
        this.currentProduct = null;
        this.returnFocusTarget?.focus();
        this.returnFocusTarget = null;
    }

    trapModalFocus(event) {
        const focusable = Array.from(this.modal.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter((node) => node.getClientRects().length > 0);
        if (!focusable.length) {
            event.preventDefault();
            this.modal.focus();
            return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }



    /**
     * Format price
     */
    formatPrice(price) {
        return formatDisplayMoney(price);
    }

    refreshDisplayedPrice() {
        if (this.currentProduct && !this.modal?.classList.contains('hidden')) {
            this.showProductDetails(this.currentProduct);
        }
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

export default ProductDetailsManager;
