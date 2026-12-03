(function () {
  "use strict";

  const BASE_PRODUCTS = window.INDIAN_SUPER_SALE_PRODUCTS || [];
  const STORAGE_KEYS = {
    cart: "iss_cart_v1",
    wishlist: "iss_wishlist_v1",
    promo: "iss_promo_v1",
    customProducts: "iss_custom_products_v1"
  };

  const WHATSAPP_NUMBER = "919664973981";
  const FREE_SHIPPING_THRESHOLD = 999;
  const SHIPPING_FEE = 79;

  const customProducts = loadStorage(STORAGE_KEYS.customProducts, []);
  const PRODUCTS = [...customProducts, ...BASE_PRODUCTS];

  const state = {
    category: "all",
    priceRange: "all",
    sortBy: "featured",
    search: "",
    cart: loadStorage(STORAGE_KEYS.cart, []),
    wishlist: loadStorage(STORAGE_KEYS.wishlist, []),
    promoCode: loadStorage(STORAGE_KEYS.promo, ""),
    cardSelectedVariants: {},
    activeModalProduct: null,
    selectedVariant: "",
    selectedColor: "",
    modalQty: 1
  };

  // Cached DOM references
  const dom = {
    productGrid: document.getElementById("productGrid"),
    emptyState: document.getElementById("emptyState"),
    resultsCount: document.getElementById("resultsCount"),
    searchInput: document.getElementById("searchInput"),
    priceFilter: document.getElementById("priceFilter"),
    sortSelect: document.getElementById("sortSelect"),
    tabButtons: document.querySelectorAll(".tab-btn"),
    navLinks: document.querySelectorAll("[data-nav-cat]"),
    jumpCatCards: document.querySelectorAll("[data-jump-cat]"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    heroDealBtn: document.getElementById("heroDealBtn"),
    applyPromoQuickBtn: document.getElementById("applyPromoQuickBtn"),
    cartCount: document.getElementById("cartCount"),
    wishlistCount: document.getElementById("wishlistCount"),
    openCartBtn: document.getElementById("openCartBtn"),
    closeCartBtn: document.getElementById("closeCartBtn"),
    cartBackdrop: document.getElementById("cartBackdrop"),
    cartItemsContainer: document.getElementById("cartItemsContainer"),
    cartHeaderSubtitle: document.getElementById("cartHeaderSubtitle"),
    shippingText: document.getElementById("shippingText"),
    shippingFill: document.getElementById("shippingFill"),
    promoForm: document.getElementById("promoForm"),
    promoInput: document.getElementById("promoInput"),
    promoMessage: document.getElementById("promoMessage"),
    cartSubtotal: document.getElementById("cartSubtotal"),
    discountRow: document.getElementById("discountRow"),
    cartDiscount: document.getElementById("cartDiscount"),
    cartShipping: document.getElementById("cartShipping"),
    cartTotal: document.getElementById("cartTotal"),
    proceedCheckoutBtn: document.getElementById("proceedCheckoutBtn"),
    sendCartWhatsappBtn: document.getElementById("sendCartWhatsappBtn"),
    openAddProductBtn: document.getElementById("openAddProductBtn"),
    addProductBackdrop: document.getElementById("addProductBackdrop"),
    closeAddProductModal: document.getElementById("closeAddProductModal"),
    addProductForm: document.getElementById("addProductForm"),
    openWishlistBtn: document.getElementById("openWishlistBtn"),
    closeWishlistBtn: document.getElementById("closeWishlistBtn"),
    wishlistBackdrop: document.getElementById("wishlistBackdrop"),
    wishlistItemsContainer: document.getElementById("wishlistItemsContainer"),
    productModalBackdrop: document.getElementById("productModalBackdrop"),
    productModalContent: document.getElementById("productModalContent"),
    closeProductModal: document.getElementById("closeProductModal"),
    checkoutBackdrop: document.getElementById("checkoutBackdrop"),
    closeCheckoutModal: document.getElementById("closeCheckoutModal"),
    checkoutBody: document.getElementById("checkoutBody"),
    checkoutForm: document.getElementById("checkoutForm"),
    checkoutTotalAmount: document.getElementById("checkoutTotalAmount"),
    newsletterForm: document.getElementById("newsletterForm"),
    newsletterEmail: document.getElementById("newsletterEmail"),
    saleTimer: document.getElementById("saleTimer"),
    toast: document.getElementById("toast")
  };

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors in static preview
    }
  }

  function formatINR(amount) {
    return "₹" + Number(amount).toLocaleString("en-IN");
  }

  function getDiscountPercent(product) {
    return Math.round(((product.mrp - product.price) / product.mrp) * 100);
  }

  function openWhatsappOrder(messageText) {
    const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(messageText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    showToast("Opening WhatsApp order (9664973981)...");
  }

  function buildSingleProductWhatsappText(product, variant, color, qty, note) {
    const unitPrice = product.price;
    const total = unitPrice * qty;
    const lines = [
      "Namaste INDIAN SUPER SALE! 🛍️",
      "I want to order this product:",
      `• Product: ${product.name}`,
      `• Category: ${product.categoryLabel}`,
      `• Size / Option: ${variant}`,
      `• Color / Finish: ${color}`,
      `• Quantity: ${qty}`,
      `• Unit Price: ${formatINR(unitPrice)} (MRP ${formatINR(product.mrp)})`,
      `• Total Amount: ${formatINR(total)}`
    ];
    if (note && note.trim()) {
      lines.push(`• Note: ${note.trim()}`);
    }
    lines.push("Please confirm availability & delivery details.");
    return lines.join("\n");
  }

  function buildCartWhatsappText(extraOrderInfo) {
    const { subtotal, discount, shipping, total, code } = getCartTotals();
    const lines = ["Namaste INDIAN SUPER SALE! 🛒", "New Order Request:"];

    state.cart.forEach((entry, i) => {
      const p = PRODUCTS.find((item) => item.id === entry.id);
      if (!p) return;
      lines.push(
        `${i + 1}. ${p.name} [${entry.variant}] x${entry.qty} = ${formatINR(p.price * entry.qty)}`
      );
    });

    lines.push(`• Subtotal: ${formatINR(subtotal)}`);
    if (discount > 0) {
      lines.push(`• Promo (${code}): -${formatINR(discount)}`);
    }
    lines.push(`• Shipping: ${shipping === 0 ? "FREE" : formatINR(shipping)}`);
    lines.push(`• Total Payable: ${formatINR(total)}`);

    if (extraOrderInfo) {
      lines.push("");
      lines.push(`• Order ID: ${extraOrderInfo.orderId}`);
      lines.push(`• Customer: ${extraOrderInfo.name} (${extraOrderInfo.phone})`);
      lines.push(`• Address: ${extraOrderInfo.address}, ${extraOrderInfo.city} - ${extraOrderInfo.pin}`);
      lines.push(`• Payment: ${extraOrderInfo.method}`);
    }
    return lines.join("\n");
  }

  let toastTimer = null;
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove("show");
    }, 2400);
  }

  // Filtering & Sorting
  function getFilteredProducts() {
    const query = state.search.trim().toLowerCase();

    const filtered = PRODUCTS.filter((item) => {
      if (state.category !== "all" && item.category !== state.category) {
        return false;
      }

      if (state.priceRange === "under-999" && item.price >= 1000) return false;
      if (state.priceRange === "1000-1799" && (item.price < 1000 || item.price > 1799)) return false;
      if (state.priceRange === "1800-plus" && item.price < 1800) return false;

      if (query) {
        const haystack = `${item.name} ${item.categoryLabel} ${item.description} ${item.variants.join(" ")}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    if (state.sortBy === "price-asc") {
      filtered.sort((a, b) => a.price - b.price);
    } else if (state.sortBy === "price-desc") {
      filtered.sort((a, b) => b.price - a.price);
    } else if (state.sortBy === "discount") {
      filtered.sort((a, b) => getDiscountPercent(b) - getDiscountPercent(a));
    } else if (state.sortBy === "rating") {
      filtered.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
    }

    return filtered;
  }

  function setActiveCategory(cat) {
    state.category = cat;
    dom.tabButtons.forEach((btn) => {
      const isActive = btn.dataset.cat === cat;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });
    dom.navLinks.forEach((link) => {
      link.classList.toggle("active", link.dataset.navCat === cat);
    });
    renderCatalog();
  }

  function renderCatalog() {
    const items = getFilteredProducts();
    dom.resultsCount.textContent = `Showing ${items.length} ${items.length === 1 ? "product" : "products"}`;

    if (items.length === 0) {
      dom.productGrid.innerHTML = "";
      dom.emptyState.classList.remove("hidden");
      return;
    }

    dom.emptyState.classList.add("hidden");
    dom.productGrid.innerHTML = items
      .map((product, idx) => {
        const discount = getDiscountPercent(product);
        const isWished = state.wishlist.includes(product.id);
        const variantPreview = product.variants.slice(0, 3);
        const activeVariant = state.cardSelectedVariants[product.id] || product.variants[0];
        return `
          <article class="product-card" data-id="${product.id}" style="--card-idx:${idx}">
            <div class="product-media" data-action="quick-view" data-id="${product.id}">
              <img src="${product.image}" alt="${escapeHtml(product.name)}" loading="lazy" />
              <span class="product-badge">${escapeHtml(product.badge)}</span>
              <button
                type="button"
                class="wish-btn ${isWished ? "active" : ""}"
                data-action="toggle-wish"
                data-id="${product.id}"
                aria-label="${isWished ? "Remove from wishlist" : "Add to wishlist"}"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="${isWished ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                </svg>
              </button>
            </div>
            <div class="product-body">
              <div class="product-meta">
                <span class="product-cat">${escapeHtml(product.categoryLabel)}</span>
                <span class="product-rating"><span>★</span> ${product.rating} (${product.reviews})</span>
              </div>
              <h3 class="product-title" data-action="quick-view" data-id="${product.id}">${escapeHtml(product.name)}</h3>
              <div class="product-variants">
                ${variantPreview
                  .map(
                    (v) => `
                      <button
                        type="button"
                        class="variant-chip ${v === activeVariant ? "active" : ""}"
                        data-action="pick-card-variant"
                        data-id="${product.id}"
                        data-variant="${escapeHtml(v)}"
                      >${escapeHtml(v)}</button>
                    `
                  )
                  .join("")}
              </div>
              <div class="price-row">
                <span class="price-now">${formatINR(product.price)}</span>
                <span class="price-mrp">${formatINR(product.mrp)}</span>
                <span class="price-off">${discount}% OFF</span>
              </div>
              <div class="card-actions">
                <button type="button" class="btn btn-primary btn-card" data-action="add-cart" data-id="${product.id}">
                  Add to Cart
                </button>
                <button
                  type="button"
                  class="btn-wa-mini"
                  data-action="whatsapp-card"
                  data-id="${product.id}"
                  title="Order via WhatsApp (9664973981)"
                  aria-label="Order ${escapeHtml(product.name)} on WhatsApp"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M20.52 3.48A11.87 11.87 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.15 1.6 5.95L0 24l6.33-1.66a11.86 11.86 0 0 0 5.73 1.46h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.17-3.45-8.42zm-8.45 18.31h-.01a9.88 9.88 0 0 1-5.03-1.38l-.36-.21-3.76.99 1-3.66-.24-.38a9.87 9.87 0 0 1-1.52-5.25c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.89-9.89 9.89zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35z"/>
                  </svg>
                </button>
                <button type="button" class="btn-quick" data-action="quick-view" data-id="${product.id}">
                  Options
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Cart Calculations & Rendering
  function getCartTotals() {
    const subtotal = state.cart.reduce((sum, entry) => {
      const product = PRODUCTS.find((p) => p.id === entry.id);
      return product ? sum + product.price * entry.qty : sum;
    }, 0);

    let discount = 0;
    let promoNote = "";
    const code = state.promoCode.trim().toUpperCase();

    if (code === "SUPER10" && subtotal > 0) {
      discount = Math.round(subtotal * 0.1);
      promoNote = "SUPER10 applied (10% off)";
    } else if (code === "INDIA20") {
      if (subtotal >= 1999) {
        discount = Math.round(subtotal * 0.2);
        promoNote = "INDIA20 applied (20% off)";
      } else if (subtotal > 0) {
        promoNote = "Add items worth " + formatINR(1999 - subtotal) + " more to unlock INDIA20";
      }
    }

    const afterDiscount = Math.max(0, subtotal - discount);
    const shipping = subtotal === 0 ? 0 : afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
    const total = afterDiscount + shipping;

    return { subtotal, discount, shipping, total, promoNote, code };
  }

  function addToCart(productId, variant, qty = 1) {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product) return;

    const chosenVariant = variant || product.variants[0];
    const existing = state.cart.find((item) => item.id === productId && item.variant === chosenVariant);

    if (existing) {
      existing.qty += qty;
    } else {
      state.cart.push({ id: productId, variant: chosenVariant, qty });
    }

    saveStorage(STORAGE_KEYS.cart, state.cart);
    renderCart();
    showToast(`Added "${product.name}" to cart`);
  }

  function updateCartQty(index, delta) {
    const entry = state.cart[index];
    if (!entry) return;
    entry.qty += delta;
    if (entry.qty <= 0) {
      state.cart.splice(index, 1);
    }
    saveStorage(STORAGE_KEYS.cart, state.cart);
    renderCart();
  }

  function removeCartItem(index) {
    state.cart.splice(index, 1);
    saveStorage(STORAGE_KEYS.cart, state.cart);
    renderCart();
  }

  function renderCart() {
    const totalQty = state.cart.reduce((sum, item) => sum + item.qty, 0);
    dom.cartCount.textContent = totalQty;
    dom.cartHeaderSubtitle.textContent = `${totalQty} ${totalQty === 1 ? "item" : "items"} selected`;

    const { subtotal, discount, shipping, total, promoNote, code } = getCartTotals();

    // Free shipping meter
    const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - (subtotal - discount));
    const pct = Math.min(100, Math.round(((subtotal - discount) / FREE_SHIPPING_THRESHOLD) * 100));
    dom.shippingFill.style.width = `${pct}%`;

    if (subtotal === 0) {
      dom.shippingText.innerHTML = `Add ${formatINR(FREE_SHIPPING_THRESHOLD)} for <strong>FREE Pan-India Shipping</strong>`;
    } else if (remaining === 0) {
      dom.shippingText.innerHTML = `🎉 You unlocked <strong>FREE Pan-India Express Shipping!</strong>`;
    } else {
      dom.shippingText.innerHTML = `Add <strong>${formatINR(remaining)}</strong> more for <strong>FREE Shipping</strong>`;
    }

    if (state.cart.length === 0) {
      dom.cartItemsContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🛍️</div>
          <h3>Your cart is empty</h3>
          <p>Explore Katlari, Professional gear, and Cotton T-Shirts to fill your bag.</p>
        </div>
      `;
    } else {
      dom.cartItemsContainer.innerHTML = state.cart
        .map((entry, idx) => {
          const product = PRODUCTS.find((p) => p.id === entry.id);
          if (!product) return "";
          return `
            <div class="cart-item">
              <img src="${product.image}" alt="${escapeHtml(product.name)}" />
              <div>
                <div class="cart-item-head">
                  <h4>${escapeHtml(product.name)}</h4>
                  <button type="button" class="remove-btn" data-cart-remove="${idx}">Remove</button>
                </div>
                <p class="cart-item-variant">${escapeHtml(entry.variant)}</p>
                <div class="cart-item-controls">
                  <div class="qty-box">
                    <button type="button" data-cart-delta="-1" data-cart-idx="${idx}" aria-label="Decrease quantity">−</button>
                    <span>${entry.qty}</span>
                    <button type="button" data-cart-delta="1" data-cart-idx="${idx}" aria-label="Increase quantity">+</button>
                  </div>
                  <strong>${formatINR(product.price * entry.qty)}</strong>
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    dom.cartSubtotal.textContent = formatINR(subtotal);
    dom.cartShipping.textContent = shipping === 0 && subtotal > 0 ? "FREE" : formatINR(shipping);
    dom.cartTotal.textContent = formatINR(total);
    dom.checkoutTotalAmount.textContent = formatINR(total);

    if (discount > 0) {
      dom.discountRow.classList.remove("hidden");
      dom.cartDiscount.textContent = `-${formatINR(discount)}`;
    } else {
      dom.discountRow.classList.add("hidden");
    }

    if (code) {
      dom.promoInput.value = code;
      dom.promoMessage.textContent = promoNote;
      dom.promoMessage.classList.toggle("error", discount === 0 && subtotal > 0);
    } else {
      dom.promoMessage.textContent = "";
    }

    dom.proceedCheckoutBtn.disabled = state.cart.length === 0;
  }

  // Wishlist Logic
  function toggleWishlist(productId) {
    const idx = state.wishlist.indexOf(productId);
    const product = PRODUCTS.find((p) => p.id === productId);
    if (idx === -1) {
      state.wishlist.push(productId);
      showToast(`Saved "${product ? product.name : "Item"}" to wishlist`);
    } else {
      state.wishlist.splice(idx, 1);
      showToast("Removed from wishlist");
    }
    saveStorage(STORAGE_KEYS.wishlist, state.wishlist);
    renderCatalog();
    renderWishlist();
  }

  function renderWishlist() {
    dom.wishlistCount.textContent = state.wishlist.length;
    if (state.wishlist.length === 0) {
      dom.wishlistItemsContainer.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">💛</div>
          <h3>No saved items yet</h3>
          <p>Tap the heart icon on any product to save it for later.</p>
        </div>
      `;
      return;
    }

    dom.wishlistItemsContainer.innerHTML = state.wishlist
      .map((id) => {
        const product = PRODUCTS.find((p) => p.id === id);
        if (!product) return "";
        return `
          <div class="cart-item">
            <img src="${product.image}" alt="${escapeHtml(product.name)}" />
            <div>
              <div class="cart-item-head">
                <h4>${escapeHtml(product.name)}</h4>
                <button type="button" class="remove-btn" data-wish-remove="${product.id}">Remove</button>
              </div>
              <p class="cart-item-variant">${escapeHtml(product.categoryLabel)} &bull; ${formatINR(product.price)}</p>
              <button type="button" class="btn btn-primary btn-card" data-wish-move="${product.id}">
                Move to Cart
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // Quick View / Product Show Popup Modal
  function openProductModal(productId) {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product) return;

    state.activeModalProduct = product;
    state.selectedVariant = state.cardSelectedVariants[product.id] || product.variants[0];
    const colors = product.colors && product.colors.length ? product.colors : ["Signature Finish"];
    state.selectedColor = colors[0];
    state.modalQty = 1;
    const discount = getDiscountPercent(product);

    dom.productModalContent.innerHTML = `
      <div class="product-modal-grid">
        <div class="modal-img-wrap">
          <img src="${product.image}" alt="${escapeHtml(product.name)}" />
        </div>
        <div>
          <span class="product-cat">${escapeHtml(product.categoryLabel)}</span>
          <h2 id="modalTitle" style="margin: 0.35rem 0 0.45rem; font-family: var(--font-display);">${escapeHtml(product.name)}</h2>
          <div class="product-rating" style="margin-bottom: 0.75rem;">
            <span>★</span> ${product.rating} &bull; ${product.reviews} Verified Reviews
          </div>
          <div class="price-row" style="margin-bottom: 0.9rem;">
            <span class="price-now" style="font-size: 1.45rem;">${formatINR(product.price)}</span>
            <span class="price-mrp">${formatINR(product.mrp)}</span>
            <span class="price-off">${discount}% OFF</span>
          </div>
          <p style="color: var(--ink-muted); font-size: 0.92rem; margin: 0 0 0.75rem;">${escapeHtml(product.description)}</p>
          <ul class="modal-highlights">
            ${product.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}
          </ul>

          <div class="option-group">
            <span class="option-label">Size / Pack Option: <span id="selectedVariantLabel">${escapeHtml(state.selectedVariant)}</span></span>
            <div class="variant-selector" id="modalVariantSelector" style="margin: 0;">
              ${product.variants
                .map(
                  (v) => `
                    <button type="button" class="variant-option ${v === state.selectedVariant ? "active" : ""}" data-variant="${escapeHtml(v)}">
                      ${escapeHtml(v)}
                    </button>
                  `
                )
                .join("")}
            </div>
          </div>

          <div class="option-group">
            <span class="option-label">Color / Finish: <span id="selectedColorLabel">${escapeHtml(state.selectedColor)}</span></span>
            <div class="variant-selector" id="modalColorSelector" style="margin: 0;">
              ${colors
                .map(
                  (c, i) => `
                    <button type="button" class="variant-option ${i === 0 ? "active" : ""}" data-color="${escapeHtml(c)}">
                      ${escapeHtml(c)}
                    </button>
                  `
                )
                .join("")}
            </div>
          </div>

          <div class="modal-qty-note">
            <div>
              <span class="option-label">Quantity</span>
              <div class="qty-box">
                <button type="button" data-modal-qty="-1" aria-label="Decrease quantity">−</button>
                <span id="modalQtyValue">1</span>
                <button type="button" data-modal-qty="1" aria-label="Increase quantity">+</button>
              </div>
            </div>
            <div>
              <span class="option-label">Order / Gift Note (Optional)</span>
              <input type="text" id="modalOrderNote" class="modal-note-input" placeholder="e.g. Gift wrap or delivery note..." />
            </div>
          </div>

          <div class="modal-cta-row">
            <button type="button" class="btn btn-primary" id="modalAddCartBtn">
              Add to Cart &mdash; ${formatINR(product.price)}
            </button>
            <button type="button" class="btn btn-whatsapp" id="modalWhatsappBtn">
              Order on WhatsApp
            </button>
          </div>
        </div>
      </div>
    `;

    dom.productModalBackdrop.classList.remove("hidden");
  }

  function setOverlayOpen(backdropEl, isOpen) {
    backdropEl.classList.toggle("hidden", !isOpen);
    if (backdropEl.hasAttribute("aria-hidden")) {
      backdropEl.setAttribute("aria-hidden", String(!isOpen));
    }
  }

  function closeAllOverlays() {
    setOverlayOpen(dom.productModalBackdrop, false);
    setOverlayOpen(dom.cartBackdrop, false);
    setOverlayOpen(dom.wishlistBackdrop, false);
    setOverlayOpen(dom.checkoutBackdrop, false);
    if (dom.addProductBackdrop) setOverlayOpen(dom.addProductBackdrop, false);
  }

  // Countdown Timer
  function startSaleCountdown() {
    let secondsRemaining = 8 * 3600 + 42 * 60 + 19;
    setInterval(() => {
      secondsRemaining = secondsRemaining > 0 ? secondsRemaining - 1 : 8 * 3600;
      const hrs = String(Math.floor(secondsRemaining / 3600)).padStart(2, "0");
      const mins = String(Math.floor((secondsRemaining % 3600) / 60)).padStart(2, "0");
      const secs = String(secondsRemaining % 60).padStart(2, "0");
      dom.saleTimer.textContent = `${hrs}:${mins}:${secs}`;
    }, 1000);
  }

  // Event Listeners
  function bindEvents() {
    dom.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => setActiveCategory(btn.dataset.cat));
    });

    dom.navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        setActiveCategory(link.dataset.navCat);
      });
    });

    dom.jumpCatCards.forEach((card) => {
      card.addEventListener("click", () => {
        setActiveCategory(card.dataset.jumpCat);
        document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
      });
    });

    if (dom.heroDealBtn) {
      dom.heroDealBtn.addEventListener("click", () => {
        setActiveCategory("more");
        document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
      });
    }

    dom.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderCatalog();
    });

    dom.priceFilter.addEventListener("change", (e) => {
      state.priceRange = e.target.value;
      renderCatalog();
    });

    dom.sortSelect.addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      renderCatalog();
    });

    dom.resetFiltersBtn.addEventListener("click", () => {
      state.search = "";
      state.priceRange = "all";
      state.sortBy = "featured";
      dom.searchInput.value = "";
      dom.priceFilter.value = "all";
      dom.sortSelect.value = "featured";
      setActiveCategory("all");
    });

    // Product Grid Delegation
    dom.productGrid.addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;

      const action = target.dataset.action;
      const id = target.dataset.id;
      const product = PRODUCTS.find((p) => p.id === id);

      if (action === "toggle-wish") {
        e.stopPropagation();
        toggleWishlist(id);
      } else if (action === "pick-card-variant") {
        e.stopPropagation();
        const chosen = target.dataset.variant;
        state.cardSelectedVariants[id] = chosen;
        const card = target.closest(".product-card");
        if (card) {
          card.querySelectorAll(".variant-chip").forEach((chip) => {
            chip.classList.toggle("active", chip === target);
          });
        }
        showToast(`Selected: ${chosen}`);
      } else if (action === "add-cart") {
        const chosen = state.cardSelectedVariants[id] || (product && product.variants[0]);
        addToCart(id, chosen, 1);
      } else if (action === "whatsapp-card" && product) {
        const chosen = state.cardSelectedVariants[id] || product.variants[0];
        const color = product.colors && product.colors[0] ? product.colors[0] : "Standard";
        openWhatsappOrder(buildSingleProductWhatsappText(product, chosen, color, 1, ""));
      } else if (action === "quick-view") {
        openProductModal(id);
      }
    });

    // Product Modal Delegation (All Options + Add to Cart + WhatsApp)
    dom.productModalContent.addEventListener("click", (e) => {
      const variantBtn = e.target.closest("[data-variant]");
      if (variantBtn) {
        state.selectedVariant = variantBtn.dataset.variant;
        const label = document.getElementById("selectedVariantLabel");
        if (label) label.textContent = state.selectedVariant;
        dom.productModalContent.querySelectorAll("[data-variant]").forEach((b) => {
          b.classList.toggle("active", b === variantBtn);
        });
        return;
      }

      const colorBtn = e.target.closest("[data-color]");
      if (colorBtn) {
        state.selectedColor = colorBtn.dataset.color;
        const label = document.getElementById("selectedColorLabel");
        if (label) label.textContent = state.selectedColor;
        dom.productModalContent.querySelectorAll("[data-color]").forEach((b) => {
          b.classList.toggle("active", b === colorBtn);
        });
        return;
      }

      const qtyBtn = e.target.closest("[data-modal-qty]");
      if (qtyBtn && state.activeModalProduct) {
        state.modalQty = Math.max(1, Math.min(20, state.modalQty + Number(qtyBtn.dataset.modalQty)));
        const qtyEl = document.getElementById("modalQtyValue");
        const addBtn = document.getElementById("modalAddCartBtn");
        if (qtyEl) qtyEl.textContent = String(state.modalQty);
        if (addBtn) {
          addBtn.innerHTML = `Add to Cart &mdash; ${formatINR(state.activeModalProduct.price * state.modalQty)}`;
        }
        return;
      }

      if (e.target.id === "modalAddCartBtn" && state.activeModalProduct) {
        const variantLabel = state.selectedColor
          ? `${state.selectedVariant} • ${state.selectedColor}`
          : state.selectedVariant;
        addToCart(state.activeModalProduct.id, variantLabel, state.modalQty);
        setOverlayOpen(dom.productModalBackdrop, false);
        setOverlayOpen(dom.cartBackdrop, true);
        return;
      }

      if (e.target.id === "modalWhatsappBtn" && state.activeModalProduct) {
        const noteEl = document.getElementById("modalOrderNote");
        const note = noteEl ? noteEl.value : "";
        openWhatsappOrder(
          buildSingleProductWhatsappText(
            state.activeModalProduct,
            state.selectedVariant,
            state.selectedColor,
            state.modalQty,
            note
          )
        );
      }
    });

    // Cart Drawer Controls
    dom.openCartBtn.addEventListener("click", () => {
      renderCart();
      setOverlayOpen(dom.cartBackdrop, true);
    });
    dom.closeCartBtn.addEventListener("click", () => setOverlayOpen(dom.cartBackdrop, false));
    dom.cartBackdrop.addEventListener("click", (e) => {
      if (e.target === dom.cartBackdrop) setOverlayOpen(dom.cartBackdrop, false);
    });

    dom.cartItemsContainer.addEventListener("click", (e) => {
      const deltaBtn = e.target.closest("[data-cart-delta]");
      if (deltaBtn) {
        updateCartQty(Number(deltaBtn.dataset.cartIdx), Number(deltaBtn.dataset.cartDelta));
        return;
      }
      const removeBtn = e.target.closest("[data-cart-remove]");
      if (removeBtn) {
        removeCartItem(Number(removeBtn.dataset.cartRemove));
      }
    });

    // Promo Form
    dom.promoForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const entered = dom.promoInput.value.trim().toUpperCase();
      if (!entered) {
        state.promoCode = "";
        saveStorage(STORAGE_KEYS.promo, "");
        renderCart();
        return;
      }
      if (entered !== "SUPER10" && entered !== "INDIA20") {
        dom.promoMessage.textContent = "Invalid code. Try SUPER10 or INDIA20.";
        dom.promoMessage.classList.add("error");
        return;
      }
      state.promoCode = entered;
      saveStorage(STORAGE_KEYS.promo, entered);
      renderCart();
      showToast(`Promo code ${entered} applied`);
    });

    dom.applyPromoQuickBtn.addEventListener("click", () => {
      state.promoCode = "INDIA20";
      saveStorage(STORAGE_KEYS.promo, "INDIA20");
      renderCart();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText("INDIA20").catch(() => {});
      }
      showToast("INDIA20 applied to your cart!");
    });

    // Wishlist Drawer Controls
    dom.openWishlistBtn.addEventListener("click", () => {
      renderWishlist();
      setOverlayOpen(dom.wishlistBackdrop, true);
    });
    dom.closeWishlistBtn.addEventListener("click", () => setOverlayOpen(dom.wishlistBackdrop, false));
    dom.wishlistBackdrop.addEventListener("click", (e) => {
      if (e.target === dom.wishlistBackdrop) setOverlayOpen(dom.wishlistBackdrop, false);
    });

    dom.wishlistItemsContainer.addEventListener("click", (e) => {
      const removeBtn = e.target.closest("[data-wish-remove]");
      if (removeBtn) {
        toggleWishlist(removeBtn.dataset.wishRemove);
        return;
      }
      const moveBtn = e.target.closest("[data-wish-move]");
      if (moveBtn) {
        const id = moveBtn.dataset.wishMove;
        addToCart(id);
        toggleWishlist(id);
        setOverlayOpen(dom.wishlistBackdrop, false);
        setOverlayOpen(dom.cartBackdrop, true);
      }
    });

    // Product Modal Close
    dom.closeProductModal.addEventListener("click", () => setOverlayOpen(dom.productModalBackdrop, false));
    dom.productModalBackdrop.addEventListener("click", (e) => {
      if (e.target === dom.productModalBackdrop) setOverlayOpen(dom.productModalBackdrop, false);
    });

    // Cart WhatsApp Checkout
    if (dom.sendCartWhatsappBtn) {
      dom.sendCartWhatsappBtn.addEventListener("click", () => {
        if (state.cart.length === 0) {
          showToast("Please add at least one product to send on WhatsApp");
          return;
        }
        openWhatsappOrder(buildCartWhatsappText());
      });
    }

    // Add New Product Modal
    if (dom.openAddProductBtn && dom.addProductBackdrop) {
      dom.openAddProductBtn.addEventListener("click", () => {
        setOverlayOpen(dom.addProductBackdrop, true);
      });
    }
    if (dom.closeAddProductModal && dom.addProductBackdrop) {
      dom.closeAddProductModal.addEventListener("click", () => setOverlayOpen(dom.addProductBackdrop, false));
      dom.addProductBackdrop.addEventListener("click", (e) => {
        if (e.target === dom.addProductBackdrop) setOverlayOpen(dom.addProductBackdrop, false);
      });
    }
    if (dom.addProductForm) {
      dom.addProductForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const name = document.getElementById("newProdName").value.trim();
        const cat = document.getElementById("newProdCategory").value;
        const badge = document.getElementById("newProdBadge").value.trim() || "New Arrival";
        const price = Number(document.getElementById("newProdPrice").value);
        const mrp = Math.max(price, Number(document.getElementById("newProdMrp").value));
        const variants = document
          .getElementById("newProdVariants")
          .value.split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const colors = document
          .getElementById("newProdColors")
          .value.split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const customUrl = document.getElementById("newProdImageUrl").value.trim();
        const presetUrl = document.getElementById("newProdImagePreset").value;
        const desc = document.getElementById("newProdDesc").value.trim();

        const catLabels = {
          katlari: "Katlari & Cutlery",
          professional: "Professional Items",
          tshirts: "T-Shirts",
          more: "More Collections"
        };

        const newItem = {
          id: "custom-" + Date.now(),
          name,
          category: cat,
          categoryLabel: catLabels[cat] || "More Collections",
          price,
          mrp,
          rating: 4.9,
          reviews: 1,
          badge,
          stock: true,
          image: customUrl || presetUrl,
          variants: variants.length ? variants : ["Standard"],
          colors: colors.length ? colors : ["Signature Finish"],
          highlights: [
            "Added to INDIAN SUPER SALE catalog",
            "Available for instant Cart & WhatsApp ordering (9664973981)",
            "Pan-India Express Delivery & COD supported"
          ],
          description: desc
        };

        PRODUCTS.unshift(newItem);
        const savedCustom = loadStorage(STORAGE_KEYS.customProducts, []);
        savedCustom.unshift(newItem);
        saveStorage(STORAGE_KEYS.customProducts, savedCustom);

        dom.addProductForm.reset();
        setOverlayOpen(dom.addProductBackdrop, false);
        setActiveCategory(cat);
        showToast(`Added "${name}" to store!`);
      });
    }

    // Checkout Modal
    dom.proceedCheckoutBtn.addEventListener("click", () => {
      if (state.cart.length === 0) return;
      setOverlayOpen(dom.cartBackdrop, false);
      setOverlayOpen(dom.checkoutBackdrop, true);
    });

    dom.closeCheckoutModal.addEventListener("click", () => dom.checkoutBackdrop.classList.add("hidden"));
    dom.checkoutBackdrop.addEventListener("click", (e) => {
      if (e.target === dom.checkoutBackdrop) dom.checkoutBackdrop.classList.add("hidden");
    });

    dom.checkoutForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("custName").value.trim();
      const phone = document.getElementById("custPhone").value.trim();
      const address = document.getElementById("custAddress").value.trim();
      const city = document.getElementById("custCity").value.trim();
      const pin = document.getElementById("custPin").value.trim();
      const method = dom.checkoutForm.querySelector('input[name="payMethod"]:checked').value;
      const { total } = getCartTotals();
      const orderId = "ISS-" + Math.floor(100000 + Math.random() * 900000);
      const whatsappSlipText = buildCartWhatsappText({
        orderId,
        name,
        phone,
        address,
        city,
        pin,
        method
      });

      state.cart = [];
      state.promoCode = "";
      saveStorage(STORAGE_KEYS.cart, []);
      saveStorage(STORAGE_KEYS.promo, "");
      renderCart();

      dom.checkoutBody.innerHTML = `
        <div class="order-success">
          <div class="check-circle">✓</div>
          <h2>Order Confirmed!</h2>
          <p>Thank you, <strong>${escapeHtml(name)}</strong>! Your INDIAN SUPER SALE order <strong>${orderId}</strong> is confirmed.</p>
          <p style="color: var(--ink-muted); font-size: 0.9rem;">
            Delivering to <strong>${escapeHtml(city)} - ${escapeHtml(pin)}</strong> via Express Courier.<br />
            Amount: <strong>${formatINR(total)}</strong> (${escapeHtml(method)})
          </p>
          <div class="drawer-cta-stack" style="margin-top: 1rem;">
            <button type="button" class="btn btn-whatsapp btn-block" id="sendConfirmedOrderWaBtn">Send Order Slip on WhatsApp (9664973981)</button>
            <button type="button" class="btn btn-primary btn-block" id="continueAfterOrderBtn">Continue Shopping</button>
          </div>
        </div>
      `;

      document.getElementById("sendConfirmedOrderWaBtn").addEventListener("click", () => {
        openWhatsappOrder(whatsappSlipText);
      });

      document.getElementById("continueAfterOrderBtn").addEventListener("click", () => {
        dom.checkoutBackdrop.classList.add("hidden");
        window.location.reload();
      });
    });

    // Newsletter Form
    dom.newsletterForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = dom.newsletterEmail.value.trim();
      if (!email) return;
      dom.newsletterEmail.value = "";
      showToast(`Subscribed ${email} for Super Sale alerts!`);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllOverlays();
    });
  }

  // =========================================================
  // Web Tactics Inspired Kinetic Motion & Scroll Engine
  // =========================================================
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function initPreloader() {
    const preloader = document.getElementById("preloader");
    if (!preloader) return;
    if (prefersReducedMotion) {
      preloader.classList.add("pl-done");
      return;
    }
    setTimeout(() => {
      preloader.classList.add("pl-exit");
      setTimeout(() => {
        preloader.classList.add("pl-done");
      }, 650);
    }, 450);
  }

  function initTypewriter() {
    const el = document.getElementById("typedHeading");
    if (!el || prefersReducedMotion) return;

    const phrases = [
      "Katlari & Cutlery",
      "Executive Gear",
      "Supima Cotton Tees",
      "Festive Mega Deals"
    ];
    let phraseIdx = 0;
    let charIdx = phrases[0].length;
    let deleting = true;

    function tick() {
      const current = phrases[phraseIdx];
      if (deleting) {
        charIdx--;
        el.textContent = current.slice(0, Math.max(0, charIdx));
        if (charIdx <= 0) {
          deleting = false;
          phraseIdx = (phraseIdx + 1) % phrases.length;
          setTimeout(tick, 320);
          return;
        }
        setTimeout(tick, 38);
      } else {
        charIdx++;
        el.textContent = current.slice(0, charIdx);
        if (charIdx >= current.length) {
          deleting = true;
          setTimeout(tick, 1800);
          return;
        }
        setTimeout(tick, 62);
      }
    }

    setTimeout(tick, 1800);
  }

  function initHeroTilt() {
    const card = document.getElementById("heroTiltCard");
    if (!card || prefersReducedMotion) return;

    card.addEventListener("mousemove", (e) => {
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      const rotateX = (-y * 7).toFixed(2);
      const rotateY = (x * 8).toFixed(2);
      card.style.transform = `perspective(900px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(1.01)`;
    });

    card.addEventListener("mouseleave", () => {
      card.style.transform = "perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)";
    });
  }

  function scrambleText(el) {
    const targetText = el.dataset.decode || el.textContent;
    if (prefersReducedMotion || el.dataset.decoded === "true") return;
    el.dataset.decoded = "true";

    const glyphs = "+/#*_~<>01";
    let frame = 0;
    const totalFrames = 16;

    const timer = setInterval(() => {
      frame++;
      const progress = frame / totalFrames;
      const resolvedCount = Math.floor(progress * targetText.length);
      let output = "";
      for (let i = 0; i < targetText.length; i++) {
        if (targetText[i] === " ") {
          output += " ";
        } else if (i < resolvedCount) {
          output += targetText[i];
        } else {
          output += glyphs[Math.floor(Math.random() * glyphs.length)];
        }
      }
      el.textContent = output;
      if (frame >= totalFrames) {
        clearInterval(timer);
        el.textContent = targetText;
      }
    }, 32);
  }

  function animateCounter(el) {
    if (prefersReducedMotion || el.dataset.counted === "true") return;
    el.dataset.counted = "true";

    const target = Number(el.dataset.target || 0);
    const suffix = el.dataset.suffix || "";
    const duration = 1100;
    const start = performance.now();

    function step(now) {
      const elapsed = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const current = Math.round(target * eased);
      el.textContent = current.toLocaleString("en-IN") + suffix;
      if (elapsed < 1) {
        requestAnimationFrame(step);
      }
    }
    requestAnimationFrame(step);
  }

  function initScrollMotion() {
    const revealTargets = document.querySelectorAll(".fade-up, .bento-item, .decode-text, .faq-item");
    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      revealTargets.forEach((el) => el.classList.add("in-view"));
      document.querySelectorAll(".process-step").forEach((s) => s.classList.add("lit"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          el.classList.add("in-view");
          if (el.classList.contains("decode-text")) {
            scrambleText(el);
          }
          observer.unobserve(el);
        });
      },
      { threshold: 0.14 }
    );

    revealTargets.forEach((el) => observer.observe(el));

    // Hero counters
    document.querySelectorAll(".count-num").forEach((el) => animateCounter(el));

    // Scroll-lit 4-step Process Rail
    const processSection = document.getElementById("process");
    const railFill = document.getElementById("processRailFill");
    const steps = document.querySelectorAll(".process-step");
    if (processSection && steps.length) {
      const processObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            if (railFill) {
              if (window.innerWidth <= 820) {
                railFill.style.height = "100%";
              } else {
                railFill.style.width = "100%";
              }
            }
            steps.forEach((step, idx) => {
              setTimeout(() => {
                step.classList.add("lit");
              }, idx * 220);
            });
            processObserver.unobserve(processSection);
          });
        },
        { threshold: 0.25 }
      );
      processObserver.observe(processSection);
    }
  }

  function initFaqAccordion() {
    const items = document.querySelectorAll(".faq-item");
    items.forEach((item) => {
      const btn = item.querySelector(".faq-question");
      if (!btn) return;
      btn.addEventListener("click", () => {
        const isOpen = item.classList.contains("open");
        items.forEach((other) => {
          other.classList.remove("open");
          const otherBtn = other.querySelector(".faq-question");
          if (otherBtn) otherBtn.setAttribute("aria-expanded", "false");
        });
        if (!isOpen) {
          item.classList.add("open");
          btn.setAttribute("aria-expanded", "true");
        }
      });
    });
  }

  function initScrollTrackers() {
    const topBar = document.getElementById("scrollProgressBar");
    const scrollTopBtn = document.getElementById("scrollTopBtn");
    const ring = document.getElementById("scrollRingProgress");
    const circumference = 125.66;

    function onScroll() {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;

      if (topBar) {
        topBar.style.width = `${(ratio * 100).toFixed(2)}%`;
      }
      if (ring) {
        ring.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
      }
      if (scrollTopBtn) {
        scrollTopBtn.classList.toggle("visible", window.scrollY > 360);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (scrollTopBtn) {
      scrollTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
      });
    }
  }

  function initClickRipples() {
    if (prefersReducedMotion) return;
    document.addEventListener("click", (e) => {
      const clickable = e.target.closest("button, .btn, .category-card");
      if (!clickable) return;
      const ripple = document.createElement("span");
      ripple.className = "click-ripple";
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      document.body.appendChild(ripple);
      setTimeout(() => ripple.remove(), 580);
    });
  }

  function initCardTouchEffects() {
    if (prefersReducedMotion) return;
    let activeCard = null;
    let releaseTimer = null;

    function triggerCardGlow(card) {
      if (activeCard && activeCard !== card) {
        activeCard.classList.remove("card-touched");
      }
      activeCard = card;
      card.classList.add("card-touched");
      clearTimeout(releaseTimer);
      releaseTimer = setTimeout(() => {
        card.classList.remove("card-touched");
      }, 520);
    }

    document.addEventListener(
      "pointerdown",
      (e) => {
        const card = e.target.closest(".product-card, .category-card");
        if (card) triggerCardGlow(card);
      },
      { passive: true }
    );
  }

  // Expose category switcher for 3D Hero buttons
  window.setStoreCategory = setActiveCategory;

  // Initialize Storefront & Motion Engine
  initPreloader();
  renderCatalog();
  renderCart();
  renderWishlist();
  startSaleCountdown();
  bindEvents();
  initTypewriter();
  initHeroTilt();
  initScrollMotion();
  initFaqAccordion();
  initScrollTrackers();
  initClickRipples();
  initCardTouchEffects();
})();
