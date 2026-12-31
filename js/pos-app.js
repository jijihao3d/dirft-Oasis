/* 游離綠洲 DIRFT OASIS — 獨立現場 POS 收銀終端機控制器 (分攤獨立草稿 + 遠端夾限二次確認 + 手機快捷收據列) */
(function (global) {
    'use strict';

    const DATA = global.DriftOasisData;
    const STORE = global.DriftOasisStore;

    let activeBooth = 'official';
    const carts = { official: {}, artist: {} }; // 分攤獨立保留未結收據草稿，切換 Tab 絕不無預警清空
    function makeOrderKey(prefix) {
        return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    }
    const draftOrderIds = {
        official: makeOrderKey('pos_off'),
        artist: makeOrderKey('pos_art')
    };
    let isCheckingOut = false;
    let lastCheckoutAt = 0;
    const restockCooldowns = Object.create(null);
    let clampBannerText = '';
    let clampBannerUntil = 0;
    let lastCatalogKey = '';

    function $(id) {
        return document.getElementById(id);
    }

    function getActiveCart() {
        return carts[activeBooth];
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function clearClampBanner() {
        clampBannerText = '';
        clampBannerUntil = 0;
        const notice = $('cartClampNotice');
        if (notice) notice.style.display = 'none';
    }

    function addToCart(productId) {
        const s = STORE.getStockStatus(productId);
        const cart = getActiveCart();
        const cur = cart[productId] || 0;
        if (s.stock <= cur) return;
        cart[productId] = cur + 1;
        clearClampBanner();
        renderCart();
        renderCatalog();
    }

    function updateCartQty(productId, delta) {
        const s = STORE.getStockStatus(productId);
        const cart = getActiveCart();
        const next = Math.max(0, Math.min(s.stock, (cart[productId] || 0) + delta));
        if (next === 0) delete cart[productId];
        else cart[productId] = next;
        clearClampBanner();
        renderCart();
        renderCatalog();
    }

    /* 遠端庫存減少時自動夾限購物車，並保留提示至少 6 秒不被 900ms 時鐘洗掉 */
    function clampCartToStock() {
        const adjusted = [];
        ['official', 'artist'].forEach((bId) => {
            const c = carts[bId];
            Object.keys(c).forEach((id) => {
                const p = STORE.getProductById(id);
                const s = STORE.getStockStatus(id);
                if (!p || s.stock <= 0) {
                    if (c[id] > 0) adjusted.push((p ? (p.shortName || p.name) : id) + '（已完售移出）');
                    delete c[id];
                } else if (c[id] > s.stock) {
                    adjusted.push((p.shortName || p.name) + '（下修至 ' + s.stock + ' 件）');
                    c[id] = s.stock;
                }
            });
        });

        const notice = $('cartClampNotice');
        const now = Date.now();
        if (adjusted.length > 0) {
            clampBannerText = '⚠ 遠端庫存變動，已自動更新明細：' + adjusted.join('、');
            clampBannerUntil = now + 6500;
        }
        if (notice) {
            if (clampBannerText && now < clampBannerUntil) {
                notice.style.display = 'block';
                notice.textContent = clampBannerText;
            } else {
                notice.style.display = 'none';
            }
        }
        return adjusted;
    }

    function renderTabDraftBadges() {
        ['official', 'artist'].forEach((bId) => {
            const badge = $(bId === 'official' ? 'tabBadgeOfficial' : 'tabBadgeArtist');
            if (!badge) return;
            const count = Object.keys(carts[bId]).reduce((sum, id) => sum + (carts[bId][id] || 0), 0);
            if (count > 0) {
                badge.style.display = 'inline-block';
                badge.textContent = '待結 ' + count;
            } else {
                badge.style.display = 'none';
            }
        });
    }

    function renderTopTicker() {
        const bc = STORE.getHeadlineBroadcast();
        const st = STORE.getState();
        $('posStageTicker').innerHTML =
            '<span class="mono" style="color:#C8A97E;font-weight:700">' + bc.sideLabel + ' ' + bc.dayShort + '</span>' +
            '<span style="color:' + (bc.phase === 'live' ? '#FFA278' : '#B5C0B8') + '"><strong>' + escapeHtml(bc.badgeText) + '：</strong>' + escapeHtml(bc.detailText) + '</span>';

        const simBtn = $('posAutoSimBtn');
        simBtn.classList.toggle('is-on', st.autoSim);
        simBtn.setAttribute('aria-pressed', String(Boolean(st.autoSim)));
        simBtn.textContent = st.autoSim ? '● 自動人流模擬中' : '○ 自動人流';
    }

    function renderCatalog() {
        const st = STORE.getState();
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const boothMeta = DATA.BOOTHS[activeBooth];
        const q = STORE.getBoothQueue(activeBooth);
        const cart = getActiveCart();

        document.querySelectorAll('.booth-tab').forEach((btn) => {
            const isAct = btn.dataset.booth === activeBooth;
            btn.classList.toggle('is-active', isAct);
            btn.setAttribute('aria-selected', String(isAct));
        });
        renderTabDraftBadges();

        const banner = $('posBoothBanner');
        const statusLabel = q.status === 'open' ? '正常營業中' : (q.status === 'restocking' ? '補貨管制中' : '已鎖定歇業');
        banner.innerHTML =
            '<span><strong>' + escapeHtml(boothMeta.fullName) + '</strong> · ' + statusLabel + '</span>' +
            '<span class="mono" style="color:#C8A97E">目前排隊 ' + q.peopleCount + ' 人（約 ' + q.waitMinutes + ' 分）</span>';

        // 保持固定順序不因跨場次突發洗牌導致收銀員誤觸，改以「演出中」醒目高亮提示
        const items = STORE.getProductsByBooth(activeBooth);
        const structKey = activeBooth + '|' + items.map((p) => p.id).join(',');
        const grid = $('posProductGrid');

        if (lastCatalogKey !== structKey) {
            lastCatalogKey = structKey;
            grid.innerHTML = items.map((p) =>
                '<article class="pos-item-card" data-pos-card="' + p.id + '">' +
                '<img src="' + p.image + '" alt="' + escapeHtml(p.name) + '" class="pos-item-img">' +
                '<div class="pos-item-body">' +
                '<div class="pos-badge-row js-pos-badges"></div>' +
                '<h3 class="pos-item-title">' + escapeHtml(p.shortName || p.name) + '</h3>' +
                '<div class="pos-item-meta">' + (p.band ? escapeHtml(p.band) + ' · ' : '') + escapeHtml(p.category) + '</div>' +
                '<div class="pos-item-foot"><span class="pos-price mono">' + STORE.formatCurrency(p.price) + '</span>' +
                '<span class="js-pos-action"></span>' +
                '</div></div></article>'
            ).join('');
        }

        // 局部 DOM 刷新，徹底消除 900ms 時鐘跳秒吞沒點擊 (Swallowed Click)
        items.forEach((p) => {
            const card = grid.querySelector('[data-pos-card="' + p.id + '"]');
            if (!card) return;
            const s = STORE.getStockStatus(p.id);
            const isLive = Boolean(p.band && info.activeBands.has(p.band));
            const inCart = cart[p.id] || 0;
            const disabled = s.stock <= inCart || q.status === 'closed';

            card.classList.toggle('is-live', isLive);
            card.classList.toggle('is-soldout', s.code === 'soldout');

            const badges = card.querySelector('.js-pos-badges');
            if (badges) {
                badges.innerHTML =
                    (isLive ? '<span class="badge badge--live">● 演出中</span>' : '') +
                    '<span class="badge mono badge--' + s.code + '">' + s.label + ' · 餘 ' + s.stock + '</span>';
            }

            const act = card.querySelector('.js-pos-action');
            if (act) {
                const nextHtml = s.code === 'soldout'
                    ? '<button type="button" class="pos-restock-btn" data-restock="' + p.id + '">+15 補貨</button>'
                    : '<button type="button" class="pos-add-btn" data-add="' + p.id + '"' + (disabled ? ' disabled' : '') + '>' + (inCart > 0 ? '+ 加入 (' + inCart + ')' : '+ 加入') + '</button>';
                if (act.dataset.lastHtml !== nextHtml) {
                    act.innerHTML = nextHtml;
                    act.dataset.lastHtml = nextHtml;
                }
            }
        });
    }

    function renderCart() {
        clampCartToStock();
        const cart = getActiveCart();
        const listEl = $('cartItemsList');
        const ids = Object.keys(cart).filter((id) => cart[id] > 0);
        let qtyTotal = 0;
        let priceTotal = 0;

        if (ids.length === 0) {
            listEl.innerHTML = '<div style="padding:3rem 1rem;text-align:center;color:#95A39B;font-size:1.28rem">點擊左側商品加入收據明細</div>';
        } else {
            listEl.innerHTML = ids.map((id) => {
                const p = STORE.getProductById(id);
                const s = STORE.getStockStatus(id);
                const qty = cart[id];
                if (!p) return '';
                qtyTotal += qty;
                priceTotal += qty * p.price;
                const atMax = qty >= s.stock;
                return (
                    '<div class="cart-row"><div style="min-width:0"><strong style="display:block">' + escapeHtml(p.shortName || p.name) + '</strong>' +
                    '<span class="mono" style="font-size:1.12rem;color:#A6B2AA">' + STORE.formatCurrency(p.price) + (atMax ? ' · 已達庫存上限' : '') + '</span></div>' +
                    '<div class="qty-grp"><button type="button" class="qty-btn" data-dec="' + id + '" aria-label="減少數量">−</button>' +
                    '<span class="mono">' + qty + '</span>' +
                    '<button type="button" class="qty-btn" data-inc="' + id + '" aria-label="增加數量"' + (atMax ? ' disabled' : '') + '>+</button></div></div>'
                );
            }).join('');
        }

        $('cartQtyTotal').textContent = qtyTotal + ' 件';
        $('cartPriceTotal').textContent = STORE.formatCurrency(priceTotal);
        $('checkoutBtn').disabled = qtyTotal === 0 || STORE.getState().booths[activeBooth].status === 'closed';

        const mobSum = $('posMobileSummary');
        if (mobSum) {
            mobSum.textContent = qtyTotal + ' 件 · ' + STORE.formatCurrency(priceTotal);
        }
        renderTabDraftBadges();
    }

    function renderHistory() {
        const st = STORE.getState();
        $('posHistoryList').innerHTML = st.transactions.slice(0, 10).map((tx) =>
            '<div class="hist-row ' + (tx.booth === 'artist' ? 'hist-row--artist' : '') + '">' +
            '<div class="hist-body">' +
            '<div class="mono hist-meta">' + escapeHtml(tx.id) + ' · D' + tx.day + ' ' + STORE.formatTime(tx.minutes) + '</div>' +
            '<div class="hist-items">' + tx.items.map((it) => escapeHtml(it.name) + ' ×' + it.qty).join('、') + '</div></div>' +
            '<strong class="mono hist-total">' + STORE.formatCurrency(tx.total) + '</strong></div>'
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
                lastCatalogKey = '';
                $('checkoutFeedback').textContent = '';
                renderAll();
            });
        });

        document.addEventListener('click', (e) => {
            const add = e.target.closest('[data-add]');
            if (add) { addToCart(add.dataset.add); return; }
            const restock = e.target.closest('[data-restock]');
            if (restock) {
                const pid = restock.dataset.restock;
                const now = Date.now();
                if (now - (restockCooldowns[pid] || 0) < 350) return;
                restockCooldowns[pid] = now;
                STORE.restockProduct(pid, 15, 'pos_restock_' + pid + '_' + now);
                return;
            }
            const dec = e.target.closest('[data-dec]');
            if (dec) { updateCartQty(dec.dataset.dec, -1); return; }
            const inc = e.target.closest('[data-inc]');
            if (inc) { updateCartQty(inc.dataset.inc, 1); return; }
        });

        $('clearCartBtn').addEventListener('click', () => {
            carts[activeBooth] = {};
            draftOrderIds[activeBooth] = makeOrderKey('pos_' + activeBooth);
            clearClampBanner();
            renderAll();
        });

        $('checkoutBtn').addEventListener('click', () => {
            const now = Date.now();
            if (isCheckingOut || now - lastCheckoutAt < 350) return;
            const adjustedNow = clampCartToStock();
            if (adjustedNow.length > 0) {
                $('checkoutFeedback').textContent = '⚠ 遠端庫存剛發生異動，明細已更新，請確認新總額後再按一次出單。';
                renderAll();
                return;
            }
            const cart = getActiveCart();
            const items = Object.keys(cart).map((id) => ({ id, qty: cart[id] }));
            if (items.length === 0) return;

            isCheckingOut = true;
            try {
                const idemKey = draftOrderIds[activeBooth];
                const res = STORE.checkoutOrder(activeBooth, items, DATA.BOOTHS[activeBooth].code + ' 航空箱終端', idemKey);
                if (res.ok) {
                    lastCheckoutAt = Date.now();
                    carts[activeBooth] = {};
                    draftOrderIds[activeBooth] = makeOrderKey('pos_' + activeBooth);
                    clearClampBanner();
                    $('checkoutFeedback').textContent = (res.idempotentReplay ? '✓ 沿用已蓋印訂單 ' : '✓ 已蓋印 ') + res.transaction.id + ' · 即時同步 LIVE 綠洲';
                    renderAll();
                    setTimeout(() => { $('checkoutFeedback').textContent = ''; }, 4200);
                } else {
                    $('checkoutFeedback').textContent = '無法結帳：請確認商品仍有庫存且攤位營業中。';
                }
            } finally {
                isCheckingOut = false;
            }
        });

        $('posAutoSimBtn').addEventListener('click', () => {
            STORE.setAutoSim(!STORE.getState().autoSim);
        });

        STORE.subscribe(renderAll);
        renderAll();
    });
})(window);
