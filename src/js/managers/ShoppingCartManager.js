/**
 * Shopping Cart Manager
 * Handles shopping cart functionality
 * @module managers/ShoppingCartManager
 */

import logger from '../utils/logger.js';
import { formatDisplayMoney } from '../services/CurrencyService.js';
import { escapeHtml } from '../utils/security.js';
import CartCheckoutManager from './CartCheckoutManager.js';

export class ShoppingCartManager {
    constructor(appState, config) {
        this.appState = appState;
        this.config = config;
        this.cart = [];
        this.cartElement = null;
        this.cartBadge = null;
        this.cartPanel = null;
        this.currentLanguage = 'vi';
        this.checkoutManager = new CartCheckoutManager({
            getCart: () => this.cart,
            getLanguage: () => this.currentLanguage,
            config: this.config,
            formatPrice: (price) => this.formatPrice(price),
            removeOrderedItems: (orderedItems) => {
                const orderedQuantities = new Map(orderedItems.map(({ productId, quantity }) => [productId, quantity]));
                this.cart = this.cart
                    .map((item) => ({
                        ...item,
                        quantity: item.quantity - (orderedQuantities.get(item.id) || 0)
                    }))
                    .filter((item) => item.quantity > 0);
                this.appState.setState({ cart: this.cart });
                this.updateCartUI();
            },
            onFinish: () => this.updateCartSummary()
        });
    }

    /**
     * Initialize shopping cart
     */
    init() {
        logger.info('[ShoppingCartManager] Initializing...');
        
        // Load language
        this.currentLanguage = this.appState.get('currentLanguage') || 'vi';
        
        // Listen for language changes
        document.addEventListener('languageChanged', (e) => {
            this.currentLanguage = e.detail.language;
            this.updateCartLanguage();
            this.updateCartSummary();
        });
        document.addEventListener('currencyChanged', () => this.updateCartUI());
        document.addEventListener('exchangeRatesUpdated', () => this.updateCartUI());
        
        // Load cart from localStorage
        this.loadCart();
        
        // Create cart UI
        this.createCartUI();
        
        // Attach event listeners
        this.attachEventListeners();
        
        // Subscribe to state changes
        this.appState.subscribe('cart', (newCart) => {
            this.cart = newCart;
            this.updateCartUI();
            this.saveCart();
        });
        this.updateCartLanguage();
        this.updateCartUI();
        
        logger.info('[ShoppingCartManager] Initialized successfully');
    }

