/* ==========================================================================
   游離綠洲 DIRFT OASIS — 跨頁即時狀態同步引擎 (v2 無競爭架構)
   1. 三層儲存分離：共享現場營運 (localStorage) / 樂迷清單 (localStorage 獨立鍵) / 視角模式 (sessionStorage)
   2. 單一 Leader 計時器租約 (Live 優先 > POS > Promo 被動觀察者)，根除倍速跳鐘與幽靈計時器
   3. mutationId 去重：避免 BroadcastChannel + storage 雙重觸發重繪
   4. 五態舞台時刻狀態機：pre_open / live / changeover / standby / finale
   ========================================================================== */
(function (global) {
    'use strict';

    const DATA = global.DriftOasisData;
    const STORAGE_KEY = 'drift_oasis_twin_state_v2';
    const WISHLIST_KEY = 'drift_oasis_wishlist_v2';
    const VIEWMODE_KEY = 'drift_oasis_viewmode_v2';
    const LEADER_KEY = 'drift_oasis_leader_v2';
    const CHANNEL_NAME = 'drift_oasis_twin_v2';

    const LEADER_TTL = 3500;
    const LEADER_HEARTBEAT = 1400;
    const MUTATION_TTL_MS = 5 * 60 * 1000;
    const MAX_SEEN_MUTATIONS = 500;
    const MAX_IDEMPOTENCY_RECORDS = 60;

    const listeners = new Set();
    const saleListeners = new Set();
    const seenMutations = new Map();
    const tabId = 'tab_' + Math.random().toString(36).slice(2, 9);
    let mutationSeq = 0;
    let txSeq = 0;

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            channel = new BroadcastChannel(CHANNEL_NAME);
        } catch (err) {
            channel = null;
        }
    }

    function safeStorageGet(store, key) {
        try {
            return store ? store.getItem(key) : null;
        } catch (err) {
            return null;
        }
    }

    function safeStorageSet(store, key, val) {
        try {
            if (store) store.setItem(key, val);
        } catch (err) {
            // ignore restricted storage (e.g., strict file:// mode)
        }
    }

    function safeStorageRemove(store, key) {
        try {
            if (store) store.removeItem(key);
        } catch (err) {
            // ignore
        }
    }

    function pad2(n) {
        return String(Math.floor(n)).padStart(2, '0');
    }

    function formatTime(minutes) {
        const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
        const h = Math.floor(clamped / 60);
        const m = clamped % 60;
        return pad2(h) + ':' + pad2(m);
    }

    function formatCurrency(val) {
        return 'NT$ ' + Number(val || 0).toLocaleString('zh-TW');
    }

    function getMoodLabel(minutes) {
        if (minutes < 15 * 60) return '晨光油畫';
        if (minutes < 17 * 60) return '晴空微風';
        if (minutes < 19 * 60) return '赤陶黃昏';
        if (minutes < 21 * 60) return '微光暮色';
        return '星雲銀河';
    }

    function sanitizeClock(rawClock, fallback) {
        const base = fallback || {
            day: DATA.CLOCK_BOUNDS.defaultDay,
            minutes: DATA.CLOCK_BOUNDS.defaultMinutes,
            playing: false,
            speed: 1
        };
        const c = rawClock && typeof rawClock === 'object' ? rawClock : {};
        const rawMin = Number(c.minutes);
        const safeMin = Number.isFinite(rawMin)
            ? Math.max(DATA.CLOCK_BOUNDS.min, Math.min(DATA.CLOCK_BOUNDS.max, rawMin))
            : base.minutes;
        return {
            day: c.day === 2 ? 2 : 1,
            minutes: safeMin,
            playing: Boolean(c.playing),
            speed: c.speed === 3 ? 3 : 1
        };
    }

    function buildInitialSharedState() {
        const now = Date.now();
        const inventory = {};
        DATA.INITIAL_PRODUCTS.forEach((p) => {
            inventory[p.id] = {
                stock: p.initialStock,
                sold: p.initialSold,
                maxStock: p.maxStock,
                lowThreshold: p.lowThreshold
            };
        });

        return {
            version: 2,
            updatedAt: now,
            clockUpdatedAt: 0,
            opsUpdatedAt: 0,
            clock: {
                day: DATA.CLOCK_BOUNDS.defaultDay,
                minutes: DATA.CLOCK_BOUNDS.defaultMinutes,
                playing: false,
                speed: 1
            },
            autoSim: false,
            booths: {
                official: { status: 'open', posImpulse: 4 },
                artist: { status: 'open', posImpulse: 6 }
            },
            inventory,
            transactions: DATA.INITIAL_TRANSACTIONS.slice(),
            lastSaleEvent: null,
            processedOrders: [],
            processedRestocks: []
        };
    }

    function sanitizeIdempotencyList(list) {
        if (!Array.isArray(list)) return [];
        const out = [];
        const seen = new Set();
        for (let i = 0; i < list.length && out.length < MAX_IDEMPOTENCY_RECORDS; i += 1) {
            const item = list[i];
            if (!item || typeof item !== 'object' || typeof item.key !== 'string' || !item.key) continue;
            if (seen.has(item.key)) continue;
            seen.add(item.key);
            out.push(item);
        }
        return out;
    }

    function mergeIdempotencyLists(primary, secondary) {
        return sanitizeIdempotencyList((Array.isArray(primary) ? primary : []).concat(Array.isArray(secondary) ? secondary : []));
    }

    function loadSharedState() {
        const fresh = buildInitialSharedState();
        try {
            const raw = safeStorageGet(global.localStorage, STORAGE_KEY);
            if (!raw) return fresh;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return fresh;

            const mergedInventory = Object.assign({}, fresh.inventory);
            if (parsed.inventory && typeof parsed.inventory === 'object') {
                Object.keys(fresh.inventory).forEach((id) => {
                    if (parsed.inventory[id] && Number.isFinite(Number(parsed.inventory[id].stock))) {
                        mergedInventory[id] = Object.assign({}, fresh.inventory[id], parsed.inventory[id], {
                            stock: Math.max(0, Math.floor(Number(parsed.inventory[id].stock)))
                        });
                    }
                });
            }

            const ts = Number(parsed.updatedAt) || Date.now();
            return {
                version: 2,
                updatedAt: ts,
                clockUpdatedAt: Number(parsed.clockUpdatedAt) || ts,
                opsUpdatedAt: Number(parsed.opsUpdatedAt) || ts,
                clock: sanitizeClock(parsed.clock, fresh.clock),
                autoSim: Boolean(parsed.autoSim),
                booths: {
                    official: Object.assign({}, fresh.booths.official, parsed.booths && parsed.booths.official),
                    artist: Object.assign({}, fresh.booths.artist, parsed.booths && parsed.booths.artist)
                },
                inventory: mergedInventory,
                transactions: Array.isArray(parsed.transactions) ? parsed.transactions.slice(0, 40) : fresh.transactions,
                lastSaleEvent: parsed.lastSaleEvent || null,
                processedOrders: sanitizeIdempotencyList(parsed.processedOrders),
                processedRestocks: sanitizeIdempotencyList(parsed.processedRestocks)
            };
        } catch (err) {
            return fresh;
        }
    }

    function sanitizeWishlistMap(candidate) {
        const clean = {};
        if (!candidate || typeof candidate !== 'object') return clean;
        const map = (typeof candidate.wishlist === 'object' && candidate.wishlist !== null && !Array.isArray(candidate.wishlist))
            ? candidate.wishlist
            : candidate;
        DATA.INITIAL_PRODUCTS.forEach((p) => {
            const n = Math.floor(Number(map[p.id]));
            if (Number.isFinite(n) && n > 0) {
                clean[p.id] = Math.min(20, n);
            }
        });
        return clean;
    }

    function loadWishlist() {
        try {
            const raw = safeStorageGet(global.localStorage, WISHLIST_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return sanitizeWishlistMap(parsed);
        } catch (err) {
            return {};
        }
    }

    function loadViewMode() {
        try {
            const params = new URLSearchParams(global.location && global.location.search ? global.location.search : '');
            if (params.get('mode') === 'organizer') {
                safeStorageSet(global.sessionStorage, VIEWMODE_KEY, 'organizer');
                return 'organizer';
            }
            const saved = safeStorageGet(global.sessionStorage, VIEWMODE_KEY);
            return saved === 'organizer' ? 'organizer' : 'fan';
        } catch (err) {
            return 'fan';
        }
    }

    let sharedState = loadSharedState();
    let wishlistState = loadWishlist();
    let viewModeState = loadViewMode();

    let pageRole = 'observer'; // 'observer' | 'pos' | 'live'
    let leaderTimer = null;
    let isLeader = false;
    let clockTimer = null;
    let simTimer = null;
    let decayTimer = null;
    let lifecycleBound = false;
    let lastKnownSaleId = sharedState.lastSaleEvent ? sharedState.lastSaleEvent.id : null;

    function nextMutationId() {
        mutationSeq += 1;
        const id = tabId + '_' + mutationSeq + '_' + Date.now();
        rememberMutation(id);
        return id;
    }

    function rememberMutation(id) {
        if (!id) return false;
        const now = Date.now();
        seenMutations.forEach((ts, key) => {
            if (now - ts > MUTATION_TTL_MS) {
                seenMutations.delete(key);
            }
        });
        if (seenMutations.has(id)) return true;
        seenMutations.set(id, now);
        while (seenMutations.size > MAX_SEEN_MUTATIONS) {
            const first = seenMutations.keys().next().value;
            seenMutations.delete(first);
        }
        return false;
    }

    function getCompositeState() {
        return {
            version: sharedState.version,
            updatedAt: sharedState.updatedAt,
            clock: sharedState.clock,
            autoSim: sharedState.autoSim,
            booths: sharedState.booths,
            inventory: sharedState.inventory,
            transactions: sharedState.transactions,
            lastSaleEvent: sharedState.lastSaleEvent,
            wishlist: wishlistState,
            viewMode: viewModeState
        };
    }

    function notify(meta) {
        const snapshot = getCompositeState();
        listeners.forEach((fn) => {
            try {
                fn(snapshot, meta || null);
            } catch (err) {
                // protect remaining listeners
            }
        });
        if (meta && meta.type === 'sale' && meta.event) {
            saleListeners.forEach((fn) => {
                try {
                    fn(meta.event, snapshot);
                } catch (err) {
                    // ignore
                }
            });
        }
    }

    function persistShared(meta) {
        const now = Date.now();
        const mType = meta && meta.type ? meta.type : 'sync';
        const isClockOnly = mType === 'clock';
        const isReset = mType === 'reset';

        // 防止跨分頁 Lost Update：寫入前與 localStorage 最新版本按領域 (clock vs ops) 合併
        if (!isReset) {
            const latestDisk = loadSharedState();
            if (isClockOnly) {
                sharedState.clockUpdatedAt = now;
                if ((latestDisk.opsUpdatedAt || 0) > (sharedState.opsUpdatedAt || 0)) {
                    sharedState.opsUpdatedAt = latestDisk.opsUpdatedAt;
                    sharedState.autoSim = latestDisk.autoSim;
                    sharedState.booths = latestDisk.booths;
                    sharedState.inventory = latestDisk.inventory;
                    sharedState.transactions = latestDisk.transactions;
                    sharedState.lastSaleEvent = latestDisk.lastSaleEvent;
                    sharedState.processedOrders = latestDisk.processedOrders;
                    sharedState.processedRestocks = latestDisk.processedRestocks;
                }
            } else {
                sharedState.opsUpdatedAt = now;
                sharedState.processedOrders = mergeIdempotencyLists(sharedState.processedOrders, latestDisk.processedOrders);
                sharedState.processedRestocks = mergeIdempotencyLists(sharedState.processedRestocks, latestDisk.processedRestocks);
                if ((latestDisk.clockUpdatedAt || 0) > (sharedState.clockUpdatedAt || 0)) {
                    sharedState.clockUpdatedAt = latestDisk.clockUpdatedAt;
                    sharedState.clock = latestDisk.clock;
                }
            }
        } else {
            sharedState.clockUpdatedAt = now;
            sharedState.opsUpdatedAt = now;
        }

        sharedState.updatedAt = now;
        const mutationId = nextMutationId();
        const envelope = Object.assign({}, sharedState, { mutationId });
        safeStorageSet(global.localStorage, STORAGE_KEY, JSON.stringify(envelope));
        if (channel) {
            try {
                channel.postMessage({
                    kind: 'shared',
                    sender: tabId,
                    mutationId,
                    state: envelope,
                    meta: meta || null
                });
            } catch (err) {
                // ignore
            }
        }
    }

    function persistWishlist(meta) {
        const mutationId = nextMutationId();
        const envelope = { mutationId, wishlist: wishlistState, updatedAt: Date.now() };
        safeStorageSet(global.localStorage, WISHLIST_KEY, JSON.stringify(envelope));
        if (channel) {
            try {
                channel.postMessage({
                    kind: 'wishlist',
                    sender: tabId,
                    mutationId,
                    wishlist: wishlistState,
                    meta: meta || null
                });
            } catch (err) {
                // ignore
            }
        }
    }

    function applyExternalShared(nextState, meta, mutationId) {
        if (!nextState || typeof nextState !== 'object') return;
        const mid = mutationId || nextState.mutationId;
        if (mid && rememberMutation(mid)) return;

        const fresh = buildInitialSharedState();
        const mergedInventory = Object.assign({}, fresh.inventory);
        if (nextState.inventory && typeof nextState.inventory === 'object') {
            Object.keys(fresh.inventory).forEach((id) => {
                if (nextState.inventory[id] && typeof nextState.inventory[id].stock === 'number') {
                    mergedInventory[id] = Object.assign({}, fresh.inventory[id], nextState.inventory[id]);
                }
            });
        }

        // 依領域時間戳合併，避免舊 clock 廣播倒退覆寫新訂單或舊訂單廣播倒退時鐘
        const isReset = meta && meta.type === 'reset';
        const incClockTs = Number(nextState.clockUpdatedAt) || Number(nextState.updatedAt) || 0;
        const incOpsTs = Number(nextState.opsUpdatedAt) || Number(nextState.updatedAt) || 0;
        const acceptClock = isReset || incClockTs >= (sharedState.clockUpdatedAt || 0);
        const acceptOps = isReset || incOpsTs >= (sharedState.opsUpdatedAt || 0);

        sharedState = {
            version: 2,
            updatedAt: Math.max(sharedState.updatedAt || 0, Number(nextState.updatedAt) || Date.now()),
            clockUpdatedAt: acceptClock ? incClockTs : (sharedState.clockUpdatedAt || 0),
            opsUpdatedAt: acceptOps ? incOpsTs : (sharedState.opsUpdatedAt || 0),
            clock: acceptClock ? sanitizeClock(nextState.clock, fresh.clock) : sharedState.clock,
            autoSim: acceptOps ? Boolean(nextState.autoSim) : sharedState.autoSim,
            booths: acceptOps ? {
                official: Object.assign({}, fresh.booths.official, nextState.booths && nextState.booths.official),
                artist: Object.assign({}, fresh.booths.artist, nextState.booths && nextState.booths.artist)
            } : sharedState.booths,
            inventory: acceptOps ? mergedInventory : sharedState.inventory,
            transactions: acceptOps ? (Array.isArray(nextState.transactions) ? nextState.transactions.slice(0, 40) : []) : sharedState.transactions,
            lastSaleEvent: acceptOps ? (nextState.lastSaleEvent || null) : sharedState.lastSaleEvent,
            processedOrders: acceptOps ? mergeIdempotencyLists(nextState.processedOrders, sharedState.processedOrders) : sharedState.processedOrders,
            processedRestocks: acceptOps ? mergeIdempotencyLists(nextState.processedRestocks, sharedState.processedRestocks) : sharedState.processedRestocks
        };

        // 關鍵修正：同步重設本分頁計時器，徹底根除幽靈計時器 (Zombie Timer)
        syncAllTimers();

        const nextSaleId = sharedState.lastSaleEvent ? sharedState.lastSaleEvent.id : null;
        if (meta && meta.type === 'sale' && meta.event) {
            lastKnownSaleId = meta.event.id;
            notify(meta);
        } else if (nextSaleId && nextSaleId !== lastKnownSaleId) {
            lastKnownSaleId = nextSaleId;
            notify({ type: 'sale', event: sharedState.lastSaleEvent });
        } else {
            notify(meta || { type: 'sync' });
        }
    }

    function applyExternalWishlist(nextWishlist, meta, mutationId) {
        if (mutationId && rememberMutation(mutationId)) return;
        wishlistState = sanitizeWishlistMap(nextWishlist);
        notify(meta || { type: 'wishlist' });
    }

    if (channel) {
        channel.addEventListener('message', (evt) => {
            const payload = evt.data;
            if (!payload || payload.sender === tabId) return;
            if (payload.kind === 'wishlist') {
                applyExternalWishlist(payload.wishlist, payload.meta, payload.mutationId);
            } else {
                applyExternalShared(payload.state, payload.meta, payload.mutationId);
            }
        });
    }

    global.addEventListener('storage', (evt) => {
        if (evt.key === LEADER_KEY) {
            evaluateLeadership();
            return;
        }
        if (!evt.newValue) return;
        try {
            if (evt.key === STORAGE_KEY) {
                const parsed = JSON.parse(evt.newValue);
                applyExternalShared(parsed, null, parsed.mutationId);
            } else if (evt.key === WISHLIST_KEY) {
                const parsed = JSON.parse(evt.newValue);
                applyExternalWishlist(parsed, { type: 'wishlist' }, parsed.mutationId);
            }
        } catch (err) {
            // ignore malformed JSON
        }
    });

    /* ── 單一 Leader 租約選舉 (前景可見優先 + live > pos > observer) ── */
    function rolePriority(r) {
        if (r === 'live') return 2;
        if (r === 'pos') return 1;
        return 0;
    }

    function isTabHidden() {
        return Boolean(global.document && global.document.hidden);
    }

    function readLeader() {
        try {
            const raw = safeStorageGet(global.localStorage, LEADER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (err) {
            return null;
        }
    }

    function verifyStillLeader() {
        if (!isLeader) return false;
        const cur = readLeader();
        if (!cur) return !isTabHidden();
        if (cur.tabId !== tabId && (cur.expiresAt || 0) > Date.now()) {
            isLeader = false;
            stopTimerHandles();
            return false;
        }
        return true;
    }

    function claimLeadership() {
        if (rolePriority(pageRole) === 0) {
            isLeader = false;
            return;
        }
        const now = Date.now();
        const cur = readLeader();
        const expired = !cur || (cur.expiresAt || 0) <= now;
        const iOwn = cur && cur.tabId === tabId;
        // 背景休眠分頁不得搶奪仍在有效期內的前景活躍分頁租約
        const canPreempt = !isTabHidden() && cur && (rolePriority(pageRole) > rolePriority(cur.role) || cur.hidden);

        if (expired || iOwn || canPreempt) {
            const lease = {
                tabId,
                role: pageRole,
                hidden: isTabHidden(),
                expiresAt: now + LEADER_TTL
            };
            safeStorageSet(global.localStorage, LEADER_KEY, JSON.stringify(lease));
            const verify = readLeader();
            // 若 localStorage 受限無法讀寫，僅允許前景可見分頁擔任 Leader
            isLeader = verify ? verify.tabId === tabId : !isTabHidden();
        } else {
            isLeader = false;
        }
    }

    function releaseLeadership() {
        const cur = readLeader();
        if (cur && cur.tabId === tabId) {
            safeStorageRemove(global.localStorage, LEADER_KEY);
        }
        isLeader = false;
        stopTimerHandles();
    }

    function evaluateLeadership() {
        if (rolePriority(pageRole) === 0) return;
        const prev = isLeader;
        claimLeadership();
        if (prev !== isLeader) {
            syncAllTimers();
        }
    }

    /* ── 核心計算：庫存狀態 / 五態舞台狀態機 / 排隊人數物理模型 ── */
    function getProductById(productId) {
        return DATA.INITIAL_PRODUCTS.find((p) => p.id === productId) || null;
    }

    function getProductsByBooth(boothId) {
        return DATA.INITIAL_PRODUCTS.filter((p) => p.booth === boothId);
    }

    function getStockStatus(productId) {
        const inv = sharedState.inventory[productId] || { stock: 0, sold: 0, maxStock: 1, lowThreshold: 10 };
        const max = Math.max(1, inv.maxStock);
        const ratio = Math.max(0, Math.min(1, inv.stock / max));
        if (inv.stock <= 0) {
            return {
                code: 'soldout',
                label: '完售',
                stock: 0,
                sold: inv.sold,
                maxStock: inv.maxStock,
                lowThreshold: inv.lowThreshold,
                ratio: 0
            };
        }
        if (inv.stock <= inv.lowThreshold) {
            return {
                code: 'low',
                label: '少量',
                stock: inv.stock,
                sold: inv.sold,
                maxStock: inv.maxStock,
                lowThreshold: inv.lowThreshold,
                ratio
            };
        }
        return {
            code: 'plenty',
            label: '充足',
            stock: inv.stock,
            sold: inv.sold,
            maxStock: inv.maxStock,
            lowThreshold: inv.lowThreshold,
            ratio
        };
    }

    function getStageStatus(dayOverride, minutesOverride) {
        const day = dayOverride !== undefined ? dayOverride : sharedState.clock.day;
        const minutes = minutesOverride !== undefined ? minutesOverride : sharedState.clock.minutes;
        const daySets = DATA.SCHEDULE.filter((s) => s.day === day);
        const earliestStart = daySets.reduce((acc, s) => Math.min(acc, s.start), Infinity);
        const latestEnd = daySets.reduce((acc, s) => Math.max(acc, s.end), -Infinity);

        function resolveStage(stageId) {
            const list = daySets.filter((s) => s.stage === stageId).sort((a, b) => a.start - b.start);
            const current = list.find((s) => minutes >= s.start && minutes < s.end) || null;
            const next = list.find((s) => s.start > minutes) || null;
            const last = list[list.length - 1] || null;
            const isAfterAll = !current && !next && last && minutes >= last.end;
            const isBeforeFirst = !current && next && minutes < list[0].start;
            const minutesToNext = next ? Math.max(0, Math.round(next.start - minutes)) : null;

            let progressPct = 0;
            if (current) {
                progressPct = Math.max(0, Math.min(100, ((minutes - current.start) / (current.end - current.start)) * 100));
            }

            // 五態舞台狀態機：不再用 isBeforeFirst 擋掉開演前 15 分鐘調音
            let phase = 'standby';
            if (current) {
                phase = 'live';
            } else if (isAfterAll) {
                phase = 'finale';
            } else if (minutes < earliestStart - 15) {
                phase = 'pre_open';
            } else if (minutesToNext !== null && minutesToNext <= 15) {
                phase = 'changeover';
            } else {
                phase = 'standby';
            }

            const phaseLabelMap = {
                live: '正在演出中',
                changeover: '換場調音中',
                pre_open: '開演前準備',
                standby: '舞台待機中',
                finale: '今日已落幕'
            };

            return {
                stage: DATA.STAGES[stageId],
                currentSet: current,
                nextSet: next,
                progressPct,
                phase,
                phaseLabel: phaseLabelMap[phase],
                isChangeover: phase === 'changeover',
                isBeforeFirst,
                isAfterAll,
                minutesToNext
            };
        }

        const growth = resolveStage('growth');
        const voyage = resolveStage('voyage');

        const activeBands = new Set();
        const activeBandStageMap = {};
        const activeSets = [];
        [growth, voyage].forEach((st) => {
            if (st.currentSet) {
                activeBands.add(st.currentSet.band);
                activeBandStageMap[st.currentSet.band] = st.stage;
                activeSets.push({ stage: st.stage, set: st.currentSet, progressPct: st.progressPct });
            }
        });

        const upcomingBands = new Set();
        const upcomingBandMap = {};
        [growth, voyage].forEach((st) => {
            if (st.nextSet && st.minutesToNext !== null && st.minutesToNext <= 75) {
                if (!activeBands.has(st.nextSet.band)) {
                    upcomingBands.add(st.nextSet.band);
                    upcomingBandMap[st.nextSet.band] = {
                        stage: st.stage,
                        set: st.nextSet,
                        minutesToNext: st.minutesToNext
                    };
                }
            }
        });

        let globalPhase = 'standby';
        if (activeSets.length > 0) {
            globalPhase = 'live';
        } else if (minutes >= latestEnd) {
            globalPhase = 'finale';
        } else if (minutes < earliestStart - 15) {
            globalPhase = 'pre_open';
        } else if (growth.phase === 'changeover' || voyage.phase === 'changeover') {
            globalPhase = 'changeover';
        }

        return {
            day,
            minutes,
            globalPhase,
            growth,
            voyage,
            activeSets,
            activeBands,
            activeBandStageMap,
            upcomingBands,
            upcomingBandMap
        };
    }

    function getHeadlineBroadcast(dayOverride, minutesOverride) {
        const info = getStageStatus(dayOverride, minutesOverride);
        const timeStr = formatTime(info.minutes);
        const sideLabel = info.day === 1 ? 'SIDE A' : 'SIDE B';
        const dayShort = 'D' + info.day + ' ' + timeStr;

        if (info.globalPhase === 'live') {
            const detail = info.activeSets.map((a) => a.stage.name.replace('舞台', '') + '：' + a.set.band).join(' · ');
            return {
                phase: 'live',
                sideLabel,
                dayShort,
                badgeText: 'LIVE',
                detailText: detail,
                info
            };
        }
        if (info.globalPhase === 'changeover') {
            const nextCand = [info.growth, info.voyage]
                .filter((st) => st.nextSet && st.minutesToNext !== null)
                .sort((a, b) => a.minutesToNext - b.minutesToNext)[0];
            return {
                phase: 'changeover',
                sideLabel,
                dayShort,
                badgeText: '調音中',
                detailText: nextCand
                    ? formatTime(nextCand.nextSet.start) + ' ' + nextCand.stage.name.replace('舞台', '') + '：' + nextCand.nextSet.band
                    : '換場調音中',
                info
            };
        }
        if (info.globalPhase === 'pre_open') {
            const first = [info.growth, info.voyage]
                .filter((st) => st.nextSet)
                .sort((a, b) => a.nextSet.start - b.nextSet.start)[0];
            return {
                phase: 'pre_open',
                sideLabel,
                dayShort,
                badgeText: '開演前',
                detailText: first ? formatTime(first.nextSet.start) + ' 首場：' + first.nextSet.band : '準備開場',
                info
            };
        }
        if (info.globalPhase === 'finale') {
            return {
                phase: 'finale',
                sideLabel,
                dayShort,
                badgeText: '已落幕',
                detailText: '今日演出結束 · 進入現場回顧',
                info
            };
        }
        return {
            phase: 'standby',
            sideLabel,
            dayShort,
            badgeText: '待機中',
            detailText: '雙舞台中場休憩',
            info
        };
    }

    function getBoothQueue(boothId, dayOverride, minutesOverride) {
        const boothMeta = DATA.BOOTHS[boothId];
        if (!boothMeta) {
            return {
                boothId: String(boothId || ''),
                status: 'closed',
                peopleCount: 0,
                waitMinutes: 0,
                congestionLabel: '未知攤位',
                congestionCode: 'closed'
            };
        }
        const boothState = sharedState.booths[boothId] || { status: 'open', posImpulse: 0 };
        const day = dayOverride !== undefined ? dayOverride : sharedState.clock.day;
        const minutes = minutesOverride !== undefined ? minutesOverride : sharedState.clock.minutes;
        const stageInfo = getStageStatus(day, minutes);

        const norm = (minutes - DATA.CLOCK_BOUNDS.min) / (DATA.CLOCK_BOUNDS.max - DATA.CLOCK_BOUNDS.min);
        const duskPeak = Math.exp(-Math.pow((minutes - 1105) / 145, 2));
        const openWave = Math.exp(-Math.pow((minutes - 825) / 70, 2));
        const modHour = minutes % 60;
        const changeoverWave = modHour >= 50 || modHour <= 9 ? 1.0 : 0.0;

        let base = boothId === 'official' ? 5 : 4;
        base += openWave * (boothId === 'official' ? 14 : 6);
        base += duskPeak * (boothId === 'official' ? 16 : 19);
        base += changeoverWave * (boothId === 'official' ? 6 : 11);

        if (boothId === 'artist' && stageInfo.activeBands.size > 0) base += 7;
        if (boothId === 'official' && day === 2 && norm > 0.7) base += 5;

        const ripple = Math.sin(minutes * 0.21 + (boothId === 'artist' ? 1.7 : 0)) * 2.2;
        const impulse = Math.max(0, Number(boothState.posImpulse || 0));
        let peopleCount = Math.max(0, Math.round(base + ripple + impulse));

        if (boothState.status === 'restocking') {
            peopleCount = Math.max(2, Math.round(peopleCount * 0.45));
        } else if (boothState.status === 'closed') {
            peopleCount = 0;
        }

        const waitMinutes = boothState.status === 'closed'
            ? 0
            : Math.max(1, Math.round(peopleCount * boothMeta.baseWaitPerPerson));

        let congestionLabel = '順暢';
        let congestionCode = 'smooth';
        if (boothState.status === 'restocking') {
            congestionLabel = '補貨管制中';
            congestionCode = 'restocking';
        } else if (boothState.status === 'closed') {
            congestionLabel = '已歇業';
            congestionCode = 'closed';
        } else if (peopleCount >= 26) {
            congestionLabel = '排隊熱絡';
            congestionCode = 'busy';
        } else if (peopleCount >= 14) {
            congestionLabel = '人潮聚集';
            congestionCode = 'moderate';
        }

        return {
            boothId,
            status: boothState.status,
            peopleCount,
            waitMinutes,
            congestionLabel,
            congestionCode
        };
    }

    function getBoothSummary(boothId) {
        const products = getProductsByBooth(boothId);
        let plenty = 0;
        let low = 0;
        let soldout = 0;
        let revenue = 0;
        let unitsSold = 0;
        let totalStock = 0;
        let totalMax = 0;

        products.forEach((p) => {
            const st = getStockStatus(p.id);
            if (st.code === 'plenty') plenty += 1;
            else if (st.code === 'low') low += 1;
            else soldout += 1;
            revenue += st.sold * p.price;
            unitsSold += st.sold;
            totalStock += st.stock;
            totalMax += st.maxStock;
        });

        return {
            boothId,
            itemCount: products.length,
            plenty,
            low,
            soldout,
            revenue,
            unitsSold,
            totalStock,
            totalMax,
            healthRatio: totalMax > 0 ? totalStock / totalMax : 0
        };
    }

    function getGlobalMetrics() {
        const off = getBoothSummary('official');
        const art = getBoothSummary('artist');
        const offQ = getBoothQueue('official');
        const artQ = getBoothQueue('artist');
        return {
            totalRevenue: off.revenue + art.revenue,
            totalUnitsSold: off.unitsSold + art.unitsSold,
            totalQueue: offQ.peopleCount + artQ.peopleCount,
            lowCount: off.low + art.low,
            soldoutCount: off.soldout + art.soldout,
            alertCount: off.low + art.low + off.soldout + art.soldout,
            official: off,
            artist: art,
            officialQueue: offQ,
            artistQueue: artQ
        };
    }

    function getWishlistTotals() {
        let count = 0;
        let rawCount = 0;
        let total = 0;
        let hasShortage = false;
        const items = [];
        Object.keys(wishlistState).forEach((id) => {
            const qty = wishlistState[id] || 0;
            if (qty <= 0) return;
            const p = getProductById(id);
            if (!p) return;
            const stockStatus = getStockStatus(id);
            const availQty = Math.min(qty, Math.max(0, stockStatus.stock));
            const shortage = Math.max(0, qty - availQty);
            if (shortage > 0) hasShortage = true;
            rawCount += qty;
            count += availQty;
            total += availQty * p.price;
            items.push({ product: p, qty, availQty, shortage, stockStatus });
        });
        return { count, rawCount, total, hasShortage, items };
    }

    function getBandScheduleList(bandName) {
        return DATA.SCHEDULE.filter((s) => s.band === bandName);
    }

    /* ── 狀態變更指令 (Actions) ── */
    function setClock(patch, shouldBroadcast) {
        const next = Object.assign({}, sharedState.clock, patch || {});
        next.day = next.day === 2 ? 2 : 1;
        next.minutes = Math.max(DATA.CLOCK_BOUNDS.min, Math.min(DATA.CLOCK_BOUNDS.max, Number(next.minutes)));
        next.playing = Boolean(next.playing);
        next.speed = next.speed === 3 ? 3 : 1;
        sharedState.clock = next;
        syncAllTimers();
        if (shouldBroadcast !== false) persistShared({ type: 'clock' });
        notify({ type: 'clock' });
    }

    function setViewMode(mode) {
        viewModeState = mode === 'organizer' ? 'organizer' : 'fan';
        safeStorageSet(global.sessionStorage, VIEWMODE_KEY, viewModeState);
        notify({ type: 'viewMode' });
    }

    function setBoothStatus(boothId, status) {
        if (!sharedState.booths[boothId]) return;
        const allowed = ['open', 'restocking', 'closed'];
        if (allowed.indexOf(status) === -1) return;
        sharedState.booths[boothId].status = status;
        const meta = { type: 'boothStatus', boothId, status };
        persistShared(meta);
        notify(meta);
    }

    function findProcessedRecord(list, key) {
        if (!Array.isArray(list) || !key) return null;
        for (let i = 0; i < list.length; i += 1) {
            if (list[i] && list[i].key === key) return list[i];
        }
        return null;
    }

    function restockProduct(productId, delta, requestId) {
        const reqKey = typeof requestId === 'string' && requestId.trim() ? requestId.trim() : null;
        if (reqKey) {
            const disk = loadSharedState();
            const hit = findProcessedRecord(sharedState.processedRestocks, reqKey) || findProcessedRecord(disk.processedRestocks, reqKey);
            if (hit) {
                sharedState.processedRestocks = mergeIdempotencyLists([hit], sharedState.processedRestocks);
                return { ok: true, idempotentReplay: true, stock: hit.stock };
            }
        }

        const inv = sharedState.inventory[productId];
        const product = getProductById(productId);
        if (!inv || !product) return { ok: false, reason: 'not_found' };
        const amount = Math.max(1, Number(delta) || 15);
        inv.stock += amount;
        if (inv.stock > inv.maxStock) {
            inv.maxStock = inv.stock;
        }
        if (reqKey) {
            sharedState.processedRestocks = mergeIdempotencyLists(
                [{ key: reqKey, productId, stock: inv.stock, at: Date.now() }],
                sharedState.processedRestocks
            );
        }
        const meta = { type: 'restock', productId, boothId: product.booth, delta: amount };
        persistShared(meta);
        notify(meta);
        return { ok: true, stock: inv.stock };
    }

    function setProductStock(productId, targetStock) {
        const inv = sharedState.inventory[productId];
        const product = getProductById(productId);
        if (!inv || !product) return { ok: false, reason: 'not_found' };
        const parsed = Number(targetStock);
        if (!Number.isFinite(parsed)) return { ok: false, reason: 'invalid_stock' };
        const nextStock = Math.max(0, Math.floor(parsed));
        if (inv.stock === nextStock) {
            return { ok: true, unchanged: true, stock: inv.stock };
        }
        inv.stock = nextStock;
        if (inv.stock > inv.maxStock) {
            inv.maxStock = inv.stock;
        }
        const meta = { type: 'setStock', productId, boothId: product.booth, stock: inv.stock };
        persistShared(meta);
        notify(meta);
        return { ok: true, stock: inv.stock };
    }

    function checkoutOrder(boothId, cartItems, sourceLabel, idempotencyKey) {
        const idemKey = typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : null;
        if (idemKey) {
            const disk = loadSharedState();
            const hit = findProcessedRecord(sharedState.processedOrders, idemKey) || findProcessedRecord(disk.processedOrders, idemKey);
            if (hit) {
                sharedState.processedOrders = mergeIdempotencyLists([hit], sharedState.processedOrders);
                return { ok: true, idempotentReplay: true, transaction: hit.transaction, event: hit.event };
            }
        }

        if (!DATA.BOOTHS[boothId]) return { ok: false, reason: 'invalid_booth' };
        if (sharedState.booths[boothId].status === 'closed') {
            return { ok: false, reason: 'booth_closed' };
        }
        const cleaned = [];
        let total = 0;
        let units = 0;

        (cartItems || []).forEach((entry) => {
            const product = getProductById(entry.id);
            const inv = sharedState.inventory[entry.id];
            if (!product || !inv || product.booth !== boothId) return;
            const qty = Math.min(Math.max(0, Math.floor(entry.qty || 0)), inv.stock);
            if (qty <= 0) return;
            cleaned.push({
                id: product.id,
                name: product.shortName || product.name,
                fullName: product.name,
                qty,
                price: product.price,
                band: product.band || null
            });
            total += qty * product.price;
            units += qty;
        });

        if (cleaned.length === 0) {
            return { ok: false, reason: 'empty_or_soldout' };
        }

        cleaned.forEach((item) => {
            const inv = sharedState.inventory[item.id];
            inv.stock = Math.max(0, inv.stock - item.qty);
            inv.sold += item.qty;
        });

        const boothState = sharedState.booths[boothId];
        boothState.posImpulse = Math.min(24, Number(boothState.posImpulse || 0) + units * 1.45);

        txSeq = (txSeq + 1) % 36;
        const timeTag = pad2(Math.floor(sharedState.clock.minutes / 60)) + pad2(Math.floor(sharedState.clock.minutes % 60));
        const suffix = ((Date.now() * 7 + txSeq * 37) % 1296).toString(36).padStart(2, '0').toUpperCase();
        const tx = {
            id: 'TX-' + timeTag + '-' + suffix,
            day: sharedState.clock.day,
            minutes: Math.round(sharedState.clock.minutes),
            booth: boothId,
            items: cleaned,
            total,
            source: sourceLabel || DATA.BOOTHS[boothId].code
        };

        sharedState.transactions.unshift(tx);
        if (sharedState.transactions.length > 40) {
            sharedState.transactions.length = 40;
        }

        const saleEvent = {
            id: tx.id + '_' + Date.now(),
            boothId,
            total,
            units,
            summary: cleaned.map((c) => c.name + ' ×' + c.qty).join('、'),
            source: tx.source,
            at: Date.now()
        };
        sharedState.lastSaleEvent = saleEvent;
        lastKnownSaleId = saleEvent.id;

        if (idemKey) {
            sharedState.processedOrders = mergeIdempotencyLists(
                [{ key: idemKey, transaction: tx, event: saleEvent, at: Date.now() }],
                sharedState.processedOrders
            );
        }

        const meta = { type: 'sale', event: saleEvent };
        persistShared(meta);
        notify(meta);
        return { ok: true, transaction: tx, event: saleEvent };
    }

    function setWishlistQty(productId, targetQty) {
        const product = getProductById(productId);
        if (!product) return { ok: false, reason: 'not_found' };
        const st = getStockStatus(productId);
        const cap = Math.min(20, Math.max(0, st.stock));
        const next = Math.max(0, Math.min(cap, Math.floor(Number(targetQty) || 0)));
        const cur = wishlistState[productId] || 0;
        if (cur === next) {
            return { ok: true, unchanged: true, qty: next };
        }
        if (next === 0) delete wishlistState[productId];
        else wishlistState[productId] = next;
        const meta = { type: 'wishlist', productId };
        persistWishlist(meta);
        notify(meta);
        return { ok: true, qty: next };
    }

    function updateWishlist(productId, delta) {
        const product = getProductById(productId);
        if (!product) return;
        const st = getStockStatus(productId);
        const cap = Math.min(20, Math.max(0, st.stock));
        const cur = wishlistState[productId] || 0;
        let next;
        if (delta <= -999) {
            next = 0;
        } else if (delta < 0 && cur > cap && cap > 0) {
            // 若原清單數量因 POS 售出而高於現有庫存，按一次減號先對齊現有最大可購庫存而非直接跳零
            next = cap;
        } else {
            next = Math.max(0, Math.min(cap, cur + delta));
        }
        if (next === 0) delete wishlistState[productId];
        else wishlistState[productId] = next;
        const meta = { type: 'wishlist', productId };
        persistWishlist(meta);
        notify(meta);
    }

    function pruneWishlistToStock() {
        let changed = false;
        Object.keys(wishlistState).forEach((id) => {
            const st = getStockStatus(id);
            const cap = Math.min(20, Math.max(0, st.stock));
            if (cap <= 0) {
                delete wishlistState[id];
                changed = true;
            } else if (wishlistState[id] > cap) {
                wishlistState[id] = cap;
                changed = true;
            }
        });
        if (changed) {
            const meta = { type: 'wishlist' };
            persistWishlist(meta);
            notify(meta);
        }
    }

    function clearWishlist() {
        wishlistState = {};
        const meta = { type: 'wishlist' };
        persistWishlist(meta);
        notify(meta);
    }

    function triggerSimulatedSale() {
        const stageInfo = getStageStatus();
        const availableOfficial = getProductsByBooth('official').filter((p) => (sharedState.inventory[p.id] || {}).stock > 0);
        const availableArtist = getProductsByBooth('artist').filter((p) => (sharedState.inventory[p.id] || {}).stock > 0);

        let targetBooth = Math.random() < 0.48 ? 'official' : 'artist';
        if (targetBooth === 'official' && sharedState.booths.official.status !== 'open') targetBooth = 'artist';
        if (targetBooth === 'artist' && sharedState.booths.artist.status !== 'open') targetBooth = 'official';
        if (sharedState.booths[targetBooth].status !== 'open') return null;

        let pool = targetBooth === 'official' ? availableOfficial : availableArtist;
        if (pool.length === 0) {
            targetBooth = targetBooth === 'official' ? 'artist' : 'official';
            pool = targetBooth === 'official' ? availableOfficial : availableArtist;
        }
        if (pool.length === 0) return null;

        let chosen = null;
        if (targetBooth === 'artist' && stageInfo.activeBands.size > 0 && Math.random() < 0.62) {
            const livePool = pool.filter((p) => stageInfo.activeBands.has(p.band));
            if (livePool.length > 0) {
                chosen = livePool[Math.floor(Math.random() * livePool.length)];
            }
        }
        if (!chosen) {
            chosen = pool[Math.floor(Math.random() * pool.length)];
        }
        const qty = Math.random() < 0.24 ? 2 : 1;
        return checkoutOrder(targetBooth, [{ id: chosen.id, qty }], 'POS 現場自動連線');
    }

    function setAutoSim(enabled) {
        sharedState.autoSim = Boolean(enabled);
        syncAllTimers();
        persistShared({ type: 'autoSim' });
        notify({ type: 'autoSim' });
    }

    function resetAllData() {
        sharedState = buildInitialSharedState();
        lastKnownSaleId = null;
        syncAllTimers();
        persistShared({ type: 'reset' });
        notify({ type: 'reset' });
    }

    /* ── Leader 限定計時器控制 ── */
    function stopTimerHandles() {
        if (clockTimer) {
            clearInterval(clockTimer);
            clockTimer = null;
        }
        if (simTimer) {
            clearInterval(simTimer);
            simTimer = null;
        }
        if (decayTimer) {
            clearInterval(decayTimer);
            decayTimer = null;
        }
    }

    function syncAllTimers() {
        // 只有 Leader 分頁可以運行計時器；非 Leader 或關閉開關時立即清除
        if (!isLeader) {
            stopTimerHandles();
            return;
        }

        if (sharedState.clock.playing) {
            if (!clockTimer) {
                clockTimer = setInterval(() => {
                    if (!verifyStillLeader() || !sharedState.clock.playing) {
                        syncAllTimers();
                        return;
                    }
                    const step = sharedState.clock.speed === 3 ? 3 : 1;
                    let nextMin = sharedState.clock.minutes + step;
                    let nextDay = sharedState.clock.day;
                    if (nextMin > DATA.CLOCK_BOUNDS.max) {
                        nextMin = DATA.CLOCK_BOUNDS.min;
                        nextDay = nextDay === 1 ? 2 : 1;
                    }
                    sharedState.clock.day = nextDay;
                    sharedState.clock.minutes = nextMin;
                    persistShared({ type: 'clock' });
                    notify({ type: 'clock' });
                }, 900);
            }
        } else if (clockTimer) {
            clearInterval(clockTimer);
            clockTimer = null;
        }

        if (sharedState.autoSim) {
            if (!simTimer) {
                simTimer = setInterval(() => {
                    if (!verifyStillLeader() || !sharedState.autoSim) {
                        syncAllTimers();
                        return;
                    }
                    triggerSimulatedSale();
                }, 3400);
            }
        } else if (simTimer) {
            clearInterval(simTimer);
            simTimer = null;
        }

        if (!decayTimer) {
            decayTimer = setInterval(() => {
                if (!verifyStillLeader()) return;
                let changed = false;
                ['official', 'artist'].forEach((id) => {
                    const cur = Number(sharedState.booths[id].posImpulse || 0);
                    if (cur > 0.25) {
                        sharedState.booths[id].posImpulse = Math.max(0, Number((cur * 0.92).toFixed(2)));
                        changed = true;
                    }
                });
                if (changed) {
                    persistShared({ type: 'queueDecay' });
                    notify({ type: 'queueDecay' });
                }
            }, 4200);
        }
    }

    function initTimers(role) {
        pageRole = role === 'live' ? 'live' : (role === 'pos' ? 'pos' : 'observer');
        if (rolePriority(pageRole) === 0) {
            isLeader = false;
            stopTimerHandles();
            return;
        }

        claimLeadership();
        syncAllTimers();

        if (!leaderTimer) {
            leaderTimer = setInterval(() => {
                evaluateLeadership();
            }, LEADER_HEARTBEAT);
        }

        if (!lifecycleBound) {
            lifecycleBound = true;
            if (global.document) {
                global.document.addEventListener('visibilitychange', evaluateLeadership);
            }
            global.addEventListener('pagehide', releaseLeadership);
            global.addEventListener('beforeunload', releaseLeadership);
        }
    }

    function subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }

    function onSale(fn) {
        saleListeners.add(fn);
        return () => saleListeners.delete(fn);
    }

    global.DriftOasisStore = {
        getState: getCompositeState,
        isTimerLeader: () => isLeader,
        getTabRole: () => pageRole,
        subscribe,
        onSale,
        initTimers,
        formatTime,
        formatCurrency,
        getMoodLabel,
        getProductById,
        getProductsByBooth,
        getStockStatus,
        getStageStatus,
        getHeadlineBroadcast,
        getBoothQueue,
        getBoothSummary,
        getGlobalMetrics,
        getWishlistTotals,
        getBandScheduleList,
        setClock,
        setViewMode,
        setBoothStatus,
        restockProduct,
        setProductStock,
        checkoutOrder,
        updateWishlist,
        setWishlistQty,
        pruneWishlistToStock,
        clearWishlist,
        triggerSimulatedSale,
        setAutoSim,
        resetAllData
    };
})(window);
