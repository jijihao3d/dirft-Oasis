/* ==========================================================================
   游離綠洲 DIRFT OASIS — live.html 現場數位孿生互動控制器 (js/twin-ui.js)
   紅隊審查強化版：
   - ?stage= 白名單校驗 + selectCameraPreset() 統一同步鏡頭、按鈕與預覽卡
   - 雙軌時間軸解耦手機橫向滑動與單擊跳轉，補齊 pointercancel，純百分比 CSS Playhead
   - 周邊 Modal 局部刷新即時同步「演出中 / 即將登場 X 分」徽章、完售清單移除鈕與暫停營業鎖定
   - 支援「周邊目錄 -> 採購清單 -> 返回繼續挑選」雙向動線、焦點歸還與 Escape 關閉抽屜
   - 舞台預覽卡與舞台看板直通「入手該團周邊 →」一鍵開攤篩選
   ========================================================================== */
(function (global) {
    'use strict';

    const DATA = global.DriftOasisData;
    const STORE = global.DriftOasisStore;
    const VALID_CAMS = ['overview', 'growth', 'voyage', 'official', 'artist'];

    let scene = null;
    let activeModalBooth = 'official';
    let artistFilter = 'all';
    let artistSearch = '';
    let lastRenderedModalKey = '';
    let lastCardsHtml = '';
    let lastPreviewHtml = '';
    let lastQposHtml = '';
    let qposBooth = 'official';
    let previewNodeId = null;
    let returnToBoothFromWish = false;
    let lastModalTrigger = null;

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

    function selectCameraPreset(camId, shouldFly) {
        const safeCam = VALID_CAMS.indexOf(camId) !== -1 ? camId : 'overview';
        document.querySelectorAll('.cam-btn').forEach((b) => {
            const act = b.dataset.cam === safeCam;
            b.classList.toggle('is-active', act);
            b.setAttribute('aria-pressed', String(act));
        });
        previewNodeId = safeCam === 'overview' ? null : safeCam;
        if (shouldFly !== false && scene) {
            scene.flyTo(safeCam);
        }
        renderNodePreview();
    }

    /* ── 1. 類比唱盤時間軸與五態廣播 ── */
    function renderClockPanel() {
        const st = STORE.getState();
        const { day, minutes, playing, speed } = st.clock;

        const d1 = $('dayTab1');
        const d2 = $('dayTab2');
        d1.classList.toggle('is-active', day === 1);
        d2.classList.toggle('is-active', day === 2);
        d1.setAttribute('aria-pressed', String(day === 1));
        d2.setAttribute('aria-pressed', String(day === 2));

        $('clockTimeVal').textContent = STORE.formatTime(minutes);
        const moodEl = $('clockMoodTag');
        moodEl.textContent = STORE.getMoodLabel(minutes);
        moodEl.classList.toggle('mood-tag--dusk', minutes >= 17 * 60 && minutes < 19 * 60 + 30);
        moodEl.classList.toggle('mood-tag--night', minutes >= 19 * 60 + 30);

        const slider = $('clockSlider');
        if (slider && Number(slider.value) !== Math.round(minutes)) {
            slider.value = String(Math.round(minutes));
        }

        const playBtn = $('clockPlayBtn');
        playBtn.classList.toggle('is-playing', playing);
        playBtn.setAttribute('aria-pressed', String(playing));
        playBtn.textContent = playing ? '⏸ 暫停流動' : '▶ 時間流動';
        $('clockSpeedBtn').textContent = speed + '×';

        const minB = DATA.CLOCK_BOUNDS.min;
        const maxB = DATA.CLOCK_BOUNDS.max;
        const span = maxB - minB;
        const ratio = Math.max(0, Math.min(1, (minutes - minB) / span));

        // 純 CSS 百分比定位（左側 56px 舞台名 + 8px gap = 64px），零強制重排且視窗縮放永遠精準對齊
        const head = $('scrubberPlayhead');
        if (head) {
            head.style.left = 'calc(64px + (100% - 64px) * ' + ratio.toFixed(5) + ')';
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
                            'title="' + STORE.formatTime(s.start) + '–' + STORE.formatTime(s.end) + ' ' + escapeHtml(s.band) + '" ' +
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
            track.querySelectorAll('.scrubber-slot').forEach((btn) => {
                const stMin = Number(btn.dataset.start);
                const endMin = Number(btn.dataset.end);
                btn.classList.toggle('is-now', minutes >= stMin && minutes < endMin);
            });
        };

        renderTrack('growth', 'trackGrowth');
        renderTrack('voyage', 'trackVoyage');
    }

    /* ── 2. 兩段式地標聚焦預覽卡 (使用頂層事件委派避免 900ms 吞點擊) ── */
    function renderNodePreview() {
        const card = $('nodePreviewCard');
        if (!card) return;
        if (!previewNodeId || (!DATA.STAGES[previewNodeId] && !DATA.BOOTHS[previewNodeId])) {
            card.classList.remove('is-open');
            lastPreviewHtml = '';
            return;
        }
        const st = STORE.getState();
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        let html = '';

        if (DATA.STAGES[previewNodeId]) {
            const sd = info[previewNodeId];
            const targetBand = sd.currentSet ? sd.currentSet.band : (sd.nextSet ? sd.nextSet.band : '');
            html =
                '<div style="min-width:0;flex:1">' +
                '<div class="mono-num" style="font-size:1.1rem;color:' + sd.stage.color + '">' + escapeHtml(sd.stage.name) + ' · ' + escapeHtml(sd.phaseLabel) + '</div>' +
                '<strong style="font-size:1.65rem;display:block">' + escapeHtml(sd.currentSet ? sd.currentSet.band : (sd.nextSet ? '下一場：' + sd.nextSet.band + ' (' + STORE.formatTime(sd.nextSet.start) + ')' : '今日演出已落幕')) + '</strong>' +
                '</div>' +
                (targetBand ? '<button type="button" class="brass-btn brass-btn--hot" data-open-band-merch="' + escapeHtml(targetBand) + '">入手該團周邊 →</button>' : '') +
                '<button type="button" class="brass-btn" data-dismiss-preview aria-label="關閉預覽卡">×</button>';
        } else {
            const bMeta = DATA.BOOTHS[previewNodeId];
            const q = STORE.getBoothQueue(previewNodeId);
            const sum = STORE.getBoothSummary(previewNodeId);
            html =
                '<div style="min-width:0;flex:1">' +
                '<div class="mono-num" style="font-size:1.1rem;color:' + bMeta.accent + '">' + escapeHtml(bMeta.fullName) + '</div>' +
                '<strong class="mono-num" style="font-size:1.38rem;display:block">' + (q.status === 'closed' ? '暫停營業中' : '排隊 ' + q.peopleCount + ' 人（約 ' + q.waitMinutes + ' 分）') + ' · 充足 ' + sum.plenty + ' / 少量 ' + sum.low + ' / 完售 ' + sum.soldout + '</strong>' +
                '</div>' +
                '<button type="button" class="brass-btn brass-btn--hot" data-open-booth="' + previewNodeId + '">瀏覽周邊目錄 →</button>' +
                '<button type="button" class="brass-btn" data-dismiss-preview aria-label="關閉預覽卡">×</button>';
        }

        if (lastPreviewHtml !== html) {
            card.innerHTML = html;
            lastPreviewHtml = html;
        }
        card.classList.add('is-open');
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
            const badgeHtml = '<span class="status-pill ' + pillCls + '" style="' + (pillCls ? '' : 'background:rgba(255,255,255,0.06);color:#B0BDB4') + '">' +
                (sd.phase === 'live' ? '<span class="pulse-dot"></span>' : '') + escapeHtml(sd.phaseLabel) + '</span>';

            const waitMins = nxt ? Math.max(1, Math.round(nxt.start - st.clock.minutes)) : 0;
            const waveBars = '<i></i>'.repeat(12);
            const bodyHtml = cur
                ? '<div class="stage-card-body">' +
                  '<div class="stage-thumb-frame"><img src="' + cur.image + '" alt="' + escapeHtml(cur.band) + '" class="stage-thumb"></div>' +
                  '<div style="min-width:0"><div class="stage-band-name">' + escapeHtml(cur.band) + '</div>' +
                  '<div class="stage-meta">' + STORE.formatTime(cur.start) + '–' + STORE.formatTime(cur.end) + ' · ' + escapeHtml(cur.genre) + '</div></div>' +
                  '</div>' +
                  '<div class="vu-track"><div class="vu-fill vu-fill--' + cls + '" style="width:' + sd.progressPct.toFixed(1) + '%"></div></div>' +
                  '<button type="button" class="booth-open-btn" style="padding:0.78rem;font-size:1.15rem" data-open-band-merch="' + escapeHtml(cur.band) + '">查看「' + escapeHtml(cur.band) + '」周邊 →</button>'
                : '<div class="stage-card-body"><div><div class="stage-band-name" style="font-size:1.85rem;color:#C8D3CA">' + escapeHtml(sd.phaseLabel) + '</div>' +
                  '<div class="stage-meta">' + escapeHtml(sd.stage.motif) + '</div></div></div>' +
                  '<div class="standby-meter"><div class="standby-wave" aria-hidden="true">' + waveBars + '</div>' +
                  (nxt ? '<span class="standby-countdown">調音待機中 · 距下一場開演約 ' + waitMins + ' 分</span>' : '<span class="standby-countdown" style="color:#B0BDB4">當日演出皆已落幕</span>') +
                  '</div>';

            const nextHtml = nxt
                ? '<div class="stage-next-line">下一場 · <strong style="color:#F4F0E6">' + escapeHtml(nxt.band) + '</strong> (' + STORE.formatTime(nxt.start) + ')</div>'
                : '<div class="stage-next-line">當日壓軸結束 · 可切至 ' + (st.clock.day === 1 ? 'SIDE B' : 'SIDE A') + '</div>';

            return '<article class="twin-card twin-card--' + cls + '"><div><div class="card-eyebrow-row"><span class="card-label">' + sd.stage.name + '</span>' + badgeHtml + '</div><div style="margin-top:1.3rem;display:flex;flex-direction:column;gap:1.1rem">' + bodyHtml + '</div></div>' + nextHtml + '</article>';
        };

        const qBadge = (code) => code === 'busy' || code === 'restocking' ? 'status-pill--low' : code === 'closed' ? 'status-pill--soldout' : code === 'moderate' ? 'status-pill--live' : 'status-pill--plenty';
        const liveArr = Array.from(info.activeBands);

        const nextHtml =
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
            '<div style="font-size:1.22rem;color:' + (liveArr.length ? '#FFA278' : '#B0BDB4') + '">' + (liveArr.length ? '● 演出熱賣：' + escapeHtml(liveArr.join('、')) : '17 組參演樂團周邊寄售中') + '</div>' +
            '<div class="booth-stock-chips"><span class="mini-stock-chip" style="color:#9DE0C1">充足 ' + artSum.plenty + '</span><span class="mini-stock-chip" style="color:#F5BA72">少量 ' + artSum.low + '</span><span class="mini-stock-chip" style="color:#F08B7A">完售 ' + artSum.soldout + '</span></div>' +
            '</div><button type="button" class="booth-open-btn booth-open-btn--artist" data-open-booth="artist">進入聲波拱廊 →</button></article>';

        if (lastCardsHtml !== nextHtml) {
            container.innerHTML = nextHtml;
            lastCardsHtml = nextHtml;
        }
    }

    /* ── 4. 主辦戰情面板 ── */
    function renderOrganizerPanel() {
        const st = STORE.getState();
        const isOrg = st.viewMode === 'organizer';
        document.body.dataset.role = st.viewMode;
        const fanBtn = $('viewFanBtn');
        const orgBtn = $('viewOrgBtn');
        fanBtn.classList.toggle('is-active', !isOrg);
        orgBtn.classList.toggle('is-active', isOrg);
        fanBtn.setAttribute('aria-selected', String(!isOrg));
        orgBtn.setAttribute('aria-selected', String(isOrg));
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
        const restockHtml = alerts.length === 0
            ? '<div style="padding:1rem;color:#9DE0C1;font-size:1.3rem">目前全場庫存皆為「充足」狀態。</div>'
            : alerts.map(({ p, s }) =>
                '<div class="org-restock-row"><div><span class="status-pill status-pill--' + s.code + '" style="margin-right:0.7rem">' + s.label + '</span>' +
                '<strong>' + escapeHtml(p.shortName || p.name) + '</strong> <span class="mono-num" style="color:#B0BDB4">餘 ' + s.stock + '</span></div>' +
                '<button type="button" class="org-restock-btn" data-restock-id="' + p.id + '">+15 補貨</button></div>'
            ).join('');
        if (restockEl.dataset.lastHtml !== restockHtml) {
            restockEl.innerHTML = restockHtml;
            restockEl.dataset.lastHtml = restockHtml;
        }

        $('orgTxFeed').innerHTML = st.transactions.slice(0, 12).map((tx) =>
            '<div class="tx-item ' + (tx.booth === 'artist' ? 'tx-item--artist' : '') + '"><div>' +
            '<div class="tx-meta">' + escapeHtml(tx.id) + ' · D' + tx.day + ' ' + STORE.formatTime(tx.minutes) + ' · ' + escapeHtml(tx.source) + '</div>' +
            '<div>' + tx.items.map((it) => escapeHtml(it.name) + ' ×' + it.qty).join('、') + '</div></div>' +
            '<div class="tx-amt">' + STORE.formatCurrency(tx.total) + '</div></div>'
        ).join('');
    }

    /* ── 5. 統一雙攤周邊 Modal (局部零閃爍更新 + 即時刷新「即將登場 X 分」與歇業鎖定) ── */
    function renderBoothModal() {
        const modal = $('boothModal');
        if (!modal || !modal.classList.contains('is-open')) return;

        const st = STORE.getState();
        const isOrg = st.viewMode === 'organizer';
        const isArtist = activeModalBooth === 'artist';
        const info = STORE.getStageStatus(st.clock.day, st.clock.minutes);
        const q = STORE.getBoothQueue(activeModalBooth);
        const boothClosed = q.status === 'closed';
        const sum = STORE.getBoothSummary(activeModalBooth);
        const totals = STORE.getWishlistTotals();

        $('boothModalDialog').classList.toggle('twin-modal-dialog--artist', isArtist);
        $('boothModalTitle').textContent = isArtist ? '聲波拱廊 · 樂團周邊攤' : '游離溫室 · 官方周邊攤';
        document.querySelectorAll('[data-switch-booth]').forEach((b) => {
            const act = b.dataset.switchBooth === activeModalBooth;
            b.classList.toggle('is-active', act);
            b.setAttribute('aria-selected', String(act));
        });

        const statusDot = boothClosed
            ? '<span class="status-pill status-pill--soldout">已暫停營業</span>'
            : (q.status === 'restocking' ? '<span class="status-pill status-pill--low">補貨管制中</span>' : '<span class="status-pill status-pill--plenty"><span class="pulse-dot"></span>POS 即時連線</span>');
        $('boothModalSub').innerHTML = statusDot +
            '<span>排隊 <strong style="color:#F4F0E6">' + q.peopleCount + ' 人</strong>（約 ' + q.waitMinutes + ' 分）</span>' +
            '<span>充足 ' + sum.plenty + ' · 少量 ' + sum.low + ' · 完售 ' + sum.soldout + '</span>';

        const alertEl = $('boothStatusAlert');
        if (boothClosed) {
            alertEl.style.display = 'block';
            alertEl.textContent = '⚠ 主辦單位目前已暫停此攤位收銀，以下僅供瀏覽商品目錄（暫停新增採購清單）。';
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

        $('stickyBagSummary').textContent = totals.count + ' 件 · ' + STORE.formatCurrency(totals.total) + (totals.hasShortage ? '（含缺貨異動）' : '');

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

        // 結構 Key 只取決於商品排序列表；所有動態徽章、庫存、按鈕都在下方局部迴圈即時刷新
        const structKey = activeModalBooth + '|' + artistFilter + '|' + artistSearch.trim().toLowerCase() + '|' + items.map((x) => x.p.id).join(',');
        const grid = $('boothMerchGrid');

        if (lastRenderedModalKey !== structKey) {
            lastRenderedModalKey = structKey;
            if (items.length === 0) {
                grid.innerHTML = '<div style="grid-column:1/-1;padding:3rem;text-align:center;color:#B0BDB4;font-size:1.5rem">沒有符合條件的商品。</div>';
                return;
            }
            grid.innerHTML = items.map(({ p, schedules, stockStatus }) => {
                const schedText = schedules.map((s) => 'D' + s.day + ' ' + STORE.formatTime(s.start) + ' ' + DATA.STAGES[s.stage].name).join(' / ');
                return (
                    '<article class="merch-card" data-merch-id="' + p.id + '">' +
                    '<div class="merch-img-wrap">' +
                    '<img src="' + p.image + '" alt="' + escapeHtml(p.name) + '" class="merch-img" loading="lazy">' +
                    '<div class="merch-badges-top"><span class="js-live-badge"></span><span class="status-pill js-stock-pill status-pill--' + stockStatus.code + '"></span></div>' +
                    (isArtist ? '<div class="merch-band-avatar"><span class="merch-avatar-crop"><img src="' + p.bandImage + '" alt="' + escapeHtml(p.band) + '"></span><span>' + escapeHtml(p.band) + '</span></div>' : '') +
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

        // 局部刷新每張卡片的演出倒數徽章、庫存與按鈕狀態（零閃爍、零凍結）
        items.forEach(({ p, isLive, liveStage, upInfo, stockStatus }) => {
            const card = grid.querySelector('[data-merch-id="' + p.id + '"]');
            if (!card) return;
            card.classList.toggle('is-live-band', Boolean(isLive));
            card.classList.toggle('is-soldout', stockStatus.code === 'soldout');

            const liveEl = card.querySelector('.js-live-badge');
            if (liveEl) {
                const badgeHtml = isLive && liveStage
                    ? '<span class="status-pill status-pill--live"><span class="pulse-dot"></span>演出中 · ' + escapeHtml(liveStage.name) + '</span>'
                    : (upInfo ? '<span class="status-pill status-pill--growth-live">即將登場 ' + upInfo.minutesToNext + ' 分</span>' : '');
                if (liveEl.dataset.lastHtml !== badgeHtml) {
                    liveEl.innerHTML = badgeHtml;
                    liveEl.dataset.lastHtml = badgeHtml;
                }
            }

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
                let ctrlBtn = '';
                if (stockStatus.code === 'soldout') {
                    ctrlBtn = wishQty > 0
                        ? '<button type="button" class="btn-add-wish" data-wish-remove="' + p.id + '">完售 · 移除(' + wishQty + ')</button>'
                        : '<button type="button" class="btn-add-wish" disabled>已完售</button>';
                } else if (wishQty > 0) {
                    const incDisabled = boothClosed || wishQty >= stockStatus.stock;
                    ctrlBtn =
                        '<div class="inline-qty">' +
                        '<button type="button" data-wish-dec="' + p.id + '" aria-label="減少數量">−</button>' +
                        '<span>' + wishQty + '</span>' +
                        '<button type="button" data-wish-inc="' + p.id + '" aria-label="增加數量"' + (incDisabled ? ' disabled' : '') + '>+</button>' +
                        '</div>';
                } else {
                    ctrlBtn = '<button type="button" class="btn-add-wish" data-wish-inc="' + p.id + '"' + (boothClosed ? ' disabled' : '') + '>' + (boothClosed ? '暫停中' : '+ 清單') + '</button>';
                }
                const nextActHtml = restockBtn + ctrlBtn;
                if (act.dataset.lastHtml !== nextActHtml) {
                    act.innerHTML = nextActHtml;
                    act.dataset.lastHtml = nextActHtml;
                }
            }
        });
    }

    function openBoothModal(boothId, presetSearch) {
        if (!$('boothModal').classList.contains('is-open') && !$('wishlistModal').classList.contains('is-open')) {
            lastModalTrigger = document.activeElement;
        }
        returnToBoothFromWish = false;
        document.querySelectorAll('.twin-modal.is-open').forEach((m) => m.classList.remove('is-open'));
        activeModalBooth = boothId === 'artist' ? 'artist' : 'official';
        if (typeof presetSearch === 'string') {
            artistFilter = 'all';
            artistSearch = presetSearch;
            const inp = $('artistSearchInput');
            if (inp) inp.value = presetSearch;
            document.querySelectorAll('#artistFilterBar [data-filter]').forEach((b) => b.classList.toggle('is-active', b.dataset.filter === 'all'));
        }
        lastRenderedModalKey = '';
        const modal = $('boothModal');
        modal.classList.add('is-open');
        const body = $('boothModalBody');
        if (body) body.scrollTop = 0;
        document.body.style.overflow = 'hidden';
        renderBoothModal();
        const closeBtn = modal.querySelector('.modal-close');
        if (closeBtn) setTimeout(() => closeBtn.focus(), 20);
    }

    function openWishlistModal(fromBooth) {
        const wasBoothOpen = fromBooth === true || $('boothModal').classList.contains('is-open');
        if (!wasBoothOpen && !$('wishlistModal').classList.contains('is-open')) {
            lastModalTrigger = document.activeElement;
        }
        returnToBoothFromWish = wasBoothOpen;
        document.querySelectorAll('.twin-modal.is-open').forEach((m) => m.classList.remove('is-open'));
        const modal = $('wishlistModal');
        modal.classList.add('is-open');
        document.body.style.overflow = 'hidden';
        renderWishlistModal();
        const closeBtn = modal.querySelector('.modal-close');
        if (closeBtn) setTimeout(() => closeBtn.focus(), 20);
    }

    function closeAllModals(restoreBoothIfApplicable) {
        const wasWishOpen = $('wishlistModal').classList.contains('is-open');
        document.querySelectorAll('.twin-modal.is-open').forEach((m) => m.classList.remove('is-open'));
        if (restoreBoothIfApplicable && wasWishOpen && returnToBoothFromWish) {
            returnToBoothFromWish = false;
            openBoothModal(activeModalBooth);
            return;
        }
        returnToBoothFromWish = false;
        document.body.style.overflow = '';
        if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
            lastModalTrigger.focus();
            lastModalTrigger = null;
        }
    }

    function renderWishlistUi() {
        const totals = STORE.getWishlistTotals();
        $('wishlistCountBadge').textContent = String(totals.count);
        const fab = $('fanBagFab');
        if (fab) {
            fab.classList.toggle('is-visible', totals.rawCount > 0);
            $('fanBagFabText').textContent = totals.count + ' 件';
        }
        renderWishlistModal();
    }

    function renderWishlistModal() {
        const modal = $('wishlistModal');
        if (!modal || !modal.classList.contains('is-open')) return;
        const body = $('wishlistBody');
        const totals = STORE.getWishlistTotals();
        const backBtnHtml = returnToBoothFromWish
            ? '<button type="button" class="brass-btn" id="backToBoothBtn">← 返回繼續挑選</button>'
            : '';

        if (totals.items.length === 0) {
            body.innerHTML =
                '<div style="padding:3rem 1rem;text-align:center;color:#B0BDB4;font-size:1.4rem">尚未加入任何周邊。前往「游離溫室」或「聲波拱廊」挑選吧！</div>' +
                (backBtnHtml ? '<div style="display:flex;justify-content:flex-end">' + backBtnHtml + '</div>' : '');
            return;
        }

        const shortageBanner = totals.hasShortage
            ? '<div style="margin-bottom:1.2rem;padding:0.9rem 1.2rem;background:rgba(226,155,75,0.18);border:1px solid rgba(226,155,75,0.55);color:#FFE2B8;font-size:1.22rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">' +
              '<span>⚠ 部分商品現場已售完或庫存減少，預算已自動依可購數量試算。</span>' +
              '<button type="button" class="brass-btn" id="pruneWishBtn" style="padding:0.4rem 0.9rem;font-size:1.1rem">一鍵對齊庫存</button></div>'
            : '';

        body.innerHTML =
            shortageBanner +
            totals.items.map(({ product, qty, availQty, shortage, stockStatus }) => {
                const boothClosed = STORE.getState().booths[product.booth].status === 'closed';
                return (
                    '<div class="wish-row"><div style="min-width:0;flex:1"><strong style="color:#F4F0E6">' + escapeHtml(product.name) + '</strong>' +
                    '<div class="mono-num" style="font-size:1.15rem;color:' + (shortage > 0 ? '#F5BA72' : '#B0BDB4') + ';margin-top:0.3rem">' + STORE.formatCurrency(product.price) +
                    ' · ' + stockStatus.label + (shortage > 0 ? '（可購 ' + availQty + ' / 原選 ' + qty + '）' : '') + '</div></div>' +
                    '<div class="qty-ctrl"><button type="button" class="qty-btn" data-wish-dec="' + product.id + '" aria-label="減少數量">−</button>' +
                    '<span class="mono-num">' + qty + '</span>' +
                    '<button type="button" class="qty-btn" data-wish-inc="' + product.id + '" aria-label="增加數量"' + (boothClosed || qty >= stockStatus.stock ? ' disabled' : '') + '>+</button></div></div>'
                );
            }).join('') +
            '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:2rem;font-size:1.45rem;gap:1rem;flex-wrap:wrap">' +
            '<span style="color:#B0BDB4">現場可購預算（共 ' + totals.count + ' 件）</span>' +
            '<strong class="mono-num" style="font-size:2.4rem;color:#C8A97E">' + STORE.formatCurrency(totals.total) + '</strong></div>' +
            '<div style="display:flex;justify-content:flex-end;gap:0.9rem;margin-top:2rem;flex-wrap:wrap">' +
            backBtnHtml +
            '<button type="button" class="brass-btn" id="clearWishlistBtn">清空清單</button>' +
            '<button type="button" class="brass-btn brass-btn--hot" id="closeWishBtn">完成確認</button></div>';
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

        const list = STORE.getProductsByBooth(qposBooth);
        const nextHtml = list.map((p) => {
            const s = STORE.getStockStatus(p.id);
            const isLive = p.band && info.activeBands.has(p.band);
            return (
                '<div class="qpos-item" style="' + (isLive ? 'border-color:rgba(244,93,28,0.7)' : '') + '">' +
                '<div style="min-width:0"><div class="qpos-item-name">' + (isLive ? '● ' : '') + escapeHtml(p.shortName || p.name) + '</div>' +
                '<div class="qpos-item-meta">' + STORE.formatCurrency(p.price) + ' · ' + s.label + '（餘 ' + s.stock + '）</div></div>' +
                (s.code === 'soldout'
                    ? '<button type="button" class="org-restock-btn" data-restock-id="' + p.id + '">補貨</button>'
                    : '<button type="button" class="qpos-sell-btn" data-qpos-sell="' + p.id + '"' + (boothClosed ? ' disabled' : '') + '>' + (boothClosed ? '歇業中' : '賣出 1') + '</button>') +
                '</div>'
            );
        }).join('');

        if (lastQposHtml !== nextHtml) {
            $('qposList').innerHTML = nextHtml;
            lastQposHtml = nextHtml;
        }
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
            simBtn.setAttribute('aria-pressed', String(Boolean(on)));
            simBtn.textContent = on ? '● 自動買氣模擬中' : '○ 啟動自動買氣模擬';
        }
    }

    /* ── 初始化與事件委派 ── */
    document.addEventListener('DOMContentLoaded', () => {
        STORE.initTimers('live');

        scene = global.DriftOasisScene.createScene({
            container: $('oasisViewport'),
            canvas: $('oasisCanvas'),
            pinsLayer: $('oasisPinsLayer'),
            onNodeSelect: (nodeId) => {
                selectCameraPreset(nodeId, false);
            },
            onCanvasDismiss: () => {
                previewNodeId = null;
                renderNodePreview();
            }
        });

        $('viewFanBtn').addEventListener('click', () => STORE.setViewMode('fan'));
        $('viewOrgBtn').addEventListener('click', () => STORE.setViewMode('organizer'));

        $('dayTab1').addEventListener('click', () => STORE.setClock({ day: 1 }));
        $('dayTab2').addEventListener('click', () => STORE.setClock({ day: 2 }));
        $('clockSlider').addEventListener('input', (e) => STORE.setClock({ minutes: Number(e.target.value), playing: false }));
        $('clockPlayBtn').addEventListener('click', () => STORE.setClock({ playing: !STORE.getState().clock.playing }));
        $('clockSpeedBtn').addEventListener('click', () => STORE.setClock({ speed: STORE.getState().clock.speed === 1 ? 3 : 1 }));
        document.querySelectorAll('[data-preset-min]').forEach((btn) => {
            btn.addEventListener('click', () => STORE.setClock({ minutes: Number(btn.dataset.presetMin), playing: false }));
        });

        // 雙軌時間軸：解耦「觸控橫滑瀏覽」與「明確單擊 (<6px) / 桌機滑鼠拖曳」
        const tracksWrap = $('scrubberTracksWrap');
        let scrubbing = false;
        let trackDownX = 0;
        let trackDownY = 0;
        let trackMoved = false;

        const scrubFromPointer = (clientX) => {
            const lane = $('trackGrowth');
            if (!lane) return;
            const rect = lane.getBoundingClientRect();
            if (rect.width <= 0) return;
            const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            const min = DATA.CLOCK_BOUNDS.min + ratio * (DATA.CLOCK_BOUNDS.max - DATA.CLOCK_BOUNDS.min);
            STORE.setClock({ minutes: Math.round(min), playing: false });
        };

        tracksWrap.addEventListener('pointerdown', (e) => {
            trackDownX = e.clientX;
            trackDownY = e.clientY;
            trackMoved = false;
            // 觸控裝置保留原生橫向捲動看晚間場次；滑鼠在軌道背景才進入連續拖曳
            if (e.pointerType === 'mouse' && !e.target.closest('[data-jump-min]')) {
                scrubbing = true;
                scrubFromPointer(e.clientX);
            }
        });

        global.addEventListener('pointermove', (e) => {
            if (Math.hypot(e.clientX - trackDownX, e.clientY - trackDownY) > 6) {
                trackMoved = true;
            }
            if (scrubbing) scrubFromPointer(e.clientX);
        });

        const stopScrubbing = () => { scrubbing = false; };
        global.addEventListener('pointerup', stopScrubbing);
        global.addEventListener('pointercancel', stopScrubbing);
        global.addEventListener('blur', stopScrubbing);

        tracksWrap.addEventListener('click', (e) => {
            if (trackMoved) return;
            const slot = e.target.closest('[data-jump-min]');
            if (slot) {
                STORE.setClock({ minutes: Number(slot.dataset.jumpMin), playing: false });
                $('scrubberHoverTip').textContent = STORE.formatTime(Number(slot.dataset.start)) + '–' + STORE.formatTime(Number(slot.dataset.end)) + ' · ' + slot.dataset.band + '（' + slot.dataset.genre + '）';
                return;
            }
            if (!e.target.closest('.scrubber-stage-label')) {
                scrubFromPointer(e.clientX);
            }
        });

        tracksWrap.addEventListener('mouseover', (e) => {
            const slot = e.target.closest('.scrubber-slot');
            if (slot) {
                $('scrubberHoverTip').textContent = STORE.formatTime(Number(slot.dataset.start)) + '–' + STORE.formatTime(Number(slot.dataset.end)) + ' · ' + slot.dataset.band + '（' + slot.dataset.genre + '）';
            }
        });

        // 鏡頭快捷與縮放
        document.querySelectorAll('.cam-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                selectCameraPreset(btn.dataset.cam, true);
            });
        });
        $('zoomInBtn').addEventListener('click', () => scene && scene.zoomBy(0.22));
        $('zoomOutBtn').addEventListener('click', () => scene && scene.zoomBy(-0.22));
        $('zoomResetBtn').addEventListener('click', () => {
            selectCameraPreset('overview', true);
        });

        // 主辦沙盒控制（含重置確認防呆）
        $('autoSimBtn').addEventListener('click', () => STORE.setAutoSim(!STORE.getState().autoSim));
        $('resetSimBtn').addEventListener('click', () => {
            if (global.confirm('確定要將全場庫存、時鐘與 POS 交易紀錄重置回初始狀態嗎？')) {
                STORE.resetAllData();
            }
        });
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
                const body = $('boothModalBody');
                if (body) body.scrollTop = 0;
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

        // 防止頁內迷你 POS 賣出與一鍵補貨手抖連點重複扣庫存／重複加庫存
        const actionCooldowns = Object.create(null);
        const canTriggerAction = (actionKey, cooldownMs) => {
            const now = Date.now();
            if (now - (actionCooldowns[actionKey] || 0) < (cooldownMs || 350)) return false;
            actionCooldowns[actionKey] = now;
            return true;
        };

        // 全頁事件委派
        document.addEventListener('click', (e) => {
            const openBooth = e.target.closest('[data-open-booth]');
            if (openBooth) { openBoothModal(openBooth.dataset.openBooth); return; }

            const openBandMerch = e.target.closest('[data-open-band-merch]');
            if (openBandMerch) {
                openBoothModal('artist', openBandMerch.dataset.openBandMerch || '');
                return;
            }

            if (e.target.closest('[data-dismiss-preview]')) {
                previewNodeId = null;
                renderNodePreview();
                return;
            }

            const restock = e.target.closest('[data-restock-id]');
            if (restock && STORE.getState().viewMode === 'organizer') {
                const pid = restock.dataset.restockId;
                if (!canTriggerAction('restock:' + pid, 350)) return;
                STORE.restockProduct(pid, 15, 'ui_restock_' + pid + '_' + Date.now());
                return;
            }

            const wInc = e.target.closest('[data-wish-inc]');
            if (wInc) { STORE.updateWishlist(wInc.dataset.wishInc, 1); return; }

            const wDec = e.target.closest('[data-wish-dec]');
            if (wDec) { STORE.updateWishlist(wDec.dataset.wishDec, -1); return; }

            const wRem = e.target.closest('[data-wish-remove]');
            if (wRem) { STORE.updateWishlist(wRem.dataset.wishRemove, -999); return; }

            const qSell = e.target.closest('[data-qpos-sell]');
            if (qSell && STORE.getState().viewMode === 'organizer') {
                const pid = qSell.dataset.qposSell;
                if (!canTriggerAction('qpos:' + qposBooth + ':' + pid, 350)) return;
                STORE.checkoutOrder(
                    qposBooth,
                    [{ id: pid, qty: 1 }],
                    '頁內迷你 POS',
                    'ui_qpos_' + qposBooth + '_' + pid + '_' + Date.now()
                );
                return;
            }

            if (e.target.closest('#pruneWishBtn')) { STORE.pruneWishlistToStock(); return; }
            if (e.target.closest('#backToBoothBtn')) { closeAllModals(true); return; }
            if (e.target.closest('#clearWishlistBtn')) { STORE.clearWishlist(); return; }
            if (e.target.closest('#closeWishBtn')) { closeAllModals(true); return; }
            if (e.target.closest('[data-close-modal]')) { closeAllModals(true); return; }
        });

        $('openWishlistBtn').addEventListener('click', () => openWishlistModal(false));
        $('fanBagFab').addEventListener('click', () => openWishlistModal(false));
        $('stickyOpenBagBtn').addEventListener('click', () => openWishlistModal(true));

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
            if (e.key === 'Escape') {
                if ($('quickPosDrawer') && $('quickPosDrawer').classList.contains('is-open')) {
                    $('quickPosDrawer').classList.remove('is-open');
                    return;
                }
                closeAllModals(true);
            }
        });

        // 安全驗證 URL ?stage= 白名單參數，防止無效字串造成 TypeError 崩潰
        const params = new URLSearchParams(global.location.search || '');
        const stageParam = params.get('stage');
        if (stageParam && VALID_CAMS.indexOf(stageParam) !== -1) {
            selectCameraPreset(stageParam, true);
        }

        STORE.onSale((ev) => pushSaleToast(ev));
        STORE.subscribe(renderAll);
        renderAll();
    });
})(window);