    /**
     * Create cart UI elements
     */
    createCartUI() {
        // Reuse the header cart control when the storefront provides one.
        let cartButton = document.querySelector('[data-cart-button]');
        if (!cartButton) {
            cartButton = document.createElement('button');
            cartButton.id = 'cartButton';
            cartButton.className = 'fixed bottom-6 left-6 w-14 h-14 bg-primary text-white rounded-full shadow-lg hover:bg-primary-dark transition-all transform hover:scale-110 z-50 flex items-center justify-center';
            cartButton.type = 'button';
            cartButton.innerHTML = `
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
                </svg>
            `;
            document.body.appendChild(cartButton);
        }
        cartButton.setAttribute('aria-controls', 'cartPanel');
        cartButton.setAttribute('aria-expanded', 'false');
        cartButton.setAttribute('aria-label', this.currentLanguage === 'vi' ? 'Mở giỏ hàng' : 'Open shopping cart');
        let badge = cartButton.querySelector('#cartBadge');
        if (!badge) {
            badge = document.createElement('span');
            badge.id = 'cartBadge';
            badge.className = 'absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center hidden';
            badge.textContent = '0';
            cartButton.appendChild(badge);
        }
        this.cartElement = cartButton;
        this.cartBadge = badge;

        // Create cart panel
        const cartPanel = document.createElement('div');
        cartPanel.id = 'cartPanel';
        cartPanel.className = 'fixed top-0 right-0 h-full w-full md:w-96 bg-white shadow-2xl transform translate-x-full transition-transform duration-300 z-50 overflow-hidden flex flex-col';
        cartPanel.setAttribute('role', 'dialog');
        cartPanel.setAttribute('aria-modal', 'true');
        cartPanel.setAttribute('aria-labelledby', 'cartTitle');
        cartPanel.setAttribute('aria-hidden', 'true');
        cartPanel.inert = true;
        cartPanel.innerHTML = `
            <div class="bg-primary text-white p-6 flex justify-between items-center">
                <h3 id="cartTitle" class="text-xl font-bold text-white" data-en="Shopping Cart" data-vi="Giỏ hàng">Shopping Cart</h3>
                <button type="button" id="closeCart" class="text-white hover:text-gray-200 transition" aria-label="Close cart">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                </button>
            </div>
            
            <div id="cartItemsContainer" class="flex-1 overflow-y-auto p-6">
                <div id="emptyCart" class="text-center py-12">
                    <svg class="w-16 h-16 mx-auto text-gray-300 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/>
                    </svg>
                    <p class="text-gray-500" data-en="Your cart is empty" data-vi="Giỏ hàng trống">Your cart is empty</p>
                </div>
                <div id="cartItems" class="space-y-4"></div>
                <form id="cartCheckoutForm" class="mt-6 space-y-3 border-t pt-5">
                    <h4 class="font-bold text-gray-800" data-en="Delivery details" data-vi="Thông tin giao hàng">Thông tin giao hàng</h4>
                    <label class="block text-sm font-medium text-gray-700"><span data-en="Full name *" data-vi="Họ tên *">Họ tên *</span><input name="customerName" required maxlength="80" autocomplete="name" class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"></label>
                    <label class="block text-sm font-medium text-gray-700"><span data-en="Phone *" data-vi="Số điện thoại *">Số điện thoại *</span><input name="phone" type="tel" required autocomplete="tel" inputmode="tel" pattern="^(0|\\+84)(3|5|7|8|9)[0-9]{8}$" class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"></label>
                    <label class="block text-sm font-medium text-gray-700"><span data-en="Delivery address *" data-vi="Địa chỉ nhận hàng *">Địa chỉ nhận hàng *</span><textarea name="address" required minlength="8" maxlength="240" autocomplete="street-address" rows="2" class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"></textarea></label>
                    <label class="block text-sm font-medium text-gray-700"><span data-en="Preferred payment method" data-vi="Hình thức thanh toán mong muốn">Hình thức thanh toán mong muốn</span><select name="paymentMethod" class="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"><option value="COD" data-en="Cash on delivery (COD)" data-vi="Thanh toán khi nhận hàng (COD)">Thanh toán khi nhận hàng (COD)</option><option value="bank_transfer" data-en="Bank transfer" data-vi="Chuyển khoản">Chuyển khoản</option><option value="momo" data-en="MoMo" data-vi="MoMo">MoMo</option><option value="zalopay" data-en="ZaloPay" data-vi="ZaloPay">ZaloPay</option><option value="vnpay" data-en="VNPay" data-vi="VNPay">VNPay</option></select></label>
                    <div class="space-y-1">
                        <label class="flex items-start gap-3 text-sm leading-6 text-gray-700"><input id="cartPrivacyConsent" name="privacyConsent" type="checkbox" required aria-describedby="cartPrivacyConsentHelp" class="mt-1 h-4 w-4 flex-none accent-primary"><span id="cartPrivacyConsentHelp" data-en="I agree that the shop stores these details to process this order request." data-vi="Tui đồng ý để shop lưu thông tin này nhằm xử lý yêu cầu đặt hàng.">Tui đồng ý để shop lưu thông tin này nhằm xử lý yêu cầu đặt hàng.</span></label>
                        <a href="/privacy-policy.html" class="ml-7 inline-block text-sm font-semibold text-primary underline" data-en="Read the privacy notice" data-vi="Đọc thông báo quyền riêng tư">Đọc thông báo quyền riêng tư</a>
                    </div>
                    <p id="cartCheckoutStatus" class="text-sm" role="status" aria-live="polite" hidden></p>
                </form>
            </div>
            
            <div class="border-t p-6 bg-gray-50">
                <!-- Cart summary -->
                <div class="space-y-2 mb-4">
                    <div class="flex justify-between text-lg font-bold border-t pt-2">
                        <span data-en="Product subtotal" data-vi="Tạm tính sản phẩm">Product subtotal</span>
                        <span id="cartTotal" class="text-primary">—</span>
                    </div>
                </div>
                <p class="text-xs text-gray-600 mb-4" data-en="Delivery fee and final amount are confirmed by the shop on Zalo." data-vi="Phí giao hàng và tổng tiền cuối sẽ do shop xác nhận qua Zalo.">Delivery fee and final amount are confirmed by the shop on Zalo.</p>
                
                <button type="submit" form="cartCheckoutForm" id="checkoutButton" class="w-full py-3 bg-primary text-white rounded-lg hover:bg-primary-dark transition font-semibold">
                    <span data-en="Send order request" data-vi="Gửi yêu cầu đặt hàng">Gửi yêu cầu đặt hàng</span>
                </button>
            </div>
        `;
        document.body.appendChild(cartPanel);
        this.cartPanel = cartPanel;

        // Create cart overlay
        const overlay = document.createElement('div');
        overlay.id = 'cartOverlay';
        overlay.className = 'fixed inset-0 bg-black bg-opacity-50 hidden z-40';
        document.body.appendChild(overlay);
    }

