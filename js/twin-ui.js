/* ==========================================================================
   游離綠洲 DIRFT OASIS — live.html 現場數位孿生互動控制器 (js/twin-ui.js)
   升級亮點：
   - STORE.initTimers('live') 取得最高優先權單一 Leader 計時器
   - body[data-role="fan" | "organizer"] 嚴格隔離樂迷與主辦／POS 控制項
   - 時間軸一體化點擊/拖曳 + Hover 預覽 + 自動暫停
   - 兩段式 3D 標牌聚焦預覽卡 (不瞬間彈黑幕遮蔽運鏡)
   - 周邊 Modal 局部 DOM 更新 (零閃爍) + 跨攤切換 + 關鍵字搜尋 + Sticky 採購底欄
   ========================================================================== */
(function (global) {
    'use strict';

    const DATA = global.DriftOasisData;
    const STORE = global.DriftOasisStore;

    let scene = null;
    let activeModalBooth = 'official';
    let artistFilter = 'all';
    let artistSearch = '';
    let lastRenderedModalKey = '';
    let qposBooth = 'official';
    let previewNodeId = null;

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

    /* ── 1. 類比唱盤時間軸與五態廣播 ── */
    function renderClockPanel() {
        const st = STORE.getState();
        const { day, minutes, playing, speed } = st.clock;

        $('dayTab1').classList.toggle('is-active', day === 1);
        $('dayTab2').classList.toggle('is-active', day === 2);
        $('clockTimeVal').textContent = STORE.formatTime(minutes);
        $('clockMoodTag').textContent = STORE.getMoodLabel(minutes);

        const slider = $('clockSlider');
        if (slider && Number(slider.value) !== Math.round(minutes)) {
            slider.value = String(Math.round(minutes));
        }

        const playBtn = $('clockPlayBtn');
        playBtn.classList.toggle('is-playing', playing);
        playBtn.textContent = playing ? '⏸ 暫停流動' : '▶ 時間流動';
        $('clockSpeedBtn').textContent = speed + '×';

        const minB = DATA.CLOCK_BOUNDS.min;
        const maxB = DATA.CLOCK_BOUNDS.max;
        const span = maxB - minB;
        const pct = Math.max(0, Math.min(100, ((minutes - minB) / span) * 100));

        // Playhead 對齊左側 56px + 8px gap 之後的實際軌道寬度
        const wrap = $('scrubberTracksWrap');
        const head = $('scrubberPlayhead');
        if (wrap && head) {
            const lane = $('trackGrowth');
            if (lane) {
                const wrapRect = wrap.getBoundingClientRect();
                const laneRect = lane.getBoundingClientRect();
                if (laneRect.width > 0) {
                    const leftPx = (laneRect.left - wrapRect.left) + (pct / 100) * laneRect.width;
                    head.style.left = leftPx.toFixed(1) + 'px';
                }
            }
        }

        const renderTrack = (stageId, targetId) => {
            const track = $(targetId);
            if (!track) return;
            const sets = DATA.SCHEDULE.filter((s) => s.day === day && s.stage === stageId);
            const key = day + '_' + stageId;
            if (track.dataset.renderedKey !== key) {
                track.innerHTML = sets
                    .map((s) => {
                        const left = ((s.start - minB) / span) * 100;
                        const width = ((s.end - s.start) / span) * 100;
                        return (
                            '<button type="button" class="scrubber-slot scrubber-slot--' + stageId + '" ' +
                            'style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;" ' +
                            'data-set-id="' + s.id + '" data-start="' + s.start + '" data-end="' + s.end + '" ' +
                            'data-jump-min="' + (s.start + 15) + '" data-band="' + escapeHtml(s.band) + '" ' +
                            'data-genre="' + escapeHtml(s.genre) + '">' +
                            escapeHtml(s.band) +
                            '</button>'
                        );
                    })
                    .join('');
                track.dataset.renderedKey = key;
            }
            // 僅更新 .is-now 高亮，避免 900ms 全重建吞沒點擊事件
            track.querySelectorAll('.scrubber-slot').forEach((btn) => {
                const stMin = Number(btn.dataset.start);
                const endMin = Number(btn.dataset.end);
                btn.classList.toggle('is-now', minutes >= stMin && minutes < endMin);
            });
        };

        renderTrack('growth', 'trackGrowth');
        renderTrack('voyage', 'trackVoyage');
    }

    /* ── 2. 兩段式 3D 標牌聚焦預覽卡 ── */
    function renderNodePreview() {
        const card = $('nodePreviewCard');
        if (!card) return;
        if (!previewNodeId) {
            card.classList.remove('is-open');
            return;
        }
        const st = STORE.getState();
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        let html = '';

        if (previewNodeId === 'growth' || previewNodeId === 'voyage') {
            const sd = info[previewNodeId];
            html =
                '<div>' +
                '<div class="mono-num" style="font-size:1.05rem;color:' + sd.stage.color + '">' + escapeHtml(sd.stage.name) + ' · ' + escapeHtml(sd.phaseLabel) + '</div>' +
                '<strong style="font-size:1.7rem">' + escapeHtml(sd.currentSet ? sd.currentSet.band : (sd.nextSet ? '下一場：' + sd.nextSet.band + ' (' + STORE.formatTime(sd.nextSet.start) + ')' : '今日演出已落幕')) + '</strong>' +
                '</div>' +
                '<button type="button" class="brass-btn" id="closePreviewBtn">關閉</button>';
        } else {
            const bMeta = DATA.BOOTHS[previewNodeId];
            const q = STORE.getBoothQueue(previewNodeId);
            const sum = STORE.getBoothSummary(previewNodeId);
            html =
                '<div>' +
                '<div class="mono-num" style="font-size:1.05rem;color:' + bMeta.accent + '">' + escapeHtml(bMeta.fullName) + '</div>' +
                '<strong class="mono-num" style="font-size:1.4rem">' + (q.status === 'closed' ? '暫停營業中' : '排隊 ' + q.peopleCount + ' 人（約 ' + q.waitMinutes + ' 分）') + ' · 充足 ' + sum.plenty + ' / 少量 ' + sum.low + ' / 完售 ' + sum.soldout + '</strong>' +
                '</div>' +
                '<button type="button" class="brass-btn brass-btn--hot" id="previewOpenBoothBtn">瀏覽周邊目錄 →</button>' +
                '<button type="button" class="brass-btn" id="closePreviewBtn">×</button>';
        }

        card.innerHTML = html;
        card.classList.add('is-open');

        const openBtn = $('previewOpenBoothBtn');
        if (openBtn) openBtn.addEventListener('click', () => openBoothModal(previewNodeId));
        const closeBtn = $('closePreviewBtn');
        if (closeBtn) closeBtn.addEventListener('click', () => { previewNodeId = null; card.classList.remove('is-open'); });
    }

    /* ── 3. 四卡類比混音台看板 ── */
    function renderTwinCards() {
        const container = $('twinCardsGrid');
        if (!container) return;
        const st = STORE.getState();
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const offSum = STORE.getBoothSummary('official');
        const artSum = STORE.getBoothSummary('artist');
        const offQ = STORE.getBoothQueue('official');
        const artQ = STORE.getBoothQueue('artist');

        const buildStageCard = (sd, cls) => {
            const cur = sd.currentSet;
            const nxt = sd.nextSet;
            const pillCls = sd.phase === 'live'
                ? (cls === 'growth' ? 'status-pill--growth-live' : 'status-pill--live')
                : (sd.phase === 'changeover' ? 'status-pill--low' : '');
            const badgeHtml = '<span class="status-pill ' + pillCls + '" style="' + (pillCls ? '' : 'background:rgba(255,255,255,0.05);color:#A6B2AA') + '">' +
                (sd.phase === 'live' ? '<span class="pulse-dot"></span>' : '') + escapeHtml(sd.phaseLabel) + '</span>';

            const bodyHtml = cur
                ? '<div class="stage-card-body">' +
                  '<img src="' + cur.image + '" alt="' + escapeHtml(cur.band) + '" class="stage-thumb">' +
                  '<div><div class="stage-band-name">' + escapeHtml(cur.band) + '</div>' +
                  '<div class="stage-meta">' + STORE.formatTime(cur.start) + '–' + STORE.formatTime(cur.end) + ' · ' + escapeHtml(cur.genre) + '</div></div>' +
                  '</div>' +
                  '<div class="vu-track"><div class="vu-fill vu-fill--' + cls + '" style="width:' + sd.progressPct.toFixed(1) + '%"></div></div>'
                : '<div class="stage-card-body"><div><div class="stage-band-name" style="font-size:1.8rem;color:#A6B2AA">' + escapeHtml(sd.phaseLabel) + '</div>' +
                  '<div class="stage-meta">' + escapeHtml(sd.stage.motif) + '</div></div></div>';

            const nextHtml = nxt
                ? '<div class="stage-next-line">下一場 · <strong style="color:#F4F0E6">' + escapeHtml(nxt.band) + '</strong> (' + STORE.formatTime(nxt.start) + ')</div>'
                : '<div class="stage-next-line">當日壓軸結束 · 可切至 ' + (st.clock.day === 1 ? 'SIDE B' : 'SIDE A') + '</div>';

            return '<article class="twin-card twin-card--' + cls + '"><div><div class="card-eyebrow-row"><span class="card-label">' + sd.stage.name + '</span>' + badgeHtml + '</div><div style="margin-top:1.3rem;display:flex;flex-direction:column;gap:1.1rem">' + bodyHtml + '</div></div>' + nextHtml + '</article>';
        };

        const qBadge = (code) => code === 'busy' || code === 'restocking' ? 'status-pill--low' : code === 'closed' ? 'status-pill--soldout' : code === 'moderate' ? 'status-pill--live' : 'status-pill--plenty';
        const liveArr = Array.from(info.activeBands);

        container.innerHTML =
            buildStageCard(info.growth, 'growth') +
            buildStageCard(info.voyage, 'voyage') +
            '<article class="twin-card twin-card--official"><div style="display:flex;flex-direction:column;gap:1.1rem">' +
            '<div class="card-eyebrow-row"><span class="card-label">官方周邊 · POS #01</span><span class="status-pill ' + qBadge(offQ.congestionCode) + '">' + offQ.congestionLabel + '</span></div>' +
            '<div class="stage-band-name">游離溫室</div>' +
            '<div class="booth-queue-row"><div><span class="booth-queue-num">' + offQ.peopleCount + '</span><span class="booth-queue-unit">人排隊中</span></div><span class="mono-num" style="color:#C8A97E;font-size:1.25rem">約 ' + offQ.waitMinutes + ' 分</span></div>' +
            '<div class="vu-track"><div class="vu-fill vu-fill--' + (offSum.healthRatio > 0.45 ? 'plenty' : offSum.healthRatio > 0.2 ? 'low' : 'soldout') + '" style="width:' + Math.round(offSum.healthRatio * 100) + '%"></div></div>' +
            '<div class="booth-stock-chips"><span class="mini-stock-chip" style="color:#9DE0C1">充足 ' + offSum.plenty + '</span><span class="mini-stock-chip" style="color:#F5BA72">少量 ' + offSum.low + '</span><span class="mini-stock-chip" style="color:#F08B7A">完售 ' + offSum.soldout + '</span></div>' +
            '</div><button type="button" class="booth-open-btn" data-open-booth="official">進入游離溫室 →</button></article>' +
            '<article class="twin-card twin-card--artist"><div style="display:flex;flex-direction:column;gap:1.1rem">' +
            '<div class="card-eyebrow-row"><span class="card-label">樂團周邊 · POS #02</span><span class="status-pill ' + qBadge(artQ.congestionCode) + '">' + artQ.congestionLabel + '</span></div>' +
            '<div class="stage-band-name">聲波拱廊</div>' +
            '<div class="booth-queue-row"><div><span class="booth-queue-num">' + artQ.peopleCount + '</span><span class="booth-queue-unit">人排隊中</span></div><span class="mono-num" style="color:#FF8C5B;font-size:1.25rem">約 ' + artQ.waitMinutes + ' 分</span></div>' +
            '<div style="font-size:1.2rem;color:' + (liveArr.length ? '#FFA278' : '#A6B2AA') + '">' + (liveArr.length ? '● 演出熱賣：' + escapeHtml(liveArr.join('、')) : '17 組參演樂團周邊寄售中') + '</div>' +
            '<div class="booth-stock-chips"><span class="mini-stock-chip" style="color:#9DE0C1">充足 ' + artSum.plenty + '</span><span class="mini-stock-chip" style="color:#F5BA72">少量 ' + artSum.low + '</span><span class="mini-stock-chip" style="color:#F08B7A">完售 ' + artSum.soldout + '</span></div>' +
            '</div><button type="button" class="booth-open-btn booth-open-btn--artist" data-open-booth="artist">進入聲波拱廊 →</button></article>';
    }

    /* ── 4. 主辦戰情面板 ── */
    function renderOrganizerPanel() {
        const st = STORE.getState();
        const isOrg = st.viewMode === 'organizer';
        document.body.dataset.role = st.viewMode;
        $('viewFanBtn').classList.toggle('is-active', !isOrg);
        $('viewOrgBtn').classList.toggle('is-active', isOrg);
        if (!isOrg) return;

        const m = STORE.getGlobalMetrics();
        $('orgTotalRev').textContent = STORE.formatCurrency(m.totalRevenue);
        $('orgRevSub').textContent = '官方 ' + STORE.formatCurrency(m.official.revenue) + ' · 樂團 ' + STORE.formatCurrency(m.artist.revenue);
        $('orgTotalUnits').textContent = m.totalUnitsSold + ' 件';
        $('orgUnitsSub').textContent = '官方 ' + m.official.unitsSold + ' · 樂團 ' + m.artist.unitsSold;
        $('orgTotalQueue').textContent = m.totalQueue + ' 人';
        $('orgQueueSub').textContent = '官方 ' + m.officialQueue.peopleCount + ' · 樂團 ' + m.artistQueue.peopleCount;
        $('orgAlerts').textContent = m.alertCount + ' 項';
        $('orgAlertsSub').textContent = '少量 ' + m.lowCount + ' · 完售 ' + m.soldoutCount;

        $('boothStatusOfficial').value = st.booths.official.status;
        $('boothStatusArtist').value = st.booths.artist.status;

        const restockEl = $('orgRestockList');
        const alerts = DATA.INITIAL_PRODUCTS
            .map((p) => ({ p, s: STORE.getStockStatus(p.id) }))
            .filter((x) => x.s.code !== 'plenty')
            .sort((a, b) => a.s.stock - b.s.stock);
        restockEl.innerHTML = alerts.length === 0
            ? '<div style="padding:1rem;color:#9DE0C1;font-size:1.3rem">目前全場庫存皆為「充足」狀態。</div>'
            : alerts.map(({ p, s }) =>
                '<div class="org-restock-row"><div><span class="status-pill status-pill--' + s.code + '" style="margin-right:0.7rem">' + s.label + '</span>' +
                '<strong>' + escapeHtml(p.shortName || p.name) + '</strong> <span class="mono-num" style="color:#A6B2AA">餘 ' + s.stock + '</span></div>' +
                '<button type="button" class="org-restock-btn" data-restock-id="' + p.id + '">+15 補貨</button></div>'
            ).join('');

        $('orgTxFeed').innerHTML = st.transactions.slice(0, 12).map((tx) =>
            '<div class="tx-item ' + (tx.booth === 'artist' ? 'tx-item--artist' : '') + '"><div>' +
            '<div class="tx-meta">' + escapeHtml(tx.id) + ' · D' + tx.day + ' ' + STORE.formatTime(tx.minutes) + ' · ' + escapeHtml(tx.source) + '</div>' +
            '<div>' + tx.items.map((it) => escapeHtml(it.name) + ' ×' + it.qty).join('、') + '</div></div>' +
            '<div class="tx-amt">' + STORE.formatCurrency(tx.total) + '</div></div>'
        ).join('');
    }

    /* ── 5. 統一雙攤周邊 Modal (局部零閃爍更新) ── */
    function renderBoothModal() {
        const modal = $('boothModal');
        if (!modal || !modal.classList.contains('is-open')) return;

        const st = STORE.getState();
        const isOrg = st.viewMode === 'organizer';
        const isArtist = activeModalBooth === 'artist';
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const q = STORE.getBoothQueue(activeModalBooth);
        const sum = STORE.getBoothSummary(activeModalBooth);
        const totals = STORE.getWishlistTotals();

        $('boothModalDialog').classList.toggle('twin-modal-dialog--artist', isArtist);
        $('boothModalTitle').textContent = isArtist ? '聲波拱廊 · 樂團周邊攤' : '游離溫室 · 官方周邊攤';
        document.querySelectorAll('[data-switch-booth]').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.switchBooth === activeModalBooth);
        });

        const statusDot = q.status === 'closed'
            ? '<span class="status-pill status-pill--soldout">已暫停營業</span>'
            : (q.status === 'restocking' ? '<span class="status-pill status-pill--low">補貨管制中</span>' : '<span class="status-pill status-pill--plenty"><span class="pulse-dot"></span>POS 即時連線</span>');
        $('boothModalSub').innerHTML = statusDot +
            '<span>排隊 <strong style="color:#F4F0E6">' + q.peopleCount + ' 人</strong>（約 ' + q.waitMinutes + ' 分）</span>' +
            '<span>充足 ' + sum.plenty + ' · 少量 ' + sum.low + ' · 完售 ' + sum.soldout + '</span>';

        const alertEl = $('boothStatusAlert');
        if (q.status === 'closed') {
            alertEl.style.display = 'block';
            alertEl.textContent = '⚠ 主辦單位目前已暫停此攤位收銀，以下僅供瀏覽商品目錄。';
        } else if (q.status === 'restocking') {
            alertEl.style.display = 'block';
            alertEl.textContent = '◐ 攤位正進行現場補貨管制，等候時間可能略為延長。';
        } else {
            alertEl.style.display = 'none';
        }

        $('artistLiveBanner').style.display = isArtist ? 'flex' : 'none';
        $('artistToolbar').style.display = isArtist ? 'flex' : 'none';
        if (isArtist) {
            const liveArr = [];
            if (info.growth.currentSet) liveArr.push('滋長：<strong>' + escapeHtml(info.growth.currentSet.band) + '</strong>');
            if (info.voyage.currentSet) liveArr.push('遠行：<strong>' + escapeHtml(info.voyage.currentSet.band) + '</strong>');
            $('artistLiveBanner').innerHTML = liveArr.length > 0
                ? '<div><span class="status-pill status-pill--live" style="margin-right:0.8rem"><span class="pulse-dot"></span>正在演出中</span>' + liveArr.join(' ｜ ') + ' — 對應周邊已置頂</div>'
                : '<div>' + escapeHtml(STORE.getHeadlineBroadcast().detailText) + ' — 可拖拉虛擬時鐘觀察舞台連動</div>';
        }

        $('stickyBagSummary').textContent = totals.count + ' 件 · ' + STORE.formatCurrency(totals.total);

        // 整理商品陣列與結構 Key (若結構未變則只做局部更新，根除閃爍)
        let items = STORE.getProductsByBooth(activeModalBooth).map((p) => {
            const schedules = isArtist ? STORE.getBandScheduleList(p.band) : [];
            const isLive = isArtist && info.activeBands.has(p.band);
            const upInfo = isArtist ? info.upcomingBandMap[p.band] || null : null;
            const stockStatus = STORE.getStockStatus(p.id);
            const priority = isLive ? 0 : (upInfo ? 1 : 2);
            return { p, schedules, isLive, liveStage: isArtist ? info.activeBandStageMap[p.band] || null : null, upInfo, stockStatus, priority };
        });

        if (isArtist) {
            if (artistFilter === 'live') items = items.filter((x) => x.isLive || x.upInfo);
            else if (artistFilter === 'day1') items = items.filter((x) => x.schedules.some((s) => s.day === 1));
            else if (artistFilter === 'day2') items = items.filter((x) => x.schedules.some((s) => s.day === 2));
            else if (artistFilter === 'instock') items = items.filter((x) => x.stockStatus.code !== 'soldout');
            const qStr = artistSearch.trim().toLowerCase();
            if (qStr) {
                items = items.filter((x) => (x.p.band + ' ' + x.p.name + ' ' + x.p.category).toLowerCase().indexOf(qStr) !== -1);
            }
            items.sort((a, b) => a.priority - b.priority);
        }

        const structKey = activeModalBooth + '|' + artistFilter + '|' + artistSearch.trim().toLowerCase() + '|' + isOrg + '|' + items.map((x) => x.p.id + (x.isLive ? 'L' : '')).join(',');
        const grid = $('boothMerchGrid');

        if (lastRenderedModalKey !== structKey) {
            lastRenderedModalKey = structKey;
            if (items.length === 0) {
                grid.innerHTML = '<div style="grid-column:1/-1;padding:3rem;text-align:center;color:#A6B2AA;font-size:1.5rem">沒有符合條件的商品。</div>';
                return;
            }
            grid.innerHTML = items.map(({ p, schedules, isLive, liveStage, upInfo, stockStatus }) => {
                const schedText = schedules.map((s) => 'D' + s.day + ' ' + STORE.formatTime(s.start) + ' ' + DATA.STAGES[s.stage].name).join(' / ');
                const liveBadge = isLive
                    ? '<span class="status-pill status-pill--live"><span class="pulse-dot"></span>演出中 · ' + escapeHtml(liveStage.name) + '</span>'
                    : (upInfo ? '<span class="status-pill status-pill--growth-live">即將登場 ' + upInfo.minutesToNext + ' 分</span>' : '');
                return (
                    '<article class="merch-card ' + (isLive ? 'is-live-band ' : '') + (stockStatus.code === 'soldout' ? 'is-soldout' : '') + '" data-merch-id="' + p.id + '">' +
                    '<div class="merch-img-wrap">' +
                    '<img src="' + p.image + '" alt="' + escapeHtml(p.name) + '" class="merch-img" loading="lazy">' +
                    '<div class="merch-badges-top">' + liveBadge + '<span class="status-pill js-stock-pill status-pill--' + stockStatus.code + '">' + stockStatus.label + (isOrg ? ' · 餘 ' + stockStatus.stock : '') + '</span></div>' +
                    (isArtist ? '<div class="merch-band-avatar"><img src="' + p.bandImage + '" alt="' + escapeHtml(p.band) + '"><span>' + escapeHtml(p.band) + '</span></div>' : '') +
                    '</div>' +
                    '<div class="merch-content">' +
                    '<div class="merch-cat">' + escapeHtml(p.category) + (schedText ? ' · ' + escapeHtml(schedText) : '') + '</div>' +
                    '<h3 class="merch-name">' + escapeHtml(p.name) + '</h3>' +
                    '<p class="merch-spec">' + escapeHtml(p.spec) + '</p>' +
                    '<div class="vu-track"><div class="vu-fill js-stock-vu vu-fill--' + stockStatus.code + '" style="width:' + Math.round(stockStatus.ratio * 100) + '%"></div></div>' +
                    '<div class="merch-footer">' +
                    '<span class="merch-price">' + STORE.formatCurrency(p.price) + '</span>' +
                    '<div class="merch-actions js-merch-actions"></div>' +
                    '</div></div></article>'
                );
            }).join('');
        }

        // 局部刷新每張卡片的庫存與按鈕狀態
        items.forEach(({ p, stockStatus }) => {
            const card = grid.querySelector('[data-merch-id="' + p.id + '"]');
            if (!card) return;
            card.classList.toggle('is-soldout', stockStatus.code === 'soldout');
            const pill = card.querySelector('.js-stock-pill');
            if (pill) {
                pill.className = 'status-pill js-stock-pill status-pill--' + stockStatus.code;
                pill.textContent = stockStatus.label + (isOrg ? ' · 餘 ' + stockStatus.stock : '');
            }
            const vu = card.querySelector('.js-stock-vu');
            if (vu) {
                vu.className = 'vu-fill js-stock-vu vu-fill--' + stockStatus.code;
                vu.style.width = Math.round(stockStatus.ratio * 100) + '%';
            }
            const act = card.querySelector('.js-merch-actions');
            if (act) {
                const wishQty = st.wishlist[p.id] || 0;
                const restockBtn = isOrg ? '<button type="button" class="org-restock-btn" data-restock-id="' + p.id + '">+15</button>' : '';
                const ctrlBtn = stockStatus.code === 'soldout'
                    ? '<button type="button" class="btn-add-wish" disabled>已完售</button>'
                    : (wishQty > 0
                        ? '<div class="inline-qty"><button type="button" data-wish-dec="' + p.id + '">−</button><span>' + wishQty + '</span><button type="button" data-wish-inc="' + p.id + '"' + (wishQty >= stockStatus.stock ? ' disabled' : '') + '>+</button></div>'
                        : '<button type="button" class="btn-add-wish" data-wish-inc="' + p.id + '">+ 清單</button>');
                act.innerHTML = restockBtn + ctrlBtn;
            }
        });
    }

    function openBoothModal(boothId) {
        closeAllModals();
        activeModalBooth = boothId === 'artist' ? 'artist' : 'official';
        lastRenderedModalKey = '';
        $('boothModal').classList.add('is-open');
        document.body.style.overflow = 'hidden';
        renderBoothModal();
    }

    function openWishlistModal() {
        closeAllModals();
        $('wishlistModal').classList.add('is-open');
        document.body.style.overflow = 'hidden';
        renderWishlistModal();
    }

    function closeAllModals() {
        document.querySelectorAll('.twin-modal.is-open').forEach((m) => m.classList.remove('is-open'));
        document.body.style.overflow = '';
    }

    function renderWishlistUi() {
        const totals = STORE.getWishlistTotals();
        $('wishlistCountBadge').textContent = String(totals.count);
        const fab = $('fanBagFab');
        if (fab) {
            fab.classList.toggle('is-visible', totals.count > 0);
            $('fanBagFabText').textContent = totals.count + ' 件';
        }
        renderWishlistModal();
    }

    function renderWishlistModal() {
        const modal = $('wishlistModal');
        if (!modal || !modal.classList.contains('is-open')) return;
        const body = $('wishlistBody');
        const totals = STORE.getWishlistTotals();
        if (totals.items.length === 0) {
            body.innerHTML = '<div style="padding:3rem 1rem;text-align:center;color:#A6B2AA;font-size:1.4rem">尚未加入任何周邊。前往「游離溫室」或「聲波拱廊」挑選吧！</div>';
            return;
        }
        body.innerHTML =
            totals.items.map(({ product, qty, stockStatus }) =>
                '<div class="wish-row"><div><strong style="color:#F4F0E6">' + escapeHtml(product.name) + '</strong>' +
                '<div class="mono-num" style="font-size:1.15rem;color:#A6B2AA;margin-top:0.3rem">' + STORE.formatCurrency(product.price) +
                ' · ' + stockStatus.label + (stockStatus.stock < qty ? '（庫存已異動）' : '') + '</div></div>' +
                '<div class="qty-ctrl"><button type="button" class="qty-btn" data-wish-dec="' + product.id + '">−</button>' +
                '<span class="mono-num">' + qty + '</span>' +
                '<button type="button" class="qty-btn" data-wish-inc="' + product.id + '"' + (qty >= stockStatus.stock ? ' disabled' : '') + '>+</button></div></div>'
            ).join('') +
            '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:2rem;font-size:1.5rem">' +
            '<span style="color:#A6B2AA">現場採買預算（共 ' + totals.count + ' 件）</span>' +
            '<strong class="mono-num" style="font-size:2.4rem;color:#C8A97E">' + STORE.formatCurrency(totals.total) + '</strong></div>' +
            '<div style="display:flex;justify-content:flex-end;gap:1rem;margin-top:2rem">' +
            '<button type="button" class="brass-btn" id="clearWishlistBtn">清空清單</button>' +
            '<button type="button" class="brass-btn brass-btn--hot" id="closeWishBtn">記下清單</button></div>';
    }

    /* ── 6. 主辦專用頁內迷你 POS 抽屜 ── */
    function renderQuickPos() {
        const drawer = $('quickPosDrawer');
        if (!drawer || !drawer.classList.contains('is-open')) return;
        const st = STORE.getState();
        if (st.viewMode !== 'organizer') {
            drawer.classList.remove('is-open');
            return;
        }
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const boothClosed = st.booths[qposBooth].status === 'closed';

        document.querySelectorAll('.qpos-tab').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.qposBooth === qposBooth));

        let list = STORE.getProductsByBooth(qposBooth);
        if (qposBooth === 'artist') {
            list = list.slice().sort((a, b) => (info.activeBands.has(a.band) ? 0 : 1) - (info.activeBands.has(b.band) ? 0 : 1));
        }

        $('qposList').innerHTML = list.map((p) => {
            const s = STORE.getStockStatus(p.id);
            const isLive = p.band && info.activeBands.has(p.band);
            return (
                '<div class="qpos-item" style="' + (isLive ? 'border-color:rgba(244,93,28,0.7)' : '') + '">' +
                '<div style="min-width:0"><div class="qpos-item-name">' + (isLive ? '🔥 ' : '') + escapeHtml(p.shortName || p.name) + '</div>' +
                '<div class="qpos-item-meta">' + STORE.formatCurrency(p.price) + ' · ' + s.label + '（餘 ' + s.stock + '）</div></div>' +
                (s.code === 'soldout'
                    ? '<button type="button" class="org-restock-btn" data-restock-id="' + p.id + '">補貨</button>'
                    : '<button type="button" class="qpos-sell-btn" data-qpos-sell="' + p.id + '"' + (boothClosed ? ' disabled' : '') + '>' + (boothClosed ? '歇業中' : '賣出 1') + '</button>') +
                '</div>'
            );
        }).join('');
    }

    function pushSaleToast(ev) {
        const stack = $('oasisToastStack');
        if (!stack || !ev) return;
        const toast = document.createElement('div');
        toast.className = 'sale-toast ' + (ev.boothId === 'artist' ? 'sale-toast--artist' : '');
        const bName = ev.boothId === 'artist' ? '聲波拱廊' : '游離溫室';
        toast.innerHTML = '<span><strong>' + bName + '</strong> ' + escapeHtml(ev.summary) + '</span><span class="sale-toast-amt">+' + STORE.formatCurrency(ev.total) + '</span>';
        stack.appendChild(toast);
        while (stack.children.length > 3) stack.removeChild(stack.firstChild);
        setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 4200);
    }

    function renderAll() {
        renderClockPanel();
        renderNodePreview();
        renderTwinCards();
        renderOrganizerPanel();
        renderBoothModal();
        renderWishlistUi();
        renderQuickPos();

        const simBtn = $('autoSimBtn');
        if (simBtn) {
            const on = STORE.getState().autoSim;
            simBtn.classList.toggle('is-on', on);
            simBtn.textContent = on ? '● 自動買氣模擬中' : '○ 啟動自動買氣模擬';
        }
    }

    /* ── 初始化與事件委派 (零吞點擊) ── */
    document.addEventListener('DOMContentLoaded', () => {
        STORE.initTimers('live');

        // 啟動 3D 迷幻綠洲場景
        scene = global.DriftOasisScene.createScene({
            container: $('oasisViewport'),
            canvas: $('oasisCanvas'),
            pinsLayer: $('oasisPinsLayer'),
            onNodeSelect: (nodeId) => {
                document.querySelectorAll('.cam-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.cam === nodeId));
                previewNodeId = nodeId;
                renderNodePreview();
            }
        });

        // 視角切換
        $('viewFanBtn').addEventListener('click', () => STORE.setViewMode('fan'));
        $('viewOrgBtn').addEventListener('click', () => STORE.setViewMode('organizer'));

        // 時鐘與時間軸一體化拖曳
        $('dayTab1').addEventListener('click', () => STORE.setClock({ day: 1 }));
        $('dayTab2').addEventListener('click', () => STORE.setClock({ day: 2 }));
        $('clockSlider').addEventListener('input', (e) => STORE.setClock({ minutes: Number(e.target.value), playing: false }));
        $('clockPlayBtn').addEventListener('click', () => STORE.setClock({ playing: !STORE.getState().clock.playing }));
        $('clockSpeedBtn').addEventListener('click', () => STORE.setClock({ speed: STORE.getState().clock.speed === 1 ? 3 : 1 }));
        document.querySelectorAll('[data-preset-min]').forEach((btn) => {
            btn.addEventListener('click', () => STORE.setClock({ minutes: Number(btn.dataset.presetMin), playing: false }));
        });

        // 時間軸軌道直接拖曳 / 點擊 / Hover 預覽
        const tracksWrap = $('scrubberTracksWrap');
        let scrubbing = false;
        const scrubFromPointer = (clientX) => {
            const lane = $('trackGrowth');
            if (!lane) return;
            const rect = lane.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            const min = DATA.CLOCK_BOUNDS.min + ratio * (DATA.CLOCK_BOUNDS.max - DATA.CLOCK_BOUNDS.min);
            STORE.setClock({ minutes: Math.round(min), playing: false });
        };
        tracksWrap.addEventListener('click', (e) => {
            const slot = e.target.closest('[data-jump-min]');
            if (slot) {
                STORE.setClock({ minutes: Number(slot.dataset.jumpMin), playing: false });
                return;
            }
            scrubFromPointer(e.clientX);
        });
        tracksWrap.addEventListener('pointerdown', (e) => {
            if (e.target.closest('[data-jump-min]')) return;
            scrubbing = true;
            scrubFromPointer(e.clientX);
        });
        global.addEventListener('pointermove', (e) => {
            if (scrubbing) scrubFromPointer(e.clientX);
        });
        global.addEventListener('pointerup', () => { scrubbing = false; });
        tracksWrap.addEventListener('mouseover', (e) => {
            const slot = e.target.closest('.scrubber-slot');
            if (slot) {
                $('scrubberHoverTip').textContent = STORE.formatTime(Number(slot.dataset.start)) + '–' + STORE.formatTime(Number(slot.dataset.end)) + ' · ' + slot.dataset.band + '（' + slot.dataset.genre + '）';
            }
        });

        // 鏡頭按鈕與縮放
        document.querySelectorAll('.cam-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('is-active'));
                btn.classList.add('is-active');
                previewNodeId = btn.dataset.cam === 'overview' ? null : btn.dataset.cam;
                if (scene) scene.flyTo(btn.dataset.cam);
                renderNodePreview();
            });
        });
        $('zoomInBtn').addEventListener('click', () => scene && scene.zoomBy(0.2));
        $('zoomOutBtn').addEventListener('click', () => scene && scene.zoomBy(-0.2));
        $('zoomResetBtn').addEventListener('click', () => {
            if (scene) scene.resetView();
            previewNodeId = null;
            renderNodePreview();
        });

        // 主辦沙盒控制
        $('autoSimBtn').addEventListener('click', () => STORE.setAutoSim(!STORE.getState().autoSim));
        $('resetSimBtn').addEventListener('click', () => STORE.resetAllData());
        $('boothStatusOfficial').addEventListener('change', (e) => STORE.setBoothStatus('official', e.target.value));
        $('boothStatusArtist').addEventListener('change', (e) => STORE.setBoothStatus('artist', e.target.value));
        $('toggleMiniPosBtn').addEventListener('click', () => {
            $('quickPosDrawer').classList.toggle('is-open');
            renderQuickPos();
        });

        // 跨攤位 Modal 切換、篩選與搜尋
        document.querySelectorAll('[data-switch-booth]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeModalBooth = btn.dataset.switchBooth;
                lastRenderedModalKey = '';
                renderBoothModal();
            });
        });
        document.querySelectorAll('#artistFilterBar [data-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                artistFilter = btn.dataset.filter;
                document.querySelectorAll('#artistFilterBar [data-filter]').forEach((b) => b.classList.toggle('is-active', b.dataset.filter === artistFilter));
                renderBoothModal();
            });
        });
        $('artistSearchInput').addEventListener('input', (e) => {
            artistSearch = e.target.value || '';
            renderBoothModal();
        });

        // 全頁事件委派 (零吞點擊)
        document.addEventListener('click', (e) => {
            const openBooth = e.target.closest('[data-open-booth]');
            if (openBooth) { openBoothModal(openBooth.dataset.openBooth); return; }

            const restock = e.target.closest('[data-restock-id]');
            if (restock && STORE.getState().viewMode === 'organizer') {
                STORE.restockProduct(restock.dataset.restockId, 15);
                return;
            }

            const wInc = e.target.closest('[data-wish-inc]');
            if (wInc) { STORE.updateWishlist(wInc.dataset.wishInc, 1); return; }

            const wDec = e.target.closest('[data-wish-dec]');
            if (wDec) { STORE.updateWishlist(wDec.dataset.wishDec, -1); return; }

            const qSell = e.target.closest('[data-qpos-sell]');
            if (qSell && STORE.getState().viewMode === 'organizer') {
                STORE.checkoutOrder(qposBooth, [{ id: qSell.dataset.qposSell, qty: 1 }], '頁內迷你 POS');
                return;
            }

            if (e.target.closest('#clearWishlistBtn')) { STORE.clearWishlist(); return; }
            if (e.target.closest('#closeWishBtn')) { closeAllModals(); return; }
            if (e.target.closest('[data-close-modal]')) { closeAllModals(); return; }
        });

        $('openWishlistBtn').addEventListener('click', openWishlistModal);
        $('fanBagFab').addEventListener('click', openWishlistModal);
        $('stickyOpenBagBtn').addEventListener('click', openWishlistModal);

        $('quickPosFab').addEventListener('click', () => {
            $('quickPosDrawer').classList.toggle('is-open');
            renderQuickPos();
        });
        $('qposCloseBtn').addEventListener('click', () => $('quickPosDrawer').classList.remove('is-open'));
        document.querySelectorAll('.qpos-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                qposBooth = btn.dataset.qposBooth;
                renderQuickPos();
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeAllModals();
        });

        // 支援 URL 參數直達特定舞台/攤位
        const params = new URLSearchParams(global.location.search || '');
        const stageParam = params.get('stage');
        if (stageParam && scene) {
            scene.flyTo(stageParam);
            previewNodeId = stageParam;
        }

        STORE.subscribe(renderAll);
        STORE.onSale(pushSaleToast);
        renderAll();
    });
})(window);
