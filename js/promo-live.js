/* ==========================================================================
   游離綠洲 DIRFT OASIS — 活動主頁輕量即時模組 (js/promo-live.js)
   純被動觀察者模式 (絕不呼叫 STORE.initTimers())
   負責：三處 LIVE 符號狀態同步 / 時刻表同步橫條 / 漢堡選單 / 獨立票券預約彈窗
   ========================================================================== */
(function (global) {
    'use strict';

    const STORE = global.DriftOasisStore;
    let selectedTicket = { name: '雙日通行票', price: 3500 };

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

    function renderLiveSymbols() {
        if (!STORE) return;
        const bc = STORE.getHeadlineBroadcast();
        const isLive = bc.phase === 'live';

        const navPortal = $('navLivePortal');
        const navDetail = $('navLiveDetail');
        if (navPortal) navPortal.classList.toggle('is-standby', !isLive);
        if (navDetail) {
            navDetail.textContent = '現場預演 · ' + bc.dayShort + ' ↗';
        }

        const heroBadge = $('heroLiveBadge');
        const heroText = $('heroLiveText');
        if (heroBadge) {
            heroBadge.textContent = isLive ? 'LIVE 預演' : ('孿生 · ' + bc.badgeText);
            heroBadge.style.background = isLive ? '#F45D1C' : (bc.phase === 'changeover' ? '#3E7B6B' : '#70604A');
        }
        if (heroText) {
            heroText.textContent = bc.sideLabel + ' ' + bc.dayShort + ' ｜ ' + bc.detailText;
        }

        const strip = $('timetableSyncStrip');
        if (strip) {
            const g = bc.info.growth;
            const v = bc.info.voyage;
            const gTxt = g.currentSet ? g.currentSet.band : g.phaseLabel;
            const vTxt = v.currentSet ? v.currentSet.band : v.phaseLabel;
            strip.innerHTML =
                '<div style="display:flex;align-items:center;gap:1rem">' +
                '<span class="plaque-live-dot" style="background:' + (isLive ? '#F45D1C' : '#8AB8A8') + '"></span>' +
                '<strong style="color:#F4F0E6">現場預演 · ' + bc.sideLabel + ' ' + bc.dayShort + '</strong>' +
                '</div>' +
                '<div style="display:flex;gap:1.8rem;flex-wrap:wrap;color:#C9D0C9">' +
                '<span><strong style="color:#8AB8A8">滋長：</strong>' + escapeHtml(gTxt) + '</span>' +
                '<span><strong style="color:#FF8C5B">遠行：</strong>' + escapeHtml(vTxt) + '</span>' +
                '</div>' +
                '<span style="color:#F4A97E;font-weight:700">((👁)) 進入現場數位孿生 →</span>';
        }
    }

    /* ── 獨立票券預約彈窗 (完整重置 + 單日場次選擇 + 冪等防重複編號) ── */
    let ticketTriggerEl = null;
    let lastReservation = null;

    function updateTicketTotal(normalizeField) {
        const qtyInput = $('ticketQtyInput');
        const totalEl = $('ticketTotalVal');
        if (!qtyInput || !totalEl) return;
        const rawStr = String(qtyInput.value || '').trim();
        if (!normalizeField && rawStr === '') {
            totalEl.textContent = STORE.formatCurrency(selectedTicket.price);
            return;
        }
        let qty = parseInt(rawStr, 10);
        if (isNaN(qty) || qty < 1) qty = 1;
        if (qty > 10) qty = 10;
        if (normalizeField && String(qty) !== qtyInput.value) {
            qtyInput.value = String(qty);
        }
        totalEl.textContent = STORE.formatCurrency(selectedTicket.price * qty);
    }

    function openTicketModal(name, price, triggerEl) {
        ticketTriggerEl = triggerEl || document.activeElement;
        selectedTicket = { name: name || '雙日通行票', price: Number(price) || 3500 };
        lastReservation = null;
        const modal = $('ticketModal');
        if (!modal) return;

        // 完整重置狀態，避免殘留上次登記訊息
        const msg = $('ticketSuccessMsg');
        if (msg) {
            msg.style.display = 'none';
            msg.textContent = '';
            msg.setAttribute('role', 'status');
            msg.setAttribute('aria-live', 'polite');
        }
        const qtyInput = $('ticketQtyInput');
        if (qtyInput) qtyInput.value = '1';
        const emailInput = $('ticketEmailInput');
        if (emailInput) emailInput.value = '';

        const labelEl = $('ticketTierName');
        if (labelEl) {
            labelEl.textContent = selectedTicket.name + '（' + STORE.formatCurrency(selectedTicket.price) + ' / 張）';
        }
        const dayPicker = $('singleDayPicker');
        if (dayPicker) {
            dayPicker.style.display = selectedTicket.name.indexOf('單日') !== -1 ? 'flex' : 'none';
        }
        updateTicketTotal(true);

        modal.classList.add('is-open');
        document.body.style.overflow = 'hidden';
        if (qtyInput) setTimeout(() => qtyInput.focus(), 20);
    }

    function closeTicketModal() {
        const modal = $('ticketModal');
        if (modal && modal.classList.contains('is-open')) {
            modal.classList.remove('is-open');
            document.body.style.overflow = '';
            if (ticketTriggerEl && typeof ticketTriggerEl.focus === 'function') {
                ticketTriggerEl.focus();
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        // 漢堡選單
        const hambur = document.querySelector('.hambur');
        const navMenu = document.querySelector('.hederul');
        const closeMobileNav = () => {
            if (!hambur || !navMenu) return;
            hambur.classList.remove('active');
            navMenu.classList.remove('active');
            hambur.setAttribute('aria-expanded', 'false');
            if (!$('ticketModal') || !$('ticketModal').classList.contains('is-open')) {
                document.body.style.overflow = '';
            }
        };
        if (hambur && navMenu) {
            hambur.addEventListener('click', () => {
                const isActive = hambur.classList.toggle('active');
                navMenu.classList.toggle('active', isActive);
                hambur.setAttribute('aria-expanded', String(isActive));
                document.body.style.overflow = isActive ? 'hidden' : '';
            });
            document.querySelectorAll('.hederul a').forEach((a) => {
                a.addEventListener('click', closeMobileNav);
            });
        }

        // 捲動離開 Hero 後顯示右下角 LIVE 圓章
        const hero = $('index');
        const orb = $('floatingLiveOrb');
        if (hero && orb && typeof IntersectionObserver !== 'undefined') {
            const io = new IntersectionObserver(
                (entries) => {
                    entries.forEach((entry) => {
                        orb.classList.toggle('is-visible', !entry.isIntersecting);
                    });
                },
                { threshold: 0.18 }
            );
            io.observe(hero);
        } else if (orb) {
            orb.classList.add('is-visible');
        }

        // 撕票存根點擊
        document.querySelectorAll('[data-ticket-name]').forEach((btn) => {
            btn.addEventListener('click', () => {
                openTicketModal(btn.dataset.ticketName, btn.dataset.ticketPrice, btn);
            });
        });

        const qtyInput = $('ticketQtyInput');
        if (qtyInput) {
            qtyInput.addEventListener('input', () => updateTicketTotal(false));
            qtyInput.addEventListener('change', () => updateTicketTotal(true));
            qtyInput.addEventListener('blur', () => updateTicketTotal(true));
        }

        const form = $('ticketReserveForm');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                updateTicketTotal(true);
                const qty = parseInt($('ticketQtyInput').value, 10) || 1;
                const dayRadio = document.querySelector('input[name="ticketDay"]:checked');
                const dayText = selectedTicket.name.indexOf('單日') !== -1 && dayRadio ? '（' + dayRadio.value + '）' : '';
                const emailVal = (($('ticketEmailInput') && $('ticketEmailInput').value) || '').trim().toLowerCase();
                const fingerprint = [selectedTicket.name, dayText, qty, emailVal].join('|');
                const isReplay = Boolean(lastReservation && lastReservation.fingerprint === fingerprint);
                const serial = isReplay
                    ? lastReservation.serial
                    : 'DO-' + String(Math.floor(10000 + Math.random() * 89999));
                lastReservation = { fingerprint, serial };
                const msg = $('ticketSuccessMsg');
                if (msg) {
                    msg.style.display = 'block';
                    msg.textContent = '✦ 已蓋印預約編號 ' + serial + '：' + selectedTicket.name + dayText + ' × ' + qty + ' 張，預估 ' + STORE.formatCurrency(selectedTicket.price * qty) + (isReplay ? '。（已沿用相同預約編號，無重複登記）' : '。（此為音樂祭展示流程，未實際扣款）');
                }
            });
        }

        document.querySelectorAll('[data-close-ticket]').forEach((el) => {
            el.addEventListener('click', closeTicketModal);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeTicketModal();
                closeMobileNav();
            }
        });

        // 訂閱跨頁即時狀態 (被動觀察者，不啟動計時器)
        if (STORE) {
            STORE.subscribe(renderLiveSymbols);
            renderLiveSymbols();
        }
    });
})(window);
