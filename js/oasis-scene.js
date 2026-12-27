/* ==========================================================================
   游離綠洲 DIRFT OASIS — 路線 A 旗艦版：主視覺像素精準對位 × 宇宙星雲夜幕引擎
   - 對齊 img/page1.jpg (1920×1080) 真實像素座標與透視遮罩：
     1. 游離溫室排隊人潮移回海灣東側真實草坡土徑（零水上漂）
     2. 沉水黑膠旋轉高光對齊真實軸心 (0.734, 0.704)，具透視橢圓變換及吃水線＋女神雕像遮罩
     3. 流淚之眼折射微光對準四顆青藍淚滴真實像素；水波避開前景平躺黑膠
     4. 舞台分離 groundUV（水面音浪環）、beamUV（探照光束）與 pinUV（斜切黃銅微標）
     5. 入夜融合 img/page-Fullpic.jpg 天際銀河星雲漏斗 + 世界視差星辰（避開山峰與眼球）
     6. 拔除手機死釘四角座標：微標永遠跟隨地標，出界自動轉為無柄貼邊方向標 (◀ / ▶)
     7. 精確 clampCamToBounds() 根除 zoom=1.0 幽靈平移與反拉死區，輕點空白處收合預覽卡
   ========================================================================== */
(function (global) {
    'use strict';

    const STORE = global.DriftOasisStore;

    function lerp(a, b, t) { return a + (b - a) * t; }
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function hexToRgb(hex) {
        const clean = hex.replace('#', '');
        const n = parseInt(clean, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function lerpColor(hexA, hexB, t) {
        const a = hexToRgb(hexA);
        const b = hexToRgb(hexB);
        const k = clamp(t, 0, 1);
        return (
            'rgb(' +
            Math.round(lerp(a[0], b[0], k)) + ',' +
            Math.round(lerp(a[1], b[1], k)) + ',' +
            Math.round(lerp(a[2], b[2], k)) + ')'
        );
    }

    function rgba(hex, alpha) {
        const c = hexToRgb(hex);
        return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
    }

    /* Hipgnosis 五段迷幻時序光影曲線：夜間維持高飽和普魯士深藍與星雲，黃昏賦予地平線赤陶洋紅霞光 */
    function getAtmosphere(minutes) {
        const keys = [
            // [min, skyTint, groundTint, multiplyAlpha, duskGlow, cosmicAlpha, lampGlow, mistAlpha, brightness, sat, contrast]
            [750,  '#4AA0B5', '#F3E3BE', 0.04, 0.00, 0.00, 0.14, 0.22, 1.03, 1.04, 1.01], // 12:30 晨光油畫
            [960,  '#3E8CA2', '#E8CE9B', 0.06, 0.10, 0.00, 0.22, 0.18, 1.00, 1.04, 1.02], // 16:00 晴空微風
            [1100, '#1D3956', '#3A2318', 0.22, 0.62, 0.26, 0.78, 0.26, 0.91, 1.10, 1.05], // 18:20 赤陶黃昏
            [1215, '#0C223D', '#0B1A1E', 0.50, 0.18, 0.76, 0.96, 0.28, 0.74, 1.12, 1.10], // 20:15 藍調星幕
            [1350, '#07162B', '#061115', 0.64, 0.06, 0.95, 1.00, 0.24, 0.65, 1.12, 1.12]  // 22:30 星雲銀河
        ];

        const make = (k) => ({
            skyTint: k[1], groundTint: k[2], multiplyAlpha: k[3],
            duskGlow: k[4], cosmicAlpha: k[5], lampGlow: k[6], mistAlpha: k[7],
            brightness: k[8], sat: k[9], contrast: k[10]
        });

        if (minutes <= keys[0][0]) return make(keys[0]);
        for (let i = 0; i < keys.length - 1; i += 1) {
            const k0 = keys[i];
            const k1 = keys[i + 1];
            if (minutes <= k1[0]) {
                const t = (minutes - k0[0]) / (k1[0] - k0[0]);
                return {
                    skyTint: lerpColor(k0[1], k1[1], t),
                    groundTint: lerpColor(k0[2], k1[2], t),
                    multiplyAlpha: lerp(k0[3], k1[3], t),
                    duskGlow: lerp(k0[4], k1[4], t),
                    cosmicAlpha: lerp(k0[5], k1[5], t),
                    lampGlow: lerp(k0[6], k1[6], t),
                    mistAlpha: lerp(k0[7], k1[7], t),
                    brightness: lerp(k0[8], k1[8], t),
                    sat: lerp(k0[9], k1[9], t),
                    contrast: lerp(k0[10], k1[10], t)
                };
            }
        }
        return make(keys[keys.length - 1]);
    }

    /* 四大地標精準對齊 img/page1.jpg (1920×1080) 實測像素座標 */
    const LANDMARKS = {
        growth: {
            id: 'growth',
            kind: 'stage',
            u: 0.192,
            v: 0.620,
            groundUV: [0.192, 0.742], // 石拱橋下方海灣水面
            beamUV: [0.188, 0.562],   // 石拱橋頂／半沉水黑膠上緣
            pinUV: [0.196, 0.475],
            accent: '#8AB8A8',
            cam: { fx: 0.205, fy: 0.57, zoom: 1.66 }
        },
        voyage: {
            id: 'voyage',
            kind: 'stage',
            u: 0.734,
            v: 0.680,
            groundUV: [0.734, 0.774], // 直立赤陶黑膠底部白浪吃水面
            beamUV: [0.734, 0.558],   // 直立黑膠頂緣後方
            pinUV: [0.734, 0.492],
            accent: '#F45D1C',
            cam: { fx: 0.730, fy: 0.60, zoom: 1.64 }
        },
        official: {
            id: 'official',
            kind: 'booth',
            u: 0.456, // 海灣東側真實草坡土徑起點（避開海灣水域）
            v: 0.580,
            pinUV: [0.456, 0.498],
            accent: '#C8A97E',
            queuePath: [
                [0.462, 0.596], [0.478, 0.618], [0.492, 0.646], [0.504, 0.676], [0.512, 0.706]
            ],
            cam: { fx: 0.472, fy: 0.58, zoom: 1.62 }
        },
        artist: {
            id: 'artist',
            kind: 'booth',
            u: 0.630, // 右中景草坡黑膠圓盤與小雕像露台
            v: 0.522,
            pinUV: [0.628, 0.436],
            accent: '#E08A54',
            queuePath: [
                [0.620, 0.540], [0.602, 0.558], [0.584, 0.578], [0.564, 0.600], [0.546, 0.618]
            ],
            cam: { fx: 0.615, fy: 0.52, zoom: 1.62 }
        }
    };

    /* 經像素 Bounding-Box 實測之四顆青藍玻璃淚珠座標 */
    const PAINTED_TEARS = [
        { u: 0.1045, v: 0.096, len: 0.048, phase: 2.5 },
        { u: 0.3208, v: 0.192, len: 0.072, phase: 0.1 },
        { u: 0.5318, v: 0.290, len: 0.040, phase: 1.8 },
        { u: 0.6620, v: 0.196, len: 0.094, phase: 3.4 }
    ];

    /* 實測沉水黑膠軸心、透視傾角、橢圓比、吃水裁切線與前景希臘女神雕像遮罩 */
    const PAINTED_VINYLS = [
        {
            u: 0.228, v: 0.437, rFrac: 0.056,
            tilt: -0.32, scaleX: 0.88,
            clipAboveV: 0.452, statueBox: null,
            speed: 0.30
        },
        {
            u: 0.734, v: 0.704, rFrac: 0.090,
            tilt: 0.16, scaleX: 0.90,
            clipAboveV: 0.770, statueBox: [0.731, 0.588, 0.790, 0.832],
            speed: 0.42
        }
    ];

    /* 避開山峰與眼球的世界座標星辰過濾器 */
    function isSkySafeUV(u, v) {
        if (v > 0.33) return false;
        // 避開左右兩側高山稜線
        if (u < 0.24 && v > 0.12 + u * 0.65) return false;
        if (u > 0.76 && v > 0.14 + (1 - u) * 0.65) return false;
        // 避開主要漂浮眼球區域
        const eyes = [
            [0.104, 0.088, 0.036],
            [0.315, 0.168, 0.062],
            [0.535, 0.268, 0.038],
            [0.662, 0.162, 0.074],
            [0.925, 0.122, 0.032]
        ];
        for (let i = 0; i < eyes.length; i += 1) {
            const dx = u - eyes[i][0];
            const dy = (v - eyes[i][1]) * 0.65;
            if (Math.hypot(dx, dy) < eyes[i][2]) return false;
        }
        return true;
    }

    function createScene(options) {
        const container = options.container;
        const canvas = options.canvas;
        const pinsLayer = options.pinsLayer;
        const onNodeSelect = options.onNodeSelect || function () {};
        const onCanvasDismiss = options.onCanvasDismiss || function () {};
        if (!container || !canvas || !pinsLayer) return null;

        const ctx = canvas.getContext('2d');
        let width = 1000;
        let height = 580;
        let dpr = Math.min(global.devicePixelRatio || 1, 2);

        const reducedMotionQuery = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
        let prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
        if (reducedMotionQuery && reducedMotionQuery.addEventListener) {
            reducedMotionQuery.addEventListener('change', (e) => { prefersReducedMotion = Boolean(e.matches); });
        }

        const bgImg = new Image();
        let imgReady = false;
        let imgRetried = false;
        let imgW = 1920;
        let imgH = 1080;
        bgImg.onload = () => {
            imgReady = true;
            imgW = bgImg.naturalWidth || 1920;
            imgH = bgImg.naturalHeight || 1080;
        };
        bgImg.onerror = () => {
            if (!imgRetried) {
                imgRetried = true;
                setTimeout(() => { bgImg.src = 'img/page1.jpg?retry=1'; }, 350);
            }
        };
        bgImg.src = 'img/page1.jpg';

        // 載入直式全圖 page-Fullpic.jpg，於黃昏與星夜將真實繪畫銀河星雲與飛碟漏斗混合入天際
        const cosmicImg = new Image();
        let cosmicReady = false;
        cosmicImg.onload = () => { cosmicReady = true; };
        cosmicImg.src = 'img/page-Fullpic.jpg';

        const cam = { fx: 0.50, fy: 0.50, zoom: 1.0 };
        const goalCam = { fx: 0.50, fy: 0.50, zoom: 1.0 };

        let pointerBiasX = 0;
        let pointerBiasY = 0;
        let hoveredNode = null;
        let selectedNode = null;

        const stars = [];
        for (let i = 0; i < 220 && stars.length < 105; i += 1) {
            const u = ((i * 73.13 + 11) % 98 + 1) / 100;
            const v = ((i * 41.7 + 3) % 33) / 100;
            if (isSkySafeUV(u, v)) {
                stars.push({
                    u,
                    v,
                    r: 0.65 + (i % 4) * 0.42,
                    phase: i * 1.37
                });
            }
        }

        const mistBands = [
            { u: 0.15, v: 0.46, rw: 0.28, rh: 0.052, speed: 0.010, alpha: 0.20 },
            { u: 0.58, v: 0.43, rw: 0.34, rh: 0.058, speed: 0.007, alpha: 0.17 },
            { u: 0.82, v: 0.50, rw: 0.24, rh: 0.046, speed: 0.011, alpha: 0.15 },
            { u: 0.36, v: 0.66, rw: 0.26, rh: 0.040, speed: 0.008, alpha: 0.14 }
        ];

        const saleRipples = [];
        const salePopups = [];

        const pinElements = {};
        Object.keys(LANDMARKS).forEach((id) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'twin-pin twin-pin--micro twin-pin--' + id;
            btn.dataset.node = id;
            btn.addEventListener('pointerenter', () => { hoveredNode = id; });
            btn.addEventListener('pointerleave', () => { if (hoveredNode === id) hoveredNode = null; });
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectedNode = id;
                flyTo(id);
                onNodeSelect(id);
            });
            pinsLayer.appendChild(btn);
            pinElements[id] = btn;
        });

        function getBaseCoverDims(z) {
            const imgAspect = imgW / imgH;
            const vpAspect = width / height;
            const baseW = vpAspect > imgAspect ? width : height * imgAspect;
            const baseH = vpAspect > imgAspect ? width / imgAspect : height;
            return { drawW: baseW * z, drawH: baseH * z };
        }

        /* 動態計算當前倍率下不穿幫的真實物理有效焦點區間，根除 zoom=1.0 幽靈累積與反拉死區 */
        function clampCamToBounds(fx, fy, z) {
            const dims = getBaseCoverDims(z);
            const halfX = Math.min(0.5, (0.5 * width) / Math.max(1, dims.drawW));
            const halfY = Math.min(0.5, (0.5 * height) / Math.max(1, dims.drawH));
            return {
                fx: clamp(fx, halfX, 1 - halfX),
                fy: clamp(fy, halfY, 1 - halfY)
            };
        }

        function syncCanvasTouchPolicy() {
            const canPan = goalCam.zoom > 1.02;
            canvas.style.touchAction = canPan ? 'none' : 'pan-y';
            canvas.style.cursor = dragging ? 'grabbing' : (canPan ? 'grab' : 'default');
        }

        function getImageRect() {
            const dims = getBaseCoverDims(cam.zoom);
            const drawW = dims.drawW;
            const drawH = dims.drawH;

            const maxPanX = Math.max(0, (drawW - width) * 0.5);
            const maxPanY = Math.max(0, (drawH - height) * 0.5);
            const biasScale = prefersReducedMotion ? 0 : 1;

            const idealLeft = width * 0.5 - cam.fx * drawW + pointerBiasX * biasScale * Math.min(18, maxPanX * 0.16);
            const idealTop = height * 0.5 - cam.fy * drawH + pointerBiasY * biasScale * Math.min(12, maxPanY * 0.16);

            return {
                x: clamp(idealLeft, width - drawW, 0),
                y: clamp(idealTop, height - drawH, 0),
                w: drawW,
                h: drawH
            };
        }

        function uvToScreen(rect, u, v) {
            return { x: rect.x + u * rect.w, y: rect.y + v * rect.h };
        }

        /* 迷幻時序光影 + page-Fullpic.jpg 宇宙星雲漏斗融合 + 世界座標星辰 */
        function drawAtmosphereOverlay(rect, t, atm) {
            // 1. 深邃普魯士藍夜色與冷暖層次 (multiply 保留原畫筆觸與暗部細節，絕不變灰霧)
            if (atm.multiplyAlpha > 0.01) {
                ctx.save();
                ctx.globalCompositeOperation = 'multiply';
                ctx.globalAlpha = atm.multiplyAlpha;
                const mg = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
                mg.addColorStop(0, atm.skyTint);
                mg.addColorStop(0.45, atm.skyTint);
                mg.addColorStop(1, atm.groundTint);
                ctx.fillStyle = mg;
                ctx.fillRect(0, 0, width, height);
                ctx.restore();
            }

            // 2. 不支援 ctx.filter 的行動瀏覽器明暗保底層
            if (atm.brightness < 0.96) {
                ctx.save();
                ctx.globalAlpha = clamp((1 - atm.brightness) * 0.45, 0, 0.24);
                ctx.fillStyle = '#040B14';
                ctx.fillRect(0, 0, width, height);
                ctx.restore();
            }

            // 3. 18:20 赤陶黃昏：沿真實繪畫地平線 (v ≈ 0.34) 綻放赤陶金與迷幻洋紅晚霞
            if (atm.duskGlow > 0.02) {
                const hy = rect.y + 0.34 * rect.h;
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.globalAlpha = atm.duskGlow * 0.52;
                const dg = ctx.createRadialGradient(
                    rect.x + 0.48 * rect.w, hy, rect.w * 0.04,
                    rect.x + 0.48 * rect.w, hy, rect.w * 0.56
                );
                dg.addColorStop(0, 'rgba(255, 174, 108, 0.85)');
                dg.addColorStop(0.42, 'rgba(244, 93, 28, 0.45)');
                dg.addColorStop(0.74, 'rgba(200, 62, 107, 0.22)');
                dg.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = dg;
                ctx.fillRect(0, 0, width, height);
                ctx.restore();
            }

            // 4. 星夜融合 page-Fullpic.jpg 的超現實銀河星雲與天際漏斗
            if (atm.cosmicAlpha > 0.05) {
                if (cosmicReady) {
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    ctx.globalAlpha = atm.cosmicAlpha * 0.62;
                    const skyH = 0.35 * rect.h;
                    ctx.beginPath();
                    ctx.rect(rect.x, rect.y, rect.w, skyH);
                    ctx.clip();
                    ctx.drawImage(
                        cosmicImg,
                        0, 0, cosmicImg.naturalWidth || 1920, Math.round((cosmicImg.naturalHeight || 4157) * 0.36),
                        rect.x, rect.y, rect.w, skyH * 1.12
                    );
                    ctx.restore();
                }

                // 世界視差錨定星辰（隨鏡頭平移縮放，且嚴格避開山峰與眼球）
                ctx.save();
                stars.forEach((s) => {
                    const tw = prefersReducedMotion ? 0.75 : (0.38 + 0.62 * Math.sin(t * 1.85 + s.phase));
                    const pt = uvToScreen(rect, s.u, s.v);
                    if (pt.x < -4 || pt.x > width + 4 || pt.y < -4 || pt.y > height + 4) return;
                    ctx.fillStyle = 'rgba(244, 240, 230, ' + (atm.cosmicAlpha * (0.24 + tw * 0.72)) + ')';
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, s.r * Math.sqrt(cam.zoom), 0, Math.PI * 2);
                    ctx.fill();
                });
                ctx.restore();
            }
        }

        /* 陽明山流動山嵐薄霧：單一連續正模數週期 [-rw, 1+rw]，絕不瞬移跳格 */
        function drawMist(rect, t, atm) {
            ctx.save();
            const animT = prefersReducedMotion ? 0 : t;
            mistBands.forEach((m, idx) => {
                const span = 1 + m.rw * 2;
                const u = (((m.u + animT * m.speed + idx * 0.27) % span) + span) % span - m.rw;
                const v = m.v + Math.sin(animT * 0.24 + idx) * 0.006;
                const p = uvToScreen(rect, u, v);
                const rw = m.rw * rect.w;
                const rh = m.rh * rect.h;
                const grad = ctx.createRadialGradient(p.x, p.y, rw * 0.08, p.x, p.y, rw);
                grad.addColorStop(0, 'rgba(232, 240, 235, ' + (m.alpha * atm.mistAlpha) + ')');
                grad.addColorStop(0.55, 'rgba(182, 212, 208, ' + (m.alpha * atm.mistAlpha * 0.42) + ')');
                grad.addColorStop(1, 'rgba(182, 212, 208, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.ellipse(p.x, p.y, rw, rh, 0, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        }

        /* 四顆流淚之眼精準像素對位的玻璃折射微光 */
        function drawTearHighlights(rect, t, hasLive) {
            ctx.save();
            PAINTED_TEARS.forEach((tr) => {
                const top = uvToScreen(rect, tr.u, tr.v);
                const cycle = prefersReducedMotion ? 0.55 : ((t * (hasLive ? 0.46 : 0.26) + tr.phase) % 1);
                const dropY = top.y + tr.len * rect.h * cycle;
                const alpha = Math.sin(cycle * Math.PI) * 0.82;
                const r = Math.max(2.0, 0.0038 * rect.w);

                const g = ctx.createRadialGradient(top.x, dropY, 0.5, top.x, dropY, r * 3.0);
                g.addColorStop(0, 'rgba(238, 253, 255, ' + alpha + ')');
                g.addColorStop(0.45, 'rgba(110, 198, 202, ' + (alpha * 0.46) + ')');
                g.addColorStop(1, 'rgba(110, 198, 202, 0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(top.x, dropY, r * 3.0, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        }

        /* 沉水黑膠透視橢圓金屬旋轉高光（附吃水線與前景希臘雕像 evenodd 遮罩，零溢出零穿透） */
        function drawVinylSheen(rect, t, hasLive) {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            const animT = prefersReducedMotion ? 0.4 : t;

            PAINTED_VINYLS.forEach((v, idx) => {
                const c = uvToScreen(rect, v.u, v.v);
                const r = v.rFrac * rect.w;
                const waterY = rect.y + v.clipAboveV * rect.h;

                ctx.save();
                ctx.beginPath();
                // 吃水線以上允許繪製區
                ctx.rect(rect.x, rect.y, rect.w, Math.max(0, waterY - rect.y));
                // 挖除前景希臘大理石女神雕像遮罩區 (evenodd 反向減集)
                if (v.statueBox) {
                    const sx0 = rect.x + v.statueBox[0] * rect.w;
                    const sy0 = rect.y + v.statueBox[1] * rect.h;
                    const sx1 = rect.x + v.statueBox[2] * rect.w;
                    const sy1 = rect.y + v.statueBox[3] * rect.h;
                    ctx.rect(sx0, sy0, sx1 - sx0, sy1 - sy0);
                }
                ctx.clip('evenodd');

                ctx.translate(c.x, c.y);
                ctx.rotate(v.tilt);
                ctx.scale(v.scaleX, 1);

                const ang = animT * (hasLive ? v.speed * 1.55 : v.speed * 0.6) + idx * 1.25;
                const rg = ctx.createRadialGradient(0, 0, r * 0.28, 0, 0, r);
                rg.addColorStop(0, 'rgba(220, 238, 240, 0)');
                rg.addColorStop(0.45, 'rgba(224, 242, 245, 0.16)');
                rg.addColorStop(0.92, 'rgba(224, 242, 245, 0.11)');
                rg.addColorStop(1, 'rgba(224, 242, 245, 0)');
                ctx.fillStyle = rg;

                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, r, ang, ang + 0.36);
                ctx.closePath();
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, r, ang + Math.PI, ang + Math.PI + 0.30);
                ctx.closePath();
                ctx.fill();

                ctx.restore();
            });
            ctx.restore();
        }

        /* 真實海灣水域微細波紋（已移除原誤落於黑膠溝槽之點位） */
        function drawLakeRipples(rect, t, atm) {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            const animT = prefersReducedMotion ? 0.5 : t;
            const patches = [
                { u: 0.155, v: 0.695, w: 0.058 },
                { u: 0.285, v: 0.722, w: 0.078 },
                { u: 0.345, v: 0.790, w: 0.064 },
                { u: 0.485, v: 0.445, w: 0.060 }
            ];
            patches.forEach((p, idx) => {
                const base = uvToScreen(rect, p.u, p.v);
                for (let k = 0; k < 4; k += 1) {
                    const shim = 0.24 + 0.76 * Math.abs(Math.sin(animT * 1.1 + idx * 1.7 + k * 0.9));
                    const lx = base.x + (k - 1.5) * 13 * (rect.w / 1440);
                    const ly = base.y + k * 4.5 * (rect.h / 810);
                    const lw = p.w * rect.w * (0.44 + k * 0.14);
                    ctx.strokeStyle = atm.cosmicAlpha > 0.5
                        ? 'rgba(182, 232, 238, ' + (0.25 * shim) + ')'
                        : 'rgba(255, 232, 186, ' + (0.28 * shim) + ')';
                    ctx.lineWidth = 1.15;
                    ctx.beginPath();
                    ctx.moveTo(lx - lw * 0.5, ly);
                    ctx.lineTo(lx + lw * 0.5, ly);
                    ctx.stroke();
                }
            });
            ctx.restore();
        }

        /* LIVE 舞台分離水面同心音浪環 (groundUV) 與天際雙色光束 (beamUV) */
        function drawStageEffects(rect, landmark, colorA, colorB, t, atm, isLive) {
            const gPt = uvToScreen(rect, landmark.groundUV[0], landmark.groundUV[1]);
            const bPt = uvToScreen(rect, landmark.beamUV[0], landmark.beamUV[1]);
            const s = rect.w / 1440;
            const animT = prefersReducedMotion ? 0.35 : t;

            if (isLive) {
                // 水面／地面水平透視擴散音浪環
                const ringCount = prefersReducedMotion ? 2 : 3;
                for (let k = 0; k < ringCount; k += 1) {
                    const phase = prefersReducedMotion ? (0.3 + k * 0.35) : ((animT * 0.48 + k * 0.33) % 1);
                    const rx = (26 + phase * 74) * s;
                    const ry = rx * 0.28;
                    ctx.save();
                    ctx.strokeStyle = rgba(colorA, (1 - phase) * 0.62);
                    ctx.lineWidth = Math.max(1.1, 2.0 * (1 - phase * 0.5));
                    ctx.beginPath();
                    ctx.ellipse(gPt.x, gPt.y, rx, ry, 0, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.restore();
                }

                // 舞台頂端向天際搖擺的雙色迷幻光束
                if (atm.lampGlow > 0.16) {
                    ctx.save();
                    ctx.globalCompositeOperation = 'screen';
                    const swayA = Math.sin(animT * 0.68) * 0.15 - 0.12;
                    const swayB = Math.cos(animT * 0.60) * 0.15 + 0.12;
                    const beam = (col, ang) => {
                        ctx.save();
                        ctx.translate(bPt.x, bPt.y);
                        ctx.rotate(ang);
                        const bh = 220 * s;
                        const g = ctx.createLinearGradient(0, 0, 0, -bh);
                        g.addColorStop(0, rgba(col, 0.34 * atm.lampGlow));
                        g.addColorStop(0.55, rgba(col, 0.11 * atm.lampGlow));
                        g.addColorStop(1, rgba(col, 0));
                        ctx.fillStyle = g;
                        ctx.beginPath();
                        ctx.moveTo(-14 * s, 0);
                        ctx.lineTo(-58 * s, -bh);
                        ctx.lineTo(58 * s, -bh);
                        ctx.lineTo(14 * s, 0);
                        ctx.closePath();
                        ctx.fill();
                        ctx.restore();
                    };
                    beam(colorA, swayA);
                    beam(colorB, swayB);
                    ctx.restore();
                }
            }

            // 地標微暖定位呼吸光暈
            ctx.save();
            const haloR = (isLive ? 20 : 12) * s;
            const hg = ctx.createRadialGradient(bPt.x, bPt.y, 1, bPt.x, bPt.y, haloR);
            hg.addColorStop(0, rgba(colorA, isLive ? 0.58 : 0.28));
            hg.addColorStop(1, rgba(colorA, 0));
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(bPt.x, bPt.y, haloR, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        /* 沿真實陸地草坡土徑自然蛇行的排隊人潮 */
        function drawWindingQueue(rect, landmark, queue, accentHex, t, atm) {
            const pts = landmark.queuePath;
            if (!pts || pts.length < 2) return;

            const origin = uvToScreen(rect, landmark.u, landmark.v);
            const s = rect.w / 1440;
            const animT = prefersReducedMotion ? 0 : t;

            const lanternAlpha = queue.status === 'closed' ? 0.12 : (0.28 + atm.lampGlow * 0.42);
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            const lg = ctx.createRadialGradient(origin.x, origin.y, 2, origin.x, origin.y, 42 * s);
            const col = queue.status === 'closed' ? '#C95B49' : (queue.status === 'restocking' ? '#E29B4B' : accentHex);
            lg.addColorStop(0, rgba(col, lanternAlpha));
            lg.addColorStop(1, rgba(col, 0));
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(origin.x, origin.y, 42 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            const visible = Math.min(26, Math.max(0, Math.round(queue.peopleCount * 0.68)));
            const segs = pts.length - 1;
            for (let i = visible - 1; i >= 0; i -= 1) {
                const frac = (i + 0.5) / Math.max(12, visible);
                const scaled = clamp(frac, 0, 0.999) * segs;
                const si = Math.floor(scaled);
                const st = scaled - si;
                const a = pts[si];
                const b = pts[si + 1];
                const jitter = Math.sin(i * 2.31) * 0.0038;
                const sway = Math.sin(animT * 1.9 + i * 1.15) * 0.0009;
                const p = uvToScreen(rect, lerp(a[0], b[0], st) + jitter + sway, lerp(a[1], b[1], st) + Math.cos(i * 1.7) * 0.0024);

                const pr = Math.max(2.1, 3.0 * s);
                ctx.fillStyle = 'rgba(8, 12, 10, 0.44)';
                ctx.beginPath();
                ctx.ellipse(p.x, p.y + pr * 0.9, pr * 1.35, pr * 0.55, 0, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = rgba(col, 0.90);
                ctx.beginPath();
                ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = 'rgba(244, 240, 230, 0.92)';
                ctx.beginPath();
                ctx.arc(p.x, p.y - pr * 0.82, pr * 0.58, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        function drawSaleEffects(rect, now) {
            for (let i = saleRipples.length - 1; i >= 0; i -= 1) {
                const ef = saleRipples[i];
                const age = (now - ef.createdAt) / 1450;
                if (age >= 1) { saleRipples.splice(i, 1); continue; }
                const lm = LANDMARKS[ef.boothId];
                const p = uvToScreen(rect, lm.u, lm.v);
                const s = rect.w / 1440;
                ctx.save();
                ctx.strokeStyle = rgba(ef.color, 0.88 * (1 - age));
                ctx.lineWidth = 2.5 * (1 - age * 0.55);
                ctx.beginPath();
                ctx.ellipse(p.x, p.y, (18 + age * 76) * s, (10 + age * 32) * s, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            for (let i = salePopups.length - 1; i >= 0; i -= 1) {
                const pop = salePopups[i];
                const age = (now - pop.createdAt) / 1800;
                if (age >= 1) { salePopups.splice(i, 1); continue; }
                const lm = LANDMARKS[pop.boothId];
                const p = uvToScreen(rect, lm.u, lm.v);
                const py = p.y - 26 - age * 42;
                ctx.save();
                ctx.globalAlpha = 1 - Math.pow(age, 1.8);
                ctx.font = '700 13px "Space Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(7, 11, 9, 0.86)';
                ctx.fillText(pop.text, p.x + 1, py + 1);
                ctx.fillStyle = pop.color;
                ctx.fillText(pop.text, p.x, py);
                ctx.restore();
            }
        }

        function drawVignette() {
            const vig = ctx.createRadialGradient(
                width * 0.5, height * 0.5, Math.min(width, height) * 0.36,
                width * 0.5, height * 0.5, Math.max(width, height) * 0.78
            );
            vig.addColorStop(0, 'rgba(0,0,0,0)');
            vig.addColorStop(1, 'rgba(7,11,9,0.42)');
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, width, height);
        }

        /* 八角斜切黃銅微標：100% 跟隨真實地標 UV；若在窄屏鳥瞰出界，自動收起指針轉為貼邊方向標 (◀/▶) */
        function updatePins(rect, stageInfo, offSum, artSum, offQ, artQ) {
            const isNarrow = width < 600;
            const padX = isNarrow ? 74 : 84;
            const topSafe = isNarrow ? 98 : 68;
            const bottomSafe = selectedNode ? (isNarrow ? 116 : 96) : (isNarrow ? 26 : 24);

            const descriptors = [];

            const g = stageInfo.growth;
            descriptors.push({
                id: 'growth',
                isLive: Boolean(g.currentSet),
                aria: g.currentSet
                    ? ('滋長舞台，正在演出：' + g.currentSet.band)
                    : ('滋長舞台，' + g.phaseLabel + (g.nextSet ? '，下一場 ' + STORE.formatTime(g.nextSet.start) : '')),
                tagCls: g.currentSet ? 'mpin-tag--growth' : 'mpin-tag--idle',
                dotCls: g.currentSet ? 'mpin-dot--growth' : 'mpin-dot--idle',
                eyebrow: '滋長',
                mainText: g.currentSet ? g.currentSet.band : (g.nextSet ? STORE.formatTime(g.nextSet.start) : '落幕'),
                stemCls: 'mpin-stem--growth'
            });

            const v = stageInfo.voyage;
            descriptors.push({
                id: 'voyage',
                isLive: Boolean(v.currentSet),
                aria: v.currentSet
                    ? ('遠行舞台，正在演出：' + v.currentSet.band)
                    : ('遠行舞台，' + v.phaseLabel + (v.nextSet ? '，下一場 ' + STORE.formatTime(v.nextSet.start) : '')),
                tagCls: v.currentSet ? 'mpin-tag--voyage' : 'mpin-tag--idle',
                dotCls: v.currentSet ? 'mpin-dot--voyage' : 'mpin-dot--idle',
                eyebrow: v.currentSet ? '遠行 LIVE' : '遠行',
                mainText: v.currentSet ? v.currentSet.band : (v.nextSet ? STORE.formatTime(v.nextSet.start) : '落幕'),
                stemCls: 'mpin-stem--voyage'
            });

            const offDotCls = offSum.soldout > 0 || offQ.status === 'closed' ? 'soldout' : (offSum.low > 0 ? 'low' : 'plenty');
            const offText = offQ.status === 'closed' ? '暫停' : (offQ.peopleCount + '人');
            descriptors.push({
                id: 'official',
                isLive: false,
                aria: '游離溫室（官方周邊攤），' + (offQ.status === 'closed' ? '暫停營業' : ('排隊 ' + offQ.peopleCount + ' 人，約 ' + offQ.waitMinutes + ' 分')),
                tagCls: 'mpin-tag--brass',
                dotCls: 'mpin-dot--' + offDotCls,
                eyebrow: '官方·溫室',
                mainText: offText,
                stemCls: 'mpin-stem--brass'
            });

            const hasLive = stageInfo.activeBands.size > 0;
            const artText = artQ.status === 'closed' ? '暫停' : (artQ.peopleCount + '人');
            descriptors.push({
                id: 'artist',
                isLive: hasLive,
                aria: '聲波拱廊（樂團周邊攤），' + (artQ.status === 'closed' ? '暫停營業' : ('排隊 ' + artQ.peopleCount + ' 人，約 ' + artQ.waitMinutes + ' 分')),
                tagCls: hasLive ? 'mpin-tag--voyage' : 'mpin-tag--brass',
                dotCls: hasLive ? 'mpin-dot--voyage' : 'mpin-dot--brass',
                eyebrow: '樂團·拱廊',
                mainText: artText,
                stemCls: 'mpin-stem--voyage'
            });

            // 計算真實螢幕位置與出界狀態
            const layout = descriptors.map((d) => {
                const lm = LANDMARKS[d.id];
                const raw = uvToScreen(rect, lm.pinUV[0], lm.pinUV[1]);
                const offLeft = raw.x < 18;
                const offRight = raw.x > width - 18;
                const offTop = raw.y < topSafe - 16;
                const offBottom = raw.y > height - bottomSafe + 16;
                const isEdgeClamped = offLeft || offRight || offTop || offBottom;
                return {
                    d,
                    cx: clamp(raw.x, padX, width - padX),
                    cy: clamp(raw.y, topSafe, height - bottomSafe),
                    offLeft,
                    offRight,
                    isEdgeClamped
                };
            });

            // 輕量碰撞排斥：避免窄視窗相鄰標籤互相重疊
            const minDX = isNarrow ? 128 : 148;
            const minDY = 38;
            for (let pass = 0; pass < 2; pass += 1) {
                for (let i = 0; i < layout.length; i += 1) {
                    for (let j = i + 1; j < layout.length; j += 1) {
                        const a = layout[i];
                        const b = layout[j];
                        const dx = b.cx - a.cx;
                        const dy = b.cy - a.cy;
                        if (Math.abs(dx) < minDX && Math.abs(dy) < minDY) {
                            const pushY = (minDY - Math.abs(dy)) * 0.52 * (dy >= 0 ? 1 : -1 || 1);
                            a.cy = clamp(a.cy - pushY, topSafe, height - bottomSafe);
                            b.cy = clamp(b.cy + pushY, topSafe, height - bottomSafe);
                        }
                    }
                }
            }

            layout.forEach((item) => {
                const d = item.d;
                const el = pinElements[d.id];
                const dirPrefix = item.offLeft ? '<b class="mpin-dir">◀</b>' : '';
                const dirSuffix = item.offRight ? '<b class="mpin-dir">▶</b>' : '';
                const stemHtml = item.isEdgeClamped ? '' : ('<span class="mpin-stem ' + d.stemCls + '"></span>');
                const html =
                    '<span class="mpin-tag ' + d.tagCls + '">' +
                    dirPrefix +
                    '<i class="mpin-dot ' + d.dotCls + '"></i>' +
                    '<em>' + escapeHtml(d.eyebrow) + '</em>' +
                    '<strong>' + escapeHtml(d.mainText) + '</strong>' +
                    dirSuffix +
                    '</span>' +
                    stemHtml;

                el.style.transform = 'translate3d(' + item.cx.toFixed(1) + 'px,' + item.cy.toFixed(1) + 'px,0) translate(-50%, -100%)';
                el.classList.toggle('is-live-dot', d.isLive);
                el.classList.toggle('is-focused', selectedNode === d.id || hoveredNode === d.id);
                el.classList.toggle('is-edge', item.isEdgeClamped);
                if (el.getAttribute('aria-label') !== d.aria) {
                    el.setAttribute('aria-label', d.aria);
                }
                if (el.dataset.lastHtml !== html) {
                    el.innerHTML = html;
                    el.dataset.lastHtml = html;
                }
            });
        }

        function resize() {
            const rect = container.getBoundingClientRect();
            width = Math.max(300, Math.floor(rect.width));
            height = Math.max(360, Math.floor(rect.height));
            dpr = Math.min(global.devicePixelRatio || 1, 2);
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            canvas.style.width = width + 'px';
            canvas.style.height = height + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            const clamped = clampCamToBounds(goalCam.fx, goalCam.fy, goalCam.zoom);
            goalCam.fx = clamped.fx;
            goalCam.fy = clamped.fy;
        }

        function flyTo(presetId) {
            if (!presetId || presetId === 'overview') {
                selectedNode = null;
                goalCam.zoom = 1.0;
                const c = clampCamToBounds(0.50, 0.50, 1.0);
                goalCam.fx = c.fx;
                goalCam.fy = c.fy;
                syncCanvasTouchPolicy();
                return;
            }
            const lm = LANDMARKS[presetId];
            if (!lm) return;
            selectedNode = presetId;
            goalCam.zoom = lm.cam.zoom;
            const c = clampCamToBounds(lm.cam.fx, lm.cam.fy, lm.cam.zoom);
            goalCam.fx = c.fx;
            goalCam.fy = c.fy;
            syncCanvasTouchPolicy();
        }

        function zoomBy(delta) {
            goalCam.zoom = clamp(goalCam.zoom + delta * 0.9, 1.0, 2.25);
            const c = clampCamToBounds(goalCam.fx, goalCam.fy, goalCam.zoom);
            goalCam.fx = c.fx;
            goalCam.fy = c.fy;
            syncCanvasTouchPolicy();
        }

        function resetView() {
            flyTo('overview');
        }

        function triggerSalePulse(event) {
            if (!event || !LANDMARKS[event.boothId]) return;
            const now = performance.now();
            const color = event.boothId === 'official' ? '#E2C99A' : '#F45D1C';
            saleRipples.push({ boothId: event.boothId, createdAt: now, color });
            salePopups.push({
                boothId: event.boothId,
                createdAt: now,
                text: '+NT$' + Number(event.total || 0).toLocaleString('zh-TW'),
                color
            });
        }

        // 手勢處理：區分「無位移輕點 (<6px) 收合預覽卡」與「放大態 (>1.02x) 真實平移」
        let pointerDown = false;
        let dragging = false;
        let downX = 0;
        let downY = 0;
        let lastX = 0;
        let lastY = 0;

        canvas.addEventListener('pointerdown', (e) => {
            pointerDown = true;
            dragging = false;
            downX = e.clientX;
            downY = e.clientY;
            lastX = e.clientX;
            lastY = e.clientY;
            if (goalCam.zoom > 1.02) {
                try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
        });

        canvas.addEventListener('pointermove', (e) => {
            const box = canvas.getBoundingClientRect();
            pointerBiasX = clamp(((e.clientX - box.left) / Math.max(1, box.width) - 0.5) * -1.4, -0.8, 0.8);
            pointerBiasY = clamp(((e.clientY - box.top) / Math.max(1, box.height) - 0.5) * -1.2, -0.6, 0.6);

            if (!pointerDown) return;
            const totalMove = Math.hypot(e.clientX - downX, e.clientY - downY);
            if (!dragging && totalMove >= 6 && goalCam.zoom > 1.02) {
                dragging = true;
                syncCanvasTouchPolicy();
            }
            if (!dragging) return;

            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;
            const dims = getBaseCoverDims(goalCam.zoom);
            const c = clampCamToBounds(
                goalCam.fx - dx / Math.max(200, dims.drawW),
                goalCam.fy - dy / Math.max(200, dims.drawH),
                goalCam.zoom
            );
            goalCam.fx = c.fx;
            goalCam.fy = c.fy;
        });

        const endPointer = (e, wasCancelled) => {
            if (!pointerDown) return;
            const totalMove = e ? Math.hypot(e.clientX - downX, e.clientY - downY) : 99;
            if (!wasCancelled && !dragging && totalMove < 6 && selectedNode) {
                selectedNode = null;
                onCanvasDismiss();
            }
            pointerDown = false;
            dragging = false;
            syncCanvasTouchPolicy();
        };
        canvas.addEventListener('pointerup', (e) => endPointer(e, false));
        canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
        canvas.addEventListener('lostpointercapture', () => { pointerDown = false; dragging = false; syncCanvasTouchPolicy(); });
        canvas.addEventListener('pointerleave', () => { pointerBiasX = 0; pointerBiasY = 0; });

        canvas.addEventListener('wheel', (e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            goalCam.zoom = clamp(goalCam.zoom - e.deltaY * 0.0018, 1.0, 2.25);
            const c = clampCamToBounds(goalCam.fx, goalCam.fy, goalCam.zoom);
            goalCam.fx = c.fx;
            goalCam.fy = c.fy;
            syncCanvasTouchPolicy();
        }, { passive: false });

        STORE.onSale((ev) => triggerSalePulse(ev));

        let rafId = null;
        let active = true;
        const startPerf = performance.now();

        function renderFrame(now) {
            if (!active) {
                rafId = null;
                return;
            }
            const t = (now - startPerf) * 0.001;
            const ease = prefersReducedMotion ? 0.35 : 0.095;

            cam.fx = lerp(cam.fx, goalCam.fx, ease);
            cam.fy = lerp(cam.fy, goalCam.fy, ease);
            cam.zoom = lerp(cam.zoom, goalCam.zoom, ease);

            const st = STORE.getState();
            const stageInfo = STORE.getStageStatus(st.clock.day, st.clock.minutes);
            const offSum = STORE.getBoothSummary('official');
            const artSum = STORE.getBoothSummary('artist');
            const offQ = STORE.getBoothQueue('official');
            const artQ = STORE.getBoothQueue('artist');
            const atm = getAtmosphere(st.clock.minutes);
            const hasLive = stageInfo.activeBands.size > 0;

            const rect = getImageRect();

            // 圖片尚未就緒時保持透明以透出底層 CSS page1.jpg 背景，絕不閃現黑箱斷頭人潮
            if (!imgReady) {
                ctx.clearRect(0, 0, width, height);
            } else {
                ctx.fillStyle = '#071014';
                ctx.fillRect(0, 0, width, height);
                ctx.save();
                ctx.filter =
                    'brightness(' + atm.brightness.toFixed(2) + ') ' +
                    'saturate(' + atm.sat.toFixed(2) + ') ' +
                    'contrast(' + atm.contrast.toFixed(2) + ')';
                ctx.drawImage(bgImg, rect.x, rect.y, rect.w, rect.h);
                ctx.restore();
            }

            drawAtmosphereOverlay(rect, t, atm);
            drawLakeRipples(rect, t, atm);
            drawVinylSheen(rect, t, hasLive);
            drawMist(rect, t, atm);
            drawTearHighlights(rect, t, hasLive);

            drawStageEffects(rect, LANDMARKS.growth, '#8AB8A8', '#6EC6CA', t, atm, Boolean(stageInfo.growth.currentSet));
            drawStageEffects(rect, LANDMARKS.voyage, '#F45D1C', '#E8B372', t + 1.1, atm, Boolean(stageInfo.voyage.currentSet));

            drawWindingQueue(rect, LANDMARKS.official, offQ, '#C8A97E', t, atm);
            drawWindingQueue(rect, LANDMARKS.artist, artQ, '#D85627', t, atm);

            drawSaleEffects(rect, now);
            drawVignette();
            updatePins(rect, stageInfo, offSum, artSum, offQ, artQ);

            rafId = global.requestAnimationFrame(renderFrame);
        }

        resize();
        syncCanvasTouchPolicy();
        global.addEventListener('resize', resize);
        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(resize).observe(container);
        }

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                active = false;
                if (rafId) {
                    global.cancelAnimationFrame(rafId);
                    rafId = null;
                }
            } else if (!active) {
                active = true;
                if (!rafId) {
                    rafId = global.requestAnimationFrame(renderFrame);
                }
            }
        });

        rafId = global.requestAnimationFrame(renderFrame);

        return { flyTo, zoomBy, resetView, resize, triggerSalePulse };
    }

    global.DriftOasisScene = { createScene };
})(window);
