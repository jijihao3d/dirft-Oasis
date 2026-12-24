/* ==========================================================================
   游離綠洲 DIRFT OASIS — Hipgnosis × Pink Floyd 超現實 3D 數位孿生場景引擎
   升級版：
   1. 解除頁面滾動劫持 (僅 Ctrl/Meta + 滾輪縮放；觸控 touch-action: pan-y)
   2. 補齊 page-Fullpic.jpg 核心神話地標：天際環狀行星漏斗漩渦、透空古羅馬石拱水道橋、
      沉水黑膠扇形金屬高光與浪花、古希臘大理石雕像剪影
   3. 36 點有機油畫起伏山丘與地中海尖頂絲柏樹叢
   4. 迷幻同心音浪環 (Cymatic Oscilloscope Rings) + 雙色液態探照光束 + 油畫暗角
   5. HTML 標牌全面 escapeHtml() 防護 + 手機窄螢幕分層防碰撞停靠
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

    function getAtmosphere(minutes) {
        // [minutes, skyTop, skyMid, skyLow, water, hillTop, hillMid, hillShadow, starAlpha, lampGlow, vortexTint]
        const keys = [
            [750,  '#1D4E62', '#529099', '#D6CFAF', '#164C5F', '#7A9642', '#526A2D', '#243419', 0.08, 0.30, '#8AC6C8'],
            [960,  '#1B4A5F', '#5C9296', '#DFC697', '#144456', '#728B3C', '#4A6228', '#203016', 0.14, 0.42, '#A4CFC4'],
            [1100, '#192638', '#6B3D46', '#CF7640', '#132D3A', '#56642D', '#35411D', '#162111', 0.50, 0.90, '#D47B6A'],
            [1215, '#091321', '#1D293B', '#3E3A47', '#0A1C27', '#293D26', '#182619', '#0B120C', 0.92, 1.00, '#6EC6CA'],
            [1350, '#050A12', '#101F2E', '#242A36', '#06121A', '#1E301F', '#101C13', '#070D09', 1.00, 1.00, '#72B8C2']
        ];
        if (minutes <= keys[0][0]) {
            const k = keys[0];
            return { skyTop: k[1], skyMid: k[2], skyLow: k[3], water: k[4], hillTop: k[5], hillMid: k[6], hillShadow: k[7], starAlpha: k[8], lampGlow: k[9], vortexTint: k[10] };
        }
        for (let i = 0; i < keys.length - 1; i += 1) {
            const k0 = keys[i];
            const k1 = keys[i + 1];
            if (minutes <= k1[0]) {
                const t = (minutes - k0[0]) / (k1[0] - k0[0]);
                return {
                    skyTop: lerpColor(k0[1], k1[1], t),
                    skyMid: lerpColor(k0[2], k1[2], t),
                    skyLow: lerpColor(k0[3], k1[3], t),
                    water: lerpColor(k0[4], k1[4], t),
                    hillTop: lerpColor(k0[5], k1[5], t),
                    hillMid: lerpColor(k0[6], k1[6], t),
                    hillShadow: lerpColor(k0[7], k1[7], t),
                    starAlpha: lerp(k0[8], k1[8], t),
                    lampGlow: lerp(k0[9], k1[9], t),
                    vortexTint: lerpColor(k0[10], k1[10], t)
                };
            }
        }
        const k = keys[keys.length - 1];
        return { skyTop: k[1], skyMid: k[2], skyLow: k[3], water: k[4], hillTop: k[5], hillMid: k[6], hillShadow: k[7], starAlpha: k[8], lampGlow: k[9], vortexTint: k[10] };
    }

    function createScene(options) {
        const container = options.container;
        const canvas = options.canvas;
        const pinsLayer = options.pinsLayer;
        const onNodeSelect = options.onNodeSelect || function () {};
        if (!container || !canvas || !pinsLayer) return null;

        const ctx = canvas.getContext('2d');
        let width = 1000;
        let height = 600;
        let dpr = Math.min(global.devicePixelRatio || 1, 2);

        const camera = { yaw: -0.32, pitch: 0.40, zoom: 1.0, targetX: 0, targetY: -8, targetZ: 0 };
        const goalCamera = Object.assign({}, camera);

        const CAMERA_PRESETS = {
            overview: { yaw: -0.32, pitch: 0.40, zoom: 1.0,  targetX: 0,    targetY: -8,  targetZ: 0 },
            growth:   { yaw: -0.58, pitch: 0.34, zoom: 1.48, targetX: -205, targetY: -36, targetZ: -105 },
            voyage:   { yaw:  0.46, pitch: 0.34, zoom: 1.48, targetX:  215, targetY: -36, targetZ: -80 },
            official: { yaw: -0.22, pitch: 0.38, zoom: 1.62, targetX: -115, targetY: -20, targetZ:  125 },
            artist:   { yaw:  0.24, pitch: 0.38, zoom: 1.62, targetX:  130, targetY: -20, targetZ:  135 }
        };

        const NODES = {
            growth:   { id: 'growth',   kind: 'stage', x: -205, y: 0, z: -105, pinOffsetY: -120 },
            voyage:   { id: 'voyage',   kind: 'stage', x:  215, y: 0, z: -80,  pinOffsetY: -120 },
            official: { id: 'official', kind: 'booth', x: -115, y: 0, z:  125, pinOffsetY: -96 },
            artist:   { id: 'artist',   kind: 'booth', x:  130, y: 0, z:  135, pinOffsetY: -96 }
        };

        // 36 點有機島嶼輪廓
        const islandPts = Array.from({ length: 36 }, (_, i) => {
            const ang = (i / 36) * Math.PI * 2;
            const mod = 1 + 0.08 * Math.sin(ang * 3 + 0.5) + 0.05 * Math.cos(ang * 5 - 0.8);
            return [Math.cos(ang) * 355 * mod, 0, Math.sin(ang) * 238 * mod];
        });

        const ridgeInnerPts = Array.from({ length: 28 }, (_, i) => {
            const ang = (i / 28) * Math.PI * 2;
            const mod = 1 + 0.1 * Math.sin(ang * 4 + 1.2);
            return [Math.cos(ang) * 255 * mod - 12, -2, Math.sin(ang) * 165 * mod - 6];
        });

        const stars = Array.from({ length: 110 }, (_, i) => ({
            u: ((i * 73.13 + 17) % 100) / 100,
            v: ((i * 41.7 + 9) % 56) / 100,
            r: 0.65 + (i % 5) * 0.42,
            phase: i * 1.37
        }));

        const floatingEyes = [
            { x: -315, y: -195, z: -235, s: 1.05, phase: 0.2 },
            { x: 18,   y: -222, z: -260, s: 1.28, phase: 1.9 },
            { x: 325,  y: -182, z: -225, s: 0.88, phase: 3.6 },
            { x: -135, y: -148, z: -305, s: 0.62, phase: 5.1 }
        ];

        // 地中海絲柏樹與灌木群
        const cypresses = [
            { x: -302, z: -28, h: 52, w: 9 },
            { x: -284, z: -12, h: 42, w: 7.5 },
            { x: -268, z: 48,  h: 46, w: 8 },
            { x: -232, z: 162, h: 48, w: 8.5 },
            { x: -168, z: -182, h: 50, w: 8.5 },
            { x: -146, z: -176, h: 38, w: 6.5 },
            { x: -102, z: -168, h: 36, w: 7 },
            { x: 142,  z: -164, h: 44, w: 8 },
            { x: 286,  z: -12, h: 54, w: 9.5 },
            { x: 270,  z: 70,  h: 44, w: 7.5 },
            { x: 238,  z: 166, h: 42, w: 8 },
            { x: 10,   z: 196, h: 38, w: 7 },
            { x: -26,  z: 192, h: 30, w: 6 },
            { x: 34,   z: -156, h: 36, w: 6.8 }
        ];

        const saleRipples = [];
        const salePopups = [];

        const pinElements = {};
        Object.keys(NODES).forEach((id) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'twin-pin twin-pin--' + id;
            btn.dataset.node = id;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                flyTo(id);
                onNodeSelect(id);
            });
            pinsLayer.appendChild(btn);
            pinElements[id] = btn;
        });

        function getResponsiveZoomFactor() {
            if (width < 460) return 0.56;
            if (width < 720) return 0.74;
            return 1.0;
        }

        function project(wx, wy, wz) {
            const dx = wx - camera.targetX;
            const dy = wy - camera.targetY;
            const dz = wz - camera.targetZ;

            const cosY = Math.cos(camera.yaw);
            const sinY = Math.sin(camera.yaw);
            const rx = dx * cosY - dz * sinY;
            const rz = dx * sinY + dz * cosY;

            const cosP = Math.cos(camera.pitch);
            const sinP = Math.sin(camera.pitch);
            const ry = dy * cosP - rz * sinP;
            const depth = dy * sinP + rz * cosP;

            const fov = 960;
            const effZoom = camera.zoom * getResponsiveZoomFactor();
            const camDist = 800 / effZoom;
            const scale = fov / Math.max(120, camDist + depth);

            return {
                x: width * 0.5 + rx * scale,
                y: height * (width < 520 ? 0.61 : 0.58) + ry * scale,
                scale,
                depth
            };
        }

        function drawPolygon3D(pts, fill, stroke, lineWidth) {
            ctx.beginPath();
            pts.forEach((p, idx) => {
                const pr = project(p[0], p[1], p[2]);
                if (idx === 0) ctx.moveTo(pr.x, pr.y);
                else ctx.lineTo(pr.x, pr.y);
            });
            ctx.closePath();
            if (fill) { ctx.fillStyle = fill; ctx.fill(); }
            if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
        }

        function drawCelestialVortex(t, atm) {
            // 左上巨型飛碟狀星雲漏斗（呼應 page-Fullpic.jpg）
            const drawVortex = (cx, cy, rw, rh, stemH, rot) => {
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(rot);
                ctx.globalAlpha = 0.24 + atm.starAlpha * 0.26;

                // 漏斗柱影
                const stemGrad = ctx.createLinearGradient(0, 0, 0, stemH);
                stemGrad.addColorStop(0, atm.vortexTint);
                stemGrad.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = stemGrad;
                ctx.beginPath();
                ctx.moveTo(-rw * 0.34, 0);
                ctx.quadraticCurveTo(-rw * 0.14, stemH * 0.55, -rw * 0.05, stemH);
                ctx.lineTo(rw * 0.05, stemH);
                ctx.quadraticCurveTo(rw * 0.14, stemH * 0.55, rw * 0.34, 0);
                ctx.closePath();
                ctx.fill();

                // 同心旋環
                for (let i = 0; i < 4; i += 1) {
                    const k = 1 - i * 0.21;
                    const pulse = Math.sin(t * 0.6 + i) * 0.04;
                    ctx.strokeStyle = i % 2 === 0 ? 'rgba(244, 240, 230, 0.55)' : atm.vortexTint;
                    ctx.lineWidth = 1.6 - i * 0.2;
                    ctx.beginPath();
                    ctx.ellipse(0, i * 2.5, rw * (k + pulse), rh * k, 0, 0, Math.PI * 2);
                    ctx.stroke();
                }
                ctx.restore();
            };

            const shift = camera.yaw * 36;
            drawVortex(width * 0.11 + shift * 0.4, height * 0.13, Math.min(130, width * 0.12), Math.min(28, height * 0.05), height * 0.22, -0.14);
            drawVortex(width * 0.87 + shift * 0.3, height * 0.17, Math.min(96, width * 0.095), Math.min(21, height * 0.04), height * 0.19, 0.12);
        }

        function drawSky(t, atm) {
            const grad = ctx.createLinearGradient(0, 0, 0, height * 0.7);
            grad.addColorStop(0, atm.skyTop);
            grad.addColorStop(0.52, atm.skyMid);
            grad.addColorStop(1, atm.skyLow);
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, width, height);

            // 銀河星雲帶與迷幻紫紅光暈
            ctx.save();
            ctx.globalAlpha = 0.22 + atm.starAlpha * 0.34;
            ctx.translate(width * 0.52, height * 0.21);
            ctx.rotate(-0.18);
            const mw = ctx.createRadialGradient(0, 0, 12, 0, 0, width * 0.55);
            mw.addColorStop(0, 'rgba(208, 238, 234, 0.48)');
            mw.addColorStop(0.38, 'rgba(200, 62, 107, 0.16)');
            mw.addColorStop(0.68, 'rgba(110, 168, 178, 0.16)');
            mw.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = mw;
            ctx.scale(1.65, 0.30);
            ctx.beginPath();
            ctx.arc(0, 0, width * 0.42, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            if (atm.starAlpha > 0.08) {
                stars.forEach((s) => {
                    const twinkle = 0.45 + 0.55 * Math.sin(t * 2.1 + s.phase);
                    ctx.fillStyle = 'rgba(244, 240, 230, ' + (atm.starAlpha * (0.28 + twinkle * 0.72)) + ')';
                    ctx.beginPath();
                    ctx.arc(s.u * width, s.v * height, s.r, 0, Math.PI * 2);
                    ctx.fill();
                });
            }

            drawCelestialVortex(t, atm);

            // 雙層遠山油畫剪影
            const parallax = camera.yaw * 78;
            ctx.fillStyle = atm.hillMid;
            ctx.globalAlpha = 0.34;
            ctx.beginPath();
            ctx.moveTo(0, height * 0.65);
            for (let x = -60; x <= width + 60; x += 42) {
                const ridge = Math.sin((x + parallax * 0.6) * 0.007) * 40 + Math.cos((x + parallax * 0.6) * 0.014) * 20;
                ctx.lineTo(x, height * 0.40 + ridge);
            }
            ctx.lineTo(width, height * 0.76);
            ctx.lineTo(0, height * 0.76);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = atm.hillShadow;
            ctx.globalAlpha = 0.56;
            ctx.beginPath();
            ctx.moveTo(0, height * 0.68);
            for (let x = -60; x <= width + 60; x += 46) {
                const ridge = Math.sin((x + parallax) * 0.0085 + 1.2) * 32 + Math.cos((x + parallax) * 0.019) * 16;
                ctx.lineTo(x, height * 0.46 + ridge);
            }
            ctx.lineTo(width, height * 0.76);
            ctx.lineTo(0, height * 0.76);
            ctx.closePath();
            ctx.fill();
            ctx.globalAlpha = 1;
        }

        function drawFloatingEyes(t, atm, hasLive) {
            floatingEyes.forEach((eye) => {
                const bobY = Math.sin(t * 0.9 + eye.phase) * 9;
                const pr = project(eye.x, eye.y + bobY, eye.z);
                if (pr.scale <= 0) return;
                const rx = 25 * eye.s * pr.scale;
                const ry = 13.5 * eye.s * pr.scale;

                ctx.save();
                ctx.translate(pr.x, pr.y);
                ctx.globalAlpha = 0.80 + atm.starAlpha * 0.16;

                const aura = ctx.createRadialGradient(0, 0, ry * 0.3, 0, 0, rx * 2.1);
                aura.addColorStop(0, hasLive ? 'rgba(110, 198, 202, 0.32)' : 'rgba(110, 198, 202, 0.2)');
                aura.addColorStop(0.6, 'rgba(200, 62, 107, 0.08)');
                aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, rx * 2.1, 0, Math.PI * 2);
                ctx.fill();

                // 杏仁眼輪廓
                ctx.beginPath();
                ctx.moveTo(-rx, 0);
                ctx.quadraticCurveTo(0, -ry * 1.6, rx, 0);
                ctx.quadraticCurveTo(0, ry * 1.6, -rx, 0);
                ctx.closePath();
                ctx.fillStyle = '#EFE9DC';
                ctx.fill();
                ctx.strokeStyle = 'rgba(200, 169, 126, 0.72)';
                ctx.lineWidth = Math.max(0.8, pr.scale * 1.25);
                ctx.stroke();

                // 翡翠綠虹膜隨音場脈動
                const pulse = hasLive ? 1 + 0.08 * Math.sin(t * 4.2 + eye.phase) : 1;
                const gx = clamp(-camera.yaw * 7, -rx * 0.22, rx * 0.22);
                const irisR = ry * 0.68 * pulse;
                ctx.fillStyle = '#2B6E58';
                ctx.beginPath();
                ctx.arc(gx, 0, irisR, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#0D1814';
                ctx.beginPath();
                ctx.arc(gx, 0, irisR * 0.44, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.arc(gx - irisR * 0.26, -irisR * 0.28, irisR * 0.2, 0, Math.PI * 2);
                ctx.fill();

                // 水青色淚珠
                const dropCycle = (t * 0.45 + eye.phase) % 1;
                const dropLen = ry * (0.95 + Math.sin(dropCycle * Math.PI) * 0.75);
                const tearGrad = ctx.createLinearGradient(0, ry * 0.4, 0, ry * 0.4 + dropLen);
                tearGrad.addColorStop(0, 'rgba(110, 198, 202, 0.94)');
                tearGrad.addColorStop(1, 'rgba(220, 248, 250, 0.78)');
                ctx.fillStyle = tearGrad;
                ctx.beginPath();
                ctx.moveTo(0, ry * 0.36);
                ctx.quadraticCurveTo(rx * 0.14, ry * 0.4 + dropLen * 0.74, 0, ry * 0.46 + dropLen);
                ctx.quadraticCurveTo(-rx * 0.14, ry * 0.4 + dropLen * 0.74, 0, ry * 0.36);
                ctx.fill();

                ctx.restore();
            });
        }

        function drawTerrain(t, atm) {
            const islandDeep = islandPts.map((p) => [p[0], 38, p[2]]);
            for (let i = 0; i < islandPts.length; i += 1) {
                const next = (i + 1) % islandPts.length;
                drawPolygon3D(
                    [islandPts[i], islandPts[next], islandDeep[next], islandDeep[i]],
                    i % 2 === 0 ? '#111913' : '#18241A',
                    'rgba(200,169,126,0.08)',
                    0.8
                );
            }

            // 有機起伏油畫島面 (三層等高色階)
            drawPolygon3D(islandPts, atm.hillShadow, 'rgba(200,169,126,0.32)', 1.2);
            drawPolygon3D(ridgeInnerPts, atm.hillMid, 'rgba(200,169,126,0.14)', 0.9);
            const sunlitPts = ridgeInnerPts.map((p) => [p[0] * 0.72 + 18, -3, p[2] * 0.68 - 10]);
            drawPolygon3D(sunlitPts, atm.hillTop, null, 0);

            // 羊皮紙石板小徑
            const paths = [
                [[-205, -2.5, -105], [-115, -2.5, 125]],
                [[215, -2.5, -80], [130, -2.5, 135]],
                [[-115, -2.5, 125], [130, -2.5, 135]],
                [[-115, -2.5, 125], [-40, -2.5, 15]],
                [[130, -2.5, 135], [55, -2.5, 10]]
            ];
            ctx.save();
            ctx.strokeStyle = 'rgba(226, 208, 172, 0.34)';
            ctx.lineCap = 'round';
            paths.forEach((seg) => {
                const a = project(seg[0][0], seg[0][1], seg[0][2]);
                const b = project(seg[1][0], seg[1][1], seg[1][2]);
                ctx.lineWidth = Math.max(4, 11 * ((a.scale + b.scale) * 0.5));
                ctx.beginPath();
                ctx.moveTo(a.x, a.y);
                ctx.lineTo(b.x, b.y);
                ctx.stroke();
            });
            ctx.restore();

            // 中央綠洲湖泊
            const lakePts = [];
            for (let i = 0; i < 28; i += 1) {
                const ang = (i / 28) * Math.PI * 2;
                const wav = 1 + 0.06 * Math.sin(ang * 3 + 0.4);
                lakePts.push([Math.cos(ang) * 120 * wav + 4, -3.2, Math.sin(ang) * 70 * wav - 18]);
            }
            drawPolygon3D(lakePts, atm.water, 'rgba(200, 169, 126, 0.4)', 1.4);

            // 湖心波紋
            const centerPr = project(4, -3.5, -18);
            for (let w = 0; w < 2; w += 1) {
                const wavePhase = (t * 0.5 + w * 0.5) % 1;
                ctx.save();
                ctx.strokeStyle = 'rgba(198, 236, 232, ' + (0.32 * (1 - wavePhase)) + ')';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.ellipse(centerPr.x, centerPr.y, (30 + wavePhase * 76) * centerPr.scale, (14 + wavePhase * 38) * centerPr.scale, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
        }

        function drawRomanAqueduct(wx, wz, spanCount) {
            const wUnit = 22;
            const hArch = 48;
            const baseMid = project(wx, 0, wz);
            const s = baseMid.scale;

            ctx.save();
            // de Chirico 式斜長夕陽暗影
            ctx.fillStyle = 'rgba(7, 12, 10, 0.34)';
            ctx.beginPath();
            ctx.moveTo(baseMid.x - (spanCount * wUnit * s) / 2, baseMid.y);
            ctx.lineTo(baseMid.x + (spanCount * wUnit * s) / 2, baseMid.y);
            ctx.lineTo(baseMid.x + (spanCount * wUnit * s) / 2 + 26 * s, baseMid.y + 12 * s);
            ctx.lineTo(baseMid.x - (spanCount * wUnit * s) / 2 + 26 * s, baseMid.y + 12 * s);
            ctx.closePath();
            ctx.fill();

            const totalW = spanCount * wUnit * s;
            const startX = baseMid.x - totalW * 0.5;
            const topY = baseMid.y - hArch * s;

            // 石拱門主體：挖出真正的半圓拱洞
            ctx.beginPath();
            ctx.rect(startX, topY, totalW, hArch * s);
            for (let i = 0; i < spanCount; i += 1) {
                const cx = startX + (i + 0.5) * wUnit * s;
                const holeR = wUnit * 0.31 * s;
                const holeTop = baseMid.y - hArch * 0.42 * s;
                ctx.moveTo(cx + holeR, baseMid.y);
                ctx.lineTo(cx + holeR, holeTop);
                ctx.arc(cx, holeTop, holeR, 0, Math.PI, true);
                ctx.lineTo(cx - holeR, baseMid.y);
                ctx.closePath();
            }
            ctx.fillStyle = '#C4B69C';
            ctx.fill('evenodd');
            ctx.strokeStyle = 'rgba(40, 32, 22, 0.48)';
            ctx.lineWidth = Math.max(0.8, s * 1.1);
            ctx.stroke();

            // 頂部石簷飾條
            ctx.fillStyle = '#DED1B8';
            ctx.fillRect(startX - 3 * s, topY - 4 * s, totalW + 6 * s, 5 * s);
            ctx.restore();
        }

        function drawSubmergedVinyl(t) {
            const c = project(4, -30, -18);
            const rOuter = 58 * c.scale;

            // 湖中巨型沉水 33⅓ RPM 黑膠
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.beginPath();
            ctx.rect(-rOuter * 1.35, -rOuter * 1.35, rOuter * 2.7, rOuter * 1.54);
            ctx.clip();

            ctx.fillStyle = '#0C0F10';
            ctx.beginPath();
            ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
            ctx.fill();

            // 雙扇形銀白金屬高光 (Conical Specular Sheen)
            const sheenAng = -0.7 + camera.yaw * 0.65 + Math.sin(t * 0.3) * 0.08;
            ctx.fillStyle = 'rgba(218, 236, 240, 0.16)';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, rOuter, sheenAng, sheenAng + 0.42);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, rOuter, sheenAng + Math.PI, sheenAng + Math.PI + 0.42);
            ctx.closePath();
            ctx.fill();

            // 細密音軌反光
            ctx.strokeStyle = 'rgba(210, 228, 232, 0.2)';
            ctx.lineWidth = 0.9;
            for (let g = 0.38; g <= 0.96; g += 0.085) {
                ctx.beginPath();
                ctx.arc(0, 0, rOuter * g, sheenAng - 0.1, sheenAng + 0.85);
                ctx.stroke();
            }

            // 赤陶橘中心圓標
            ctx.fillStyle = '#D85627';
            ctx.beginPath();
            ctx.arc(0, 0, rOuter * 0.33, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(244,240,230,0.65)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(0, 0, rOuter * 0.24, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#0C0F10';
            ctx.beginPath();
            ctx.arc(0, 0, rOuter * 0.075, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();

            // 入水處白色浪花泡沫線
            const waterY = c.y + rOuter * 0.19;
            ctx.save();
            ctx.strokeStyle = 'rgba(225, 244, 245, 0.65)';
            ctx.lineWidth = Math.max(1.2, 1.8 * c.scale);
            ctx.beginPath();
            for (let dx = -rOuter * 1.1; dx <= rOuter * 1.1; dx += 6) {
                const wave = Math.sin(dx * 0.18 + t * 2.8) * 1.8 * c.scale;
                if (dx === -rOuter * 1.1) ctx.moveTo(c.x + dx, waterY + wave);
                else ctx.lineTo(c.x + dx, waterY + wave);
            }
            ctx.stroke();
            ctx.restore();

            // 佇立黑膠旁的古希臘大理石雕像剪影
            const stBase = project(52, -3, -10);
            const ss = stBase.scale;
            ctx.save();
            ctx.translate(stBase.x, stBase.y);
            ctx.fillStyle = '#E6DECC';
            ctx.fillRect(-5 * ss, -6 * ss, 10 * ss, 6 * ss); // 基座
            ctx.beginPath();
            ctx.moveTo(-4 * ss, -6 * ss);
            ctx.lineTo(-3.2 * ss, -26 * ss);
            ctx.lineTo(-1.2 * ss, -34 * ss);
            ctx.arc(0, -37 * ss, 3 * ss, Math.PI, 0, false);
            ctx.lineTo(3.2 * ss, -24 * ss);
            ctx.lineTo(4.2 * ss, -6 * ss);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            // 真正的透空古羅馬水道橋
            drawRomanAqueduct(-72, -46, 3);
            drawRomanAqueduct(86, 12, 2);
        }

        function drawCypress(tree, atm) {
            const base = project(tree.x, -1, tree.z);
            const s = base.scale;
            const h = tree.h * s;
            const w = tree.w * s;
            ctx.save();
            ctx.strokeStyle = '#31261B';
            ctx.lineWidth = Math.max(1.2, 2.6 * s);
            ctx.beginPath();
            ctx.moveTo(base.x, base.y);
            ctx.lineTo(base.x, base.y - h * 0.28);
            ctx.stroke();

            // 火焰狀地中海絲柏尖頂
            ctx.fillStyle = atm.starAlpha > 0.6 ? '#172E22' : '#2E4C24';
            ctx.beginPath();
            ctx.moveTo(base.x, base.y - h);
            ctx.bezierCurveTo(base.x + w, base.y - h * 0.62, base.x + w * 1.1, base.y - h * 0.22, base.x, base.y - h * 0.14);
            ctx.bezierCurveTo(base.x - w * 1.1, base.y - h * 0.22, base.x - w, base.y - h * 0.62, base.x, base.y - h);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = atm.starAlpha > 0.6 ? '#244533' : '#4E7033';
            ctx.beginPath();
            ctx.moveTo(base.x - w * 0.1, base.y - h * 0.96);
            ctx.bezierCurveTo(base.x - w * 0.72, base.y - h * 0.6, base.x - w * 0.75, base.y - h * 0.28, base.x - w * 0.05, base.y - h * 0.22);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        function drawCymaticRings(cx, cy, rBase, colorHex, t, speed) {
            for (let k = 0; k < 4; k += 1) {
                const phase = (t * speed + k * 0.25) % 1;
                const rx = rBase * (1.02 + phase * 0.95);
                const ry = rx * 0.56;
                ctx.save();
                ctx.strokeStyle = rgba(colorHex, (1 - phase) * 0.65);
                ctx.lineWidth = 2.1 - phase * 1.1;
                ctx.beginPath();
                const steps = 40;
                for (let i = 0; i <= steps; i += 1) {
                    const ang = (i / steps) * Math.PI * 2;
                    const osc = k === 0 ? Math.sin(ang * 12 + t * 8) * 2.6 : 0;
                    const px = cx + Math.cos(ang) * (rx + osc);
                    const py = cy + Math.sin(ang) * (ry + osc * 0.5);
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.stroke();
                ctx.restore();
            }
        }

        function drawDualBeams(cx, cy, r, colorA, colorB, t, alpha) {
            const swayA = Math.sin(t * 0.9) * 0.18;
            const swayB = Math.cos(t * 0.75) * 0.18;
            const drawOne = (color, angle) => {
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(angle);
                const g = ctx.createLinearGradient(0, 0, 0, -r * 2.6);
                g.addColorStop(0, rgba(color, alpha));
                g.addColorStop(1, rgba(color, 0));
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(-r * 0.34, 0);
                ctx.lineTo(-r * 0.92, -r * 2.6);
                ctx.lineTo(r * 0.92, -r * 2.6);
                ctx.lineTo(r * 0.34, 0);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            };
            drawOne(colorA, swayA - 0.14);
            drawOne(colorB, swayB + 0.14);
        }

        function drawGrowthStage(t, atm, isLive) {
            const x = -205;
            const z = -105;
            const base = project(x, 0, z);
            const r = 60 * base.scale;

            const ringPts = [];
            for (let i = 0; i < 20; i += 1) {
                const a = (i / 20) * Math.PI * 2;
                ringPts.push([x + Math.cos(a) * 62, -6, z + Math.sin(a) * 52]);
            }
            drawPolygon3D(ringPts, '#22332D', isLive ? '#8AB8A8' : 'rgba(200,169,126,0.45)', isLive ? 2 : 1.2);

            if (isLive) {
                drawCymaticRings(base.x, base.y - 2 * base.scale, r, '#8AB8A8', t, 0.55);
            }

            const topPt = project(x, -64, z);
            ctx.save();
            const domeGrad = ctx.createRadialGradient(topPt.x, topPt.y + r * 0.25, r * 0.1, base.x, base.y - r * 0.3, r * 1.15);
            if (isLive) {
                domeGrad.addColorStop(0, 'rgba(182, 236, 218, 0.88)');
                domeGrad.addColorStop(0.55, 'rgba(62, 123, 107, 0.55)');
                domeGrad.addColorStop(1, 'rgba(20, 42, 36, 0.68)');
            } else {
                domeGrad.addColorStop(0, 'rgba(138, 184, 168, 0.35)');
                domeGrad.addColorStop(1, 'rgba(20, 36, 32, 0.65)');
            }
            ctx.fillStyle = domeGrad;
            ctx.beginPath();
            ctx.arc(base.x, base.y - 10 * base.scale, r * 0.94, Math.PI, 0, false);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#141B19';
            ctx.lineWidth = Math.max(1.2, 2.2 * base.scale);
            ctx.stroke();

            [-0.65, -0.32, 0, 0.32, 0.65].forEach((k) => {
                ctx.beginPath();
                ctx.moveTo(base.x + k * r * 0.92, base.y - 10 * base.scale);
                ctx.quadraticCurveTo(base.x + k * r * 0.55, topPt.y - 6 * base.scale, base.x, topPt.y - 2 * base.scale);
                ctx.strokeStyle = isLive ? 'rgba(220,245,235,0.58)' : 'rgba(20,27,25,0.75)';
                ctx.lineWidth = 1.2;
                ctx.stroke();
            });
            ctx.restore();

            if (isLive && atm.lampGlow > 0.25) {
                drawDualBeams(base.x, base.y - 22 * base.scale, r, '#8AB8A8', '#6EC6CA', t, 0.34 * atm.lampGlow);
            }
        }

        function drawVoyageStage(t, atm, isLive) {
            const x = 215;
            const z = -80;
            const base = project(x, 0, z);
            const r = 58 * base.scale;

            const ringPts = [];
            for (let i = 0; i < 20; i += 1) {
                const a = (i / 20) * Math.PI * 2;
                ringPts.push([x + Math.cos(a) * 62, -6, z + Math.sin(a) * 52]);
            }
            drawPolygon3D(ringPts, '#2D1E18', isLive ? '#F45D1C' : 'rgba(200,169,126,0.45)', isLive ? 2 : 1.2);

            if (isLive) {
                drawCymaticRings(base.x, base.y - 2 * base.scale, r, '#F45D1C', t, 0.72);
            }

            const vinylCenter = project(x, -44, z - 8);
            const vr = 50 * vinylCenter.scale;
            ctx.save();
            ctx.translate(vinylCenter.x, vinylCenter.y);
            ctx.fillStyle = '#0F1112';
            ctx.beginPath();
            ctx.arc(0, 0, vr, Math.PI, 0, false);
            ctx.lineTo(vr, 32 * vinylCenter.scale);
            ctx.lineTo(-vr, 32 * vinylCenter.scale);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = isLive ? '#F45D1C' : '#5E4638';
            ctx.lineWidth = Math.max(1.5, 2.5 * vinylCenter.scale);
            ctx.stroke();

            ctx.rotate(t * (isLive ? 2.1 : 0.35));
            ctx.fillStyle = isLive ? '#F45D1C' : '#9C4B2C';
            ctx.beginPath();
            ctx.arc(0, 0, vr * 0.38, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F4F0E6';
            ctx.beginPath();
            ctx.arc(0, -vr * 0.22, vr * 0.08, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#0F1112';
            ctx.beginPath();
            ctx.arc(0, 0, vr * 0.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            if (isLive && atm.lampGlow > 0.25) {
                drawDualBeams(base.x, base.y - 22 * base.scale, r, '#F45D1C', '#C83E6B', t + 1.4, 0.38 * atm.lampGlow);
            }
        }

        function drawQueueCrowd(cx, cz, count, accentHex, t) {
            const visible = Math.min(28, Math.max(0, count));
            for (let i = 0; i < visible; i += 1) {
                const row = Math.floor(i / 6);
                const col = i % 6;
                const sway = Math.sin(t * 2.3 + i * 1.1) * 1.5;
                const px = cx - 28 + col * 11 + (row % 2) * 5 + sway;
                const pz = cz + 42 + row * 12;
                const pr = project(px, -3, pz);
                ctx.save();
                ctx.fillStyle = rgba(accentHex, 0.92);
                ctx.beginPath();
                ctx.arc(pr.x, pr.y, Math.max(2.1, 3.6 * pr.scale), 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = 'rgba(244, 240, 230, 0.88)';
                ctx.beginPath();
                ctx.arc(pr.x, pr.y - 2.6 * pr.scale, Math.max(1.2, 1.9 * pr.scale), 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        function drawOfficialBooth(t, summary, queue) {
            const x = -115;
            const z = 125;
            const h = 38;
            const w = 44;
            const d = 32;

            drawPolygon3D(
                [[x - w, 0, z - d], [x + w, 0, z - d], [x + w, 0, z + d], [x - w, 0, z + d]],
                '#1B2621', 'rgba(200,169,126,0.52)', 1.2
            );
            const wallColor = queue.status === 'restocking'
                ? 'rgba(226, 155, 75, 0.45)'
                : (queue.status === 'closed' ? 'rgba(184, 74, 57, 0.35)' : 'rgba(200, 169, 126, 0.28)');
            drawPolygon3D([[x - w + 4, 0, z - d + 4], [x - w + 4, 0, z + d - 4], [x - w + 4, -h, z + d - 4], [x - w + 4, -h, z - d + 4]], 'rgba(30,45,38,0.82)', '#C8A97E', 1.1);
            drawPolygon3D([[x + w - 4, 0, z + d - 4], [x + w - 4, 0, z - d + 4], [x + w - 4, -h, z - d + 4], [x + w - 4, -h, z + d - 4]], 'rgba(22,36,30,0.86)', '#C8A97E', 1.1);
            drawPolygon3D([[x - w + 4, 0, z + d - 4], [x + w - 4, 0, z + d - 4], [x + w - 4, -h, z + d - 4], [x - w + 4, -h, z + d - 4]], wallColor, '#E2C99A', 1.4);

            const ridgeA = [x - w, -h - 24, z];
            const ridgeB = [x + w, -h - 24, z];
            drawPolygon3D([[x - w, -h, z - d], [x + w, -h, z - d], ridgeB, ridgeA], 'rgba(138, 184, 168, 0.52)', '#C8A97E', 1.2);
            drawPolygon3D([[x - w, -h, z + d], [x + w, -h, z + d], ridgeB, ridgeA], 'rgba(200, 169, 126, 0.58)', '#F4F0E6', 1.2);

            const roofMid = project(x, -h - 32, z);
            const ringColor = summary.healthRatio > 0.45 ? '#7DB89E' : (summary.healthRatio > 0.2 ? '#E29B4B' : '#C95B49');
            ctx.save();
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.ellipse(roofMid.x, roofMid.y, 18 * roofMid.scale, 8 * roofMid.scale, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            drawQueueCrowd(x, z, queue.peopleCount, '#C8A97E', t);
        }

        function drawArtistBooth(t, summary, queue, hasLiveBand) {
            const x = 130;
            const z = 135;
            const h = 34;
            const w = 48;
            const d = 30;

            drawPolygon3D(
                [[x - w, 0, z - d], [x + w, 0, z - d], [x + w, 0, z + d], [x - w, 0, z + d]],
                '#29221D', hasLiveBand ? '#F45D1C' : 'rgba(200,169,126,0.45)', hasLiveBand ? 1.8 : 1.2
            );
            const frontFill = queue.status === 'closed' ? 'rgba(184,74,57,0.38)' : (hasLiveBand ? 'rgba(216, 86, 39, 0.58)' : 'rgba(184, 122, 82, 0.42)');
            drawPolygon3D([[x + w - 3, 0, z + d - 4], [x + w - 3, 0, z - d + 4], [x + w - 3, -h, z - d + 4], [x + w - 3, -h, z + d - 4]], '#35261F', '#C8A97E', 1.1);
            drawPolygon3D([[x - w + 3, 0, z + d - 4], [x + w - 3, 0, z + d - 4], [x + w - 3, -h, z + d - 4], [x - w + 3, -h, z + d - 4]], frontFill, '#E2C99A', 1.4);
            drawPolygon3D([[x - w, -h, z - d], [x + w, -h, z - d], [x + w, -h, z + d], [x - w, -h, z + d]], '#4A2B1D', '#F45D1C', 1.3);

            const topMid = project(x, -h - 22, z);
            const br = 16 * topMid.scale;
            ctx.save();
            ctx.fillStyle = '#0D1011';
            ctx.beginPath();
            ctx.arc(topMid.x, topMid.y, br, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = hasLiveBand ? '#F45D1C' : '#C8A97E';
            ctx.beginPath();
            ctx.arc(topMid.x, topMid.y, br * 0.45, 0, Math.PI * 2);
            ctx.fill();
            if (hasLiveBand) {
                const p = (t * 1.4) % 1;
                ctx.strokeStyle = 'rgba(244, 93, 28, ' + (0.75 * (1 - p)) + ')';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(topMid.x, topMid.y, br * (1.1 + p * 0.8), 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();

            drawQueueCrowd(x, z, queue.peopleCount, '#F45D1C', t);
        }

        function drawSaleEffects(now) {
            for (let i = saleRipples.length - 1; i >= 0; i -= 1) {
                const ef = saleRipples[i];
                const age = (now - ef.createdAt) / 1400;
                if (age >= 1) { saleRipples.splice(i, 1); continue; }
                const node = NODES[ef.boothId];
                const pr = project(node.x, -8, node.z);
                ctx.save();
                ctx.strokeStyle = rgba(ef.color, 0.92 * (1 - age));
                ctx.lineWidth = 3.2 * (1 - age * 0.5);
                ctx.beginPath();
                ctx.ellipse(pr.x, pr.y, (28 + age * 86) * pr.scale, (16 + age * 46) * pr.scale, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            for (let i = salePopups.length - 1; i >= 0; i -= 1) {
                const pop = salePopups[i];
                const age = (now - pop.createdAt) / 1800;
                if (age >= 1) { salePopups.splice(i, 1); continue; }
                const node = NODES[pop.boothId];
                const pr = project(node.x, -78 - age * 46, node.z);
                ctx.save();
                ctx.globalAlpha = 1 - Math.pow(age, 1.8);
                ctx.font = '700 ' + Math.max(12, Math.round(14 * pr.scale)) + 'px "Space Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = '#070B09';
                ctx.fillText(pop.text, pr.x + 1, pr.y + 1);
                ctx.fillStyle = pop.color;
                ctx.fillText(pop.text, pr.x, pr.y);
                ctx.restore();
            }
        }

        function drawVignette() {
            const vig = ctx.createRadialGradient(
                width * 0.5, height * 0.5, Math.min(width, height) * 0.34,
                width * 0.5, height * 0.5, Math.max(width, height) * 0.72
            );
            vig.addColorStop(0, 'rgba(0,0,0,0)');
            vig.addColorStop(1, 'rgba(4,7,6,0.52)');
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, width, height);
        }

        function updatePins(stageInfo, offSum, artSum, offQ, artQ) {
            const isNarrow = width < 560;
            const setPin = (id, html, isAlert) => {
                const el = pinElements[id];
                const node = NODES[id];
                const pr = project(node.x, node.pinOffsetY, node.z);
                const padX = isNarrow ? 76 : 98;
                let cx = clamp(pr.x, padX, width - padX);
                let cy = clamp(pr.y, isNarrow ? 98 : 88, height - (isNarrow ? 18 : 22));
                if (isNarrow) {
                    if (id === 'growth') { cx = Math.max(76, width * 0.25); cy = 136; }
                    if (id === 'voyage') { cx = Math.min(width - 78, width * 0.75); cy = 136; }
                    if (id === 'official') { cx = Math.max(82, width * 0.27); cy = height - 18; }
                    if (id === 'artist') { cx = Math.min(width - 82, width * 0.73); cy = height - 18; }
                }
                el.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) translate(-50%, -100%)';
                el.style.zIndex = String(Math.max(1, Math.round(1000 - pr.depth)));
                if (el.dataset.lastHtml !== html) {
                    el.innerHTML = html;
                    el.dataset.lastHtml = html;
                }
                el.classList.toggle('is-alert', Boolean(isAlert));
            };

            const g = stageInfo.growth;
            const gHtml = g.currentSet
                ? '<span class="pin-eyebrow pin-eyebrow--growth"><i></i>LIVE 滋長舞台</span><strong class="pin-title">' + escapeHtml(g.currentSet.band) + '</strong>'
                : '<span class="pin-eyebrow pin-eyebrow--idle">滋長 · ' + escapeHtml(g.phaseLabel) + '</span><strong class="pin-title">' + (g.nextSet ? '下一場 ' + STORE.formatTime(g.nextSet.start) : '今日已落幕') + '</strong>';
            setPin('growth', gHtml, Boolean(g.currentSet));

            const v = stageInfo.voyage;
            const vHtml = v.currentSet
                ? '<span class="pin-eyebrow pin-eyebrow--voyage"><i></i>LIVE 遠行舞台</span><strong class="pin-title">' + escapeHtml(v.currentSet.band) + '</strong>'
                : '<span class="pin-eyebrow pin-eyebrow--idle">遠行 · ' + escapeHtml(v.phaseLabel) + '</span><strong class="pin-title">' + (v.nextSet ? '下一場 ' + STORE.formatTime(v.nextSet.start) : '今日已落幕') + '</strong>';
            setPin('voyage', vHtml, Boolean(v.currentSet));

            const offDot = offSum.soldout > 0 ? 'soldout' : (offSum.low > 0 ? 'low' : 'plenty');
            const offHtml =
                '<span class="pin-eyebrow pin-eyebrow--brass"><span class="pin-dot pin-dot--' + offDot + '"></span>游離溫室 · 官方</span>' +
                '<strong class="pin-title">' + (offQ.status === 'closed' ? '暫停營業' : '排隊 ' + offQ.peopleCount + ' 人 · 約 ' + offQ.waitMinutes + ' 分') + '</strong>';
            setPin('official', offHtml, offSum.soldout > 0 || offQ.status === 'closed');

            const hasLive = stageInfo.activeBands.size > 0;
            const artHtml =
                '<span class="pin-eyebrow pin-eyebrow--voyage">' + (hasLive ? '<i></i>演出團熱賣' : '聲波拱廊 · 樂團') + '</span>' +
                '<strong class="pin-title">' + (artQ.status === 'closed' ? '暫停營業' : '排隊 ' + artQ.peopleCount + ' 人 · 約 ' + artQ.waitMinutes + ' 分') + '</strong>';
            setPin('artist', artHtml, hasLive || artQ.status === 'closed');
        }

        function resize() {
            const rect = container.getBoundingClientRect();
            width = Math.max(320, Math.floor(rect.width));
            height = Math.max(380, Math.floor(rect.height));
            dpr = Math.min(global.devicePixelRatio || 1, 2);
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            canvas.style.width = width + 'px';
            canvas.style.height = height + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        function flyTo(presetId) {
            const preset = CAMERA_PRESETS[presetId] || CAMERA_PRESETS.overview;
            goalCamera.yaw = preset.yaw;
            goalCamera.pitch = preset.pitch;
            goalCamera.zoom = preset.zoom;
            goalCamera.targetX = preset.targetX;
            goalCamera.targetY = preset.targetY;
            goalCamera.targetZ = preset.targetZ;
        }

        function zoomBy(delta) {
            goalCamera.zoom = clamp(goalCamera.zoom + delta, 0.78, 1.9);
        }

        function resetView() {
            flyTo('overview');
        }

        function triggerSalePulse(event) {
            if (!event || !NODES[event.boothId]) return;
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

        // 水平/拖曳環繞 (不劫持垂直頁面捲動)
        let dragging = false;
        let lastX = 0;
        let lastY = 0;

        canvas.addEventListener('pointerdown', (e) => {
            dragging = true;
            lastX = e.clientX;
            lastY = e.clientY;
            canvas.setPointerCapture(e.pointerId);
            canvas.style.cursor = 'grabbing';
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;
            goalCamera.yaw = clamp(goalCamera.yaw - dx * 0.0055, -1.25, 1.25);
            goalCamera.pitch = clamp(goalCamera.pitch + dy * 0.0042, 0.22, 0.85);
        });

        const endDrag = () => {
            dragging = false;
            canvas.style.cursor = 'grab';
        };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);

        // 解除滾動劫持：僅按住 Ctrl / Meta 時縮放 3D 鏡頭，一般滾輪順暢捲動網頁
        canvas.addEventListener('wheel', (e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            goalCamera.zoom = clamp(goalCamera.zoom - e.deltaY * 0.0018, 0.78, 1.9);
        }, { passive: false });

        STORE.onSale((ev) => triggerSalePulse(ev));

        let rafId = null;
        let active = true;
        const startPerf = performance.now();

        function renderFrame(now) {
            if (!active) return;
            const t = (now - startPerf) * 0.001;

            camera.yaw = lerp(camera.yaw, goalCamera.yaw, 0.08);
            camera.pitch = lerp(camera.pitch, goalCamera.pitch, 0.08);
            camera.zoom = lerp(camera.zoom, goalCamera.zoom, 0.08);
            camera.targetX = lerp(camera.targetX, goalCamera.targetX, 0.08);
            camera.targetY = lerp(camera.targetY, goalCamera.targetY, 0.08);
            camera.targetZ = lerp(camera.targetZ, goalCamera.targetZ, 0.08);

            const st = STORE.getState();
            const stageInfo = STORE.getStageStatus(st.clock.day, st.clock.minutes);
            const offSum = STORE.getBoothSummary('official');
            const artSum = STORE.getBoothSummary('artist');
            const offQ = STORE.getBoothQueue('official');
            const artQ = STORE.getBoothQueue('artist');
            const atm = getAtmosphere(st.clock.minutes);

            drawSky(t, atm);
            drawFloatingEyes(t, atm, stageInfo.activeBands.size > 0);
            drawTerrain(t, atm);

            const drawables = [
                { d: project(4, -20, -18).depth, fn: () => drawSubmergedVinyl(t) },
                { d: project(-205, 0, -105).depth, fn: () => drawGrowthStage(t, atm, Boolean(stageInfo.growth.currentSet)) },
                { d: project(215, 0, -80).depth, fn: () => drawVoyageStage(t, atm, Boolean(stageInfo.voyage.currentSet)) },
                { d: project(-115, 0, 125).depth, fn: () => drawOfficialBooth(t, offSum, offQ) },
                { d: project(130, 0, 135).depth, fn: () => drawArtistBooth(t, artSum, artQ, stageInfo.activeBands.size > 0) }
            ];
            cypresses.forEach((tr) => {
                drawables.push({ d: project(tr.x, 0, tr.z).depth, fn: () => drawCypress(tr, atm) });
            });
            drawables.sort((a, b) => b.d - a.d);
            drawables.forEach((item) => item.fn());

            drawSaleEffects(now);
            drawVignette();
            updatePins(stageInfo, offSum, artSum, offQ, artQ);

            rafId = global.requestAnimationFrame(renderFrame);
        }

        resize();
        global.addEventListener('resize', resize);
        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(resize).observe(container);
        }

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                active = false;
                if (rafId) global.cancelAnimationFrame(rafId);
            } else {
                active = true;
                rafId = global.requestAnimationFrame(renderFrame);
            }
        });

        rafId = global.requestAnimationFrame(renderFrame);

        return { flyTo, zoomBy, resetView, resize, triggerSalePulse };
    }

    global.DriftOasisScene = { createScene };
})(window);