    /**
     * Attach event listeners
     */
    attachEventListeners() {
        // Open cart
        this.cartElement.addEventListener('click', () => this.openCart());

        // Close cart
        document.getElementById('closeCart').addEventListener('click', () => this.closeCart());
        document.getElementById('cartOverlay').addEventListener('click', () => this.closeCart());

        // Checkout submits a real order request to the same server API as the contact form.
        document.getElementById('cartCheckoutForm').addEventListener('submit', (event) => this.checkoutManager.checkout(event));
        document.addEventListener('keydown', (event) => {
            if (this.cartPanel?.classList.contains('translate-x-full')) return;
            const activeDialog = event.target instanceof Element
                ? event.target.closest('[role="dialog"][aria-modal="true"]')
                : null;
            if (activeDialog && activeDialog !== this.cartPanel) return;
            if (event.key === 'Escape') this.closeCart();
            if (event.key === 'Tab') this.trapCartFocus(event);
        });

        // Add to cart buttons
        document.addEventListener('click', (e) => {
            if (e.target.closest('.add-to-cart')) {
                const button = e.target.closest('.add-to-cart');
                const productId = button.dataset.productId;
                const productName = this.currentLanguage === 'en'
                    ? (button.dataset.productNameEn || button.dataset.productName)
                    : button.dataset.productName;
                const productNameEn = button.dataset.productNameEn || productName;
                const productNameVi = button.dataset.productNameVi || button.dataset.productName;
                const productPrice = parseInt(button.dataset.productPrice);
                const productImage = button.dataset.productImage || '';
                const productUnit = button.dataset.productUnit || 'kg';
                
                this.addToCart({
                    id: productId,
                    name: productName,
                    nameEn: productNameEn,
                    nameVi: productNameVi,
                    price: productPrice,
                    image: productImage,
                    unit: productUnit,
                    quantity: 1
                });
            }
        });

        document.addEventListener('addToCart', (event) => {
            if (event.detail) this.addToCart(event.detail);
        });
    }

