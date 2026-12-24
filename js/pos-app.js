/* 游離綠洲 DIRFT OASIS — 獨立現場 POS 收銀終端機控制器 (v2 無競爭 + 購物車即時夾限) */
(function (global) {
    'use strict';

    const DATA = global.DriftOasisData;
    const STORE = global.DriftOasisStore;

    let activeBooth = 'official';
    let cart = {}; // { [productId]: qty }

    function $(id) {
        return document.getElementById(id);
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function addToCart(productId) {
        const s = STORE.getStockStatus(productId);
        const cur = cart[productId] || 0;
        if (s.stock <= cur) return;
        cart[productId] = cur + 1;
        renderCart();
        renderCatalog();
    }

    function updateCartQty(productId, delta) {
        const s = STORE.getStockStatus(productId);
        const next = Math.max(0, Math.min(s.stock, (cart[productId] || 0) + delta));
        if (next === 0) delete cart[productId];
        else cart[productId] = next;
        renderCart();
        renderCatalog();
    }

    /* 關鍵修正：跨頁庫存減少時自動夾限購物車，避免「靜默短交」 */
    function clampCartToStock() {
        const adjusted = [];
        Object.keys(cart).forEach((id) => {
            const p = STORE.getProductById(id);
            const s = STORE.getStockStatus(id);
            if (!p || s.stock <= 0) {
                if (cart[id] > 0) adjusted.push((p ? (p.shortName || p.name) : id) + '（已完售移出）');
                delete cart[id];
            } else if (cart[id] > s.stock) {
                adjusted.push((p.shortName || p.name) + '（下修至 ' + s.stock + ' 件）');
                cart[id] = s.stock;
            }
        });
        const notice = $('cartClampNotice');
        if (notice) {
            if (adjusted.length > 0) {
                notice.style.display = 'block';
                notice.textContent = '⚠ 遠端庫存變動，已自動更新明細：' + adjusted.join('、');
            } else {
                notice.style.display = 'none';
            }
        }
    }

    function renderTopTicker() {
        const bc = STORE.getHeadlineBroadcast();
        const st = STORE.getState();
        $('posStageTicker').innerHTML =
            '<span class="mono" style="color:#C8A97E;font-weight:700">' + bc.sideLabel + ' ' + bc.dayShort + '</span>' +
            '<span style="color:' + (bc.phase === 'live' ? '#FFA278' : '#A6B2AA') + '"><strong>' + escapeHtml(bc.badgeText) + '：</strong>' + escapeHtml(bc.detailText) + '</span>';

        const simBtn = $('posAutoSimBtn');
        simBtn.classList.toggle('is-on', st.autoSim);
        simBtn.textContent = st.autoSim ? '● 自動人流模擬中' : '○ 自動人流';
    }

    function renderCatalog() {
        const st = STORE.getState();
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const boothMeta = DATA.BOOTHS[activeBooth];
        const q = STORE.getBoothQueue(activeBooth);

        document.querySelectorAll('.booth-tab').forEach((btn) => {
            btn.classList.toggle('is-active', btn.dataset.booth === activeBooth);
        });

        const banner = $('posBoothBanner');
        const statusLabel = q.status === 'open' ? '正常營業中' : (q.status === 'restocking' ? '補貨管制中' : '已鎖定歇業');
        banner.innerHTML =
            '<span><strong>' + escapeHtml(boothMeta.fullName) + '</strong> · ' + statusLabel + '</span>' +
            '<span class="mono" style="color:#C8A97E">目前排隊 ' + q.peopleCount + ' 人（約 ' + q.waitMinutes + ' 分）</span>';

        let items = STORE.getProductsByBooth(activeBooth);
        if (activeBooth === 'artist') {
            items = items.slice().sort((a, b) => (info.activeBands.has(a.band) ? 0 : 1) - (info.activeBands.has(b.band) ? 0 : 1));
        }

        const grid = $('posProductGrid');
        grid.innerHTML = items.map((p) => {
            const s = STORE.getStockStatus(p.id);
            const isLive = p.band && info.activeBands.has(p.band);
            const inCart = cart[p.id] || 0;
            const disabled = s.stock <= inCart || q.status === 'closed';
            return (
                '<article class="pos-item-card ' + (isLive ? 'is-live ' : '') + (s.code === 'soldout' ? 'is-soldout' : '') + '">' +
                '<img src="' + p.image + '" alt="' + escapeHtml(p.name) + '" class="pos-item-img">' +
                '<div class="pos-item-body">' +
                '<div class="pos-badge-row">' + (isLive ? '<span class="badge badge--live">🔥 演出中</span>' : '') +
                '<span class="badge badge--' + s.code + '">' + s.label + ' · 餘 ' + s.stock + '</span></div>' +
                '<h3 class="pos-item-title">' + escapeHtml(p.shortName || p.name) + '</h3>' +
                '<div class="pos-item-meta">' + (p.band ? escapeHtml(p.band) + ' · ' : '') + escapeHtml(p.category) + '</div>' +
                '<div class="pos-item-foot"><span class="pos-price mono">' + STORE.formatCurrency(p.price) + '</span>' +
                (s.code === 'soldout'
                    ? '<button type="button" class="pos-restock-btn" data-restock="' + p.id + '">+15 補貨</button>'
                    : '<button type="button" class="pos-add-btn" data-add="' + p.id + '"' + (disabled ? ' disabled' : '') + '>' + (inCart > 0 ? '+ 加入 (' + inCart + ')' : '+ 加入') + '</button>') +
                '</div></div></article>'
            );
        }).join('');
    }

    function renderCart() {
        clampCartToStock();
        const listEl = $('cartItemsList');
        const ids = Object.keys(cart).filter((id) => cart[id] > 0);
        let qtyTotal = 0;
        let priceTotal = 0;

        if (ids.length === 0) {
            listEl.innerHTML = '<div style="padding:3rem 1rem;text-align:center;color:#738077;font-size:1.25rem">點擊左側商品加入收據明細</div>';
        } else {
            listEl.innerHTML = ids.map((id) => {
                const p = STORE.getProductById(id);
                const qty = cart[id];
                if (!p) return '';
                qtyTotal += qty;
                priceTotal += qty * p.price;
                return (
                    '<div class="cart-row"><div style="min-width:0"><strong style="display:block">' + escapeHtml(p.shortName || p.name) + '</strong>' +
                    '<span class="mono" style="font-size:1.08rem;color:#A6B2AA">' + STORE.formatCurrency(p.price) + '</span></div>' +
                    '<div class="qty-grp"><button type="button" class="qty-btn" data-dec="' + id + '">−</button>' +
                    '<span class="mono">' + qty + '</span>' +
                    '<button type="button" class="qty-btn" data-inc="' + id + '">+</button></div></div>'
                );
            }).join('');
        }

        $('cartQtyTotal').textContent = qtyTotal + ' 件';
        $('cartPriceTotal').textContent = STORE.formatCurrency(priceTotal);
        $('checkoutBtn').disabled = qtyTotal === 0 || STORE.getState().booths[activeBooth].status === 'closed';
    }

    function renderHistory() {
        const st = STORE.getState();
        $('posHistoryList').innerHTML = st.transactions.slice(0, 10).map((tx) =>
            '<div class="hist-row ' + (tx.booth === 'artist' ? 'hist-row--artist' : '') + '"><div>' +
            '<div class="mono" style="font-size:1.04rem;color:#A6B2AA">' + escapeHtml(tx.id) + ' · D' + tx.day + ' ' + STORE.formatTime(tx.minutes) + '</div>' +
            '<div>' + tx.items.map((it) => escapeHtml(it.name) + ' ×' + it.qty).join('、') + '</div></div>' +
            '<strong class="mono">' + STORE.formatCurrency(tx.total) + '</strong></div>'
        ).join('');
    }

    function renderAll() {
        renderTopTicker();
        renderCart();
        renderCatalog();
        renderHistory();
    }

    document.addEventListener('DOMContentLoaded', () => {
        STORE.initTimers('pos');

        document.querySelectorAll('.booth-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (activeBooth === btn.dataset.booth) return;
                activeBooth = btn.dataset.booth;
                cart = {};
                $('checkoutFeedback').textContent = '';
                renderAll();
            });
        });

        // 事件委派
        document.addEventListener('click', (e) => {
            const add = e.target.closest('[data-add]');
            if (add) { addToCart(add.dataset.add); return; }
            const restock = e.target.closest('[data-restock]');
            if (restock) { STORE.restockProduct(restock.dataset.restock, 15); return; }
            const dec = e.target.closest('[data-dec]');
            if (dec) { updateCartQty(dec.dataset.dec, -1); return; }
            const inc = e.target.closest('[data-inc]');
            if (inc) { updateCartQty(inc.dataset.inc, 1); return; }
        });

        $('clearCartBtn').addEventListener('click', () => {
            cart = {};
            renderAll();
        });

        $('checkoutBtn').addEventListener('click', () => {
            clampCartToStock();
            const items = Object.keys(cart).map((id) => ({ id, qty: cart[id] }));
            const res = STORE.checkoutOrder(activeBooth, items, DATA.BOOTHS[activeBooth].code + ' 航空箱終端');
            if (res.ok) {
                cart = {};
                $('checkoutFeedback').textContent = '✓ 已蓋印出單 ' + res.transaction.id + '，數據已即時同步至 LIVE 數位孿生！';
                renderAll();
                setTimeout(() => { $('checkoutFeedback').textContent = ''; }, 4200);
            } else {
                $('checkoutFeedback').textContent = '無法結帳：請確認商品仍有庫存且攤位營業中。';
            }
        });

        $('posAutoSimBtn').addEventListener('click', () => {
            STORE.setAutoSim(!STORE.getState().autoSim);
        });

        STORE.subscribe(renderAll);
        renderAll();
    });
})(window);