    /**
     * Add item to cart
     */
    addToCart(product) {
        const quantity = product?.quantity ?? 1;
        const catalogProduct = this.getCatalogProduct(product?.id);
        if (!catalogProduct || !Number.isInteger(quantity) || quantity < 1 || quantity > this.config.cart.maxQuantityPerItem) {
            this.showNotification('error', 'Thông tin sản phẩm không hợp lệ. Vui lòng tải lại trang.');
            return;
        }

        const existingItem = this.cart.find(item => item.id === catalogProduct.id);
        
        if (existingItem) {
            if (existingItem.quantity + quantity <= this.config.cart.maxQuantityPerItem) {
                existingItem.quantity += quantity;
            } else {
                this.showNotification('error', `Số lượng tối đa là ${this.config.cart.maxQuantityPerItem}`);
                return;
            }
        } else {
            this.cart.push({ ...catalogProduct, quantity });
        }
        
        this.appState.setState({ cart: this.cart });
        this.updateCartUI();
        this.showNotification('success', 'Đã thêm vào giỏ hàng!');
        
        // Animate cart button
        this.cartElement.classList.add('scale-110');
        setTimeout(() => this.cartElement.classList.remove('scale-110'), 300);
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
     * Remove item from cart
     */
    removeFromCart(productId) {
        this.cart = this.cart.filter(item => item.id !== productId);
        this.appState.setState({ cart: this.cart });
        this.updateCartUI();
    }

    /**
     * Update item quantity
     */
    updateQuantity(productId, quantity) {
        const item = this.cart.find(item => item.id === productId);
        if (item) {
            if (quantity > 0 && quantity <= this.config.cart.maxQuantityPerItem) {
                item.quantity = quantity;
                this.appState.setState({ cart: this.cart });
                this.updateCartUI();
            } else if (quantity === 0) {
                this.removeFromCart(productId);
            }
        }
    }

    /**
     * Update cart UI
     */
    updateCartUI() {
        const cartItemsContainer = document.getElementById('cartItems');
        const emptyCart = document.getElementById('emptyCart');
        
        if (this.cart.length === 0) {
            emptyCart.classList.remove('hidden');
            cartItemsContainer.innerHTML = '';
            this.cartBadge.classList.add('hidden');
        } else {
            emptyCart.classList.add('hidden');
            this.cartBadge.classList.remove('hidden');
            this.cartBadge.textContent = this.cart.reduce((sum, item) => sum + item.quantity, 0);
            
            cartItemsContainer.innerHTML = this.cart.map(item => `
                <div class="flex gap-4 border-b pb-4">
                    ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" class="w-20 h-20 object-cover rounded-lg">` : ''}
                    <div class="flex-1">
                        <h4 class="font-semibold text-gray-800">${escapeHtml(this.currentLanguage === 'en' ? (item.nameEn || item.name) : (item.nameVi || item.name))}</h4>
                        <p class="text-sm text-primary font-bold">${this.formatPrice(item.price)} / ${escapeHtml(item.unit || 'kg')}</p>
                        <div class="flex items-center gap-2 mt-2">
                            <button type="button" class="quantity-btn w-6 h-6 bg-gray-200 rounded hover:bg-gray-300" data-id="${escapeHtml(item.id)}" data-action="decrease" aria-label="${this.currentLanguage === 'vi' ? 'Giảm số lượng' : 'Decrease quantity'}">−</button>
                            <span class="w-8 text-center font-semibold">${item.quantity}</span>
                            <button type="button" class="quantity-btn w-6 h-6 bg-gray-200 rounded hover:bg-gray-300" data-id="${escapeHtml(item.id)}" data-action="increase" aria-label="${this.currentLanguage === 'vi' ? 'Tăng số lượng' : 'Increase quantity'}">+</button>
                            <button type="button" class="remove-item ml-auto text-red-500 hover:text-red-700" data-id="${escapeHtml(item.id)}" aria-label="${this.currentLanguage === 'vi' ? 'Xóa sản phẩm' : 'Remove product'}">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>
            `).join('');
            
            // Attach quantity buttons
            cartItemsContainer.querySelectorAll('.quantity-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = btn.dataset.id;
                    const action = btn.dataset.action;
                    const item = this.cart.find(i => i.id === id);
                    if (item) {
                        this.updateQuantity(id, action === 'increase' ? item.quantity + 1 : item.quantity - 1);
                    }
                });
            });
            
            // Attach remove buttons
            cartItemsContainer.querySelectorAll('.remove-item').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.removeFromCart(btn.dataset.id);
                });
            });
        }
        
        this.updateCartSummary();
    }

    /**
     * Update cart summary
     */
    updateCartSummary() {
        const subtotal = this.cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        const totalDisplay = document.getElementById('cartTotal');
        if (totalDisplay) totalDisplay.textContent = this.cart.length ? this.formatPrice(subtotal) : '—';
        const checkoutButton = document.getElementById('checkoutButton');
        if (checkoutButton) checkoutButton.disabled = this.cart.length === 0 || this.checkoutManager.isSubmitting();
    }

    updateCartLanguage() {
        if (!this.cartPanel) return;
        this.cartPanel.querySelectorAll('[data-en], [data-vi]').forEach((element) => {
            const text = element.getAttribute(`data-${this.currentLanguage}`);
            if (text) element.textContent = text;
        });
        this.cartElement?.setAttribute('aria-label', this.currentLanguage === 'vi' ? 'Mở giỏ hàng' : 'Open shopping cart');
        document.getElementById('closeCart')?.setAttribute('aria-label', this.currentLanguage === 'vi' ? 'Đóng giỏ hàng' : 'Close cart');
        this.updateCartUI();
    }

    /**
     * Open cart panel
     */
    openCart() {
        this.cartPanel.classList.remove('translate-x-full');
        this.cartPanel.setAttribute('aria-hidden', 'false');
        this.cartPanel.inert = false;
        this.cartElement.setAttribute('aria-expanded', 'true');
        document.getElementById('cartOverlay').classList.remove('hidden');
        document.body.style.overflow = 'hidden';
        document.getElementById('closeCart')?.focus();
    }

    /**
     * Close cart panel
     */
    closeCart() {
        this.cartPanel.classList.add('translate-x-full');
        this.cartPanel.setAttribute('aria-hidden', 'true');
        this.cartPanel.inert = true;
        this.cartElement.setAttribute('aria-expanded', 'false');
        document.getElementById('cartOverlay').classList.add('hidden');
        document.body.style.overflow = '';
        this.cartElement.focus();
    }

    trapCartFocus(event) {
        const focusable = Array.from(this.cartPanel.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter((node) => node.getClientRects().length > 0);
        if (!focusable.length) {
            event.preventDefault();
            this.cartPanel.focus();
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
        return formatDisplayMoney(price, this.currentLanguage);
    }

    /**
     * Show notification
     */
    showNotification(type, message) {
        const notification = document.createElement('div');
        notification.className = `fixed top-24 right-8 px-6 py-3 rounded-lg shadow-lg z-50 transform transition-all duration-300 ${
            type === 'success' ? 'bg-green-500 text-white' : 'bg-red-500 text-white'
        }`;
        notification.textContent = message;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.classList.add('opacity-0', 'translate-x-8');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    /**
     * Save cart to localStorage
     */
    saveCart() {
        try {
            localStorage.setItem('deltadev_cart', JSON.stringify(this.cart));
        } catch (error) {
            logger.error('[ShoppingCartManager] Failed to save cart:', error);
            this.showNotification('error', 'Không thể lưu giỏ hàng trong trình duyệt này.');
        }
    }

    /**
     * Load cart from localStorage
     */
    loadCart() {
        try {
            const saved = localStorage.getItem('deltadev_cart');
            if (!saved) return;
            const parsed = JSON.parse(saved);
            const normalized = new Map();
            if (Array.isArray(parsed)) {
                parsed.forEach((item) => {
                    if (!item || typeof item.id !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1) return;
                    const catalogProduct = this.getCatalogProduct(item.id);
                    if (!catalogProduct) return;
                    const previousQuantity = normalized.get(item.id)?.quantity || 0;
                    normalized.set(item.id, {
                        ...catalogProduct,
                        quantity: Math.min(this.config.cart.maxQuantityPerItem, previousQuantity + item.quantity)
                    });
                });
            }
            this.cart = Array.from(normalized.values());
            this.appState.setState({ cart: this.cart });
            this.saveCart();
        } catch (error) {
            logger.error('[ShoppingCartManager] Failed to load cart:', error);
            this.cart = [];
            this.appState.setState({ cart: this.cart });
        }
    }
}

export default ShoppingCartManager;
