/* ==========================================================================
   游離綠洲 DIRFT OASIS — 數位孿生權威資料層 (雙日時刻表 × 官方/樂團周邊目錄)
   100% 對齊 img/timeTable-01 1.png (Day 1) 與 img/timeTable-02 1.png (Day 2)
   ========================================================================== */
(function (global) {
    'use strict';

    const STAGES = {
        growth: {
            id: 'growth',
            name: '滋長舞台',
            enName: 'GROWTH STAGE',
            color: '#8AB8A8',
            deepColor: '#2D6A5B',
            glowColor: 'rgba(138, 184, 168, 0.45)',
            motif: '沉水黑膠 × 青苔古石拱海灣',
            location: '西側古石拱海灣'
        },
        voyage: {
            id: 'voyage',
            name: '遠行舞台',
            enName: 'VOYAGE STAGE',
            color: '#F45D1C',
            deepColor: '#B84318',
            glowColor: 'rgba(244, 93, 28, 0.45)',
            motif: '巨型赤陶黑膠 × 希臘女神雕像岸',
            location: '東側雕像湖灣'
        }
    };

    const BOOTHS = {
        official: {
            id: 'official',
            code: 'POS #01',
            name: '游離溫室',
            shortRole: '官方周邊',
            fullName: '官方周邊 · 游離溫室',
            enName: 'OFFICIAL MERCH PAVILION',
            accent: '#C8A97E',
            location: '中央石拱草坡土徑',
            tagline: '主視覺延伸典藏選物 · 中央海灣石拱岸畔旗艦攤',
            baseWaitPerPerson: 0.36
        },
        artist: {
            id: 'artist',
            code: 'POS #02',
            name: '聲波拱廊',
            shortRole: '樂團周邊',
            fullName: '樂團周邊 · 聲波拱廊',
            enName: 'ARTIST MERCH BAZAAR',
            accent: '#D85627',
            location: '東側草坡黑膠露台',
            tagline: '17 組參演樂團限定彩膠 / 卡帶 / 巡迴周邊寄售',
            baseWaitPerPerson: 0.38
        }
    };

    const CLOCK_BOUNDS = {
        min: 12 * 60 + 30, // 12:30 (750)
        max: 22 * 60 + 30, // 22:30 (1350)
        defaultDay: 1,
        defaultMinutes: 18 * 60 + 20 // 18:20 (1100) — 夕暮尖峰 + 遠行舞台演出中
    };

    const TIME_PRESETS = [
        { label: '開場午後', time: '13:15', day: 1, minutes: 13 * 60 + 15, mood: '晨光油畫' },
        { label: '光影交錯', time: '16:20', day: 1, minutes: 16 * 60 + 20, mood: '晴空微風' },
        { label: '夕暮尖峰', time: '18:20', day: 1, minutes: 18 * 60 + 20, mood: '赤陶黃昏' },
        { label: '星雲夜場', time: '21:15', day: 1, minutes: 21 * 60 + 15, mood: '星雲銀河' }
    ];

    /* 演出時間皆以分鐘儲存：每場整點開演至 :55，最後 5 分鐘為換場調音 */
    const SCHEDULE = [
        // ── DAY 01 ──
        {
            id: 'd1-g1',
            day: 1,
            stage: 'growth',
            start: 13 * 60,
            end: 13 * 60 + 55,
            band: '臭豆腐交響樂',
            genre: 'Experimental Post-Rock',
            image: 'img/artist-1 1.jpg',
            note: '開場霧氣弦樂與噪音吉他的奇異對話'
        },
        {
            id: 'd1-v1',
            day: 1,
            stage: 'voyage',
            start: 14 * 60,
            end: 14 * 60 + 55,
            band: 'The Cheap Romance',
            genre: 'Shoegaze / Dream Pop',
            image: 'img/artist-3 1.jpg',
            note: '層層疊疊的延遲音牆揭開湖畔午後'
        },
        {
            id: 'd1-g2',
            day: 1,
            stage: 'growth',
            start: 15 * 60,
            end: 15 * 60 + 55,
            band: '泡麵幫交響樂',
            genre: 'Math Rock / Art Punk',
            image: 'img/artist-2 1.jpg',
            note: '不規則拍號與急促鼓點的溫室暴動'
        },
        {
            id: 'd1-v2',
            day: 1,
            stage: 'voyage',
            start: 16 * 60,
            end: 16 * 60 + 55,
            band: 'Keyboard Smashers',
            genre: 'Synth-Punk / Krautrock',
            image: 'img/artist-5 1.jpg',
            note: '類比合成器與催眠貝斯線的遠行加速'
        },
        {
            id: 'd1-g3',
            day: 1,
            stage: 'growth',
            start: 17 * 60,
            end: 17 * 60 + 55,
            band: 'The Awkward Silence',
            genre: 'Ambient Indie',
            image: 'img/artist-4 1.jpg',
            note: '夕陽斜照下的呢喃吟唱與留白美學'
        },
        {
            id: 'd1-v3',
            day: 1,
            stage: 'voyage',
            start: 18 * 60,
            end: 18 * 60 + 55,
            band: '半價壽司俱樂部',
            genre: 'Psychedelic City Funk',
            image: 'img/artist-8 1.jpg',
            note: '黃昏尖峰派對！迷幻律動點燃赤陶舞台'
        },
        {
            id: 'd1-g4',
            day: 1,
            stage: 'growth',
            start: 19 * 60,
            end: 19 * 60 + 55,
            band: '壞',
            genre: 'Industrial Noise Rock',
            image: 'img/artist-6 1.jpg',
            note: '入夜後的低頻震動與極簡燈光裝置'
        },
        {
            id: 'd1-v4',
            day: 1,
            stage: 'voyage',
            start: 20 * 60,
            end: 20 * 60 + 55,
            band: '隔壁老王與他的影子',
            genre: 'Psychedelic Folk',
            image: 'img/artist-10 1.jpg',
            note: '銀河浮現時的迷幻民謠說書場次'
        },
        {
            id: 'd1-g5',
            day: 1,
            stage: 'growth',
            start: 21 * 60,
            end: 21 * 60 + 55,
            band: '悲傷的青蛙',
            genre: 'Melancholic Post-Wave',
            image: 'img/artist-11 1.jpg',
            note: '首日壓軸：星夜溫室裡的濕潤聲響'
        },

        // ── DAY 02 ──
        {
            id: 'd2-g1',
            day: 2,
            stage: 'growth',
            start: 13 * 60,
            end: 13 * 60 + 55,
            band: '悲傷的青蛙',
            genre: 'Morning Mist Acoustic Set',
            image: 'img/artist-11 1.jpg',
            note: '次日限定特別場：不插電晨霧編曲'
        },
        {
            id: 'd2-v1',
            day: 2,
            stage: 'voyage',
            start: 14 * 60,
            end: 14 * 60 + 55,
            band: 'Fragments of Dawn',
            genre: 'Cinematic Post-Rock',
            image: 'img/artist-9 1.png',
            note: '電影感史詩吉他緩緩推進湖面波紋'
        },
        {
            id: 'd2-g2',
            day: 2,
            stage: 'growth',
            start: 15 * 60,
            end: 15 * 60 + 55,
            band: '塑膠袋聖歌',
            genre: 'Avant-Folk',
            image: 'img/artist-12 1.jpg',
            note: '取樣環境聲響與聖詠合聲的前衛實驗'
        },
        {
            id: 'd2-v2',
            day: 2,
            stage: 'voyage',
            start: 16 * 60,
            end: 16 * 60 + 55,
            band: '夜行微光',
            genre: 'Chillwave / Electronic',
            image: 'img/artist-6 1.jpg',
            note: '輕盈碎拍與霧感鍵盤的漂浮時刻'
        },
        {
            id: 'd2-g3',
            day: 2,
            stage: 'growth',
            start: 17 * 60,
            end: 17 * 60 + 55,
            band: '鹹酥雞末世論',
            genre: 'Garage Grunge',
            image: 'img/artist-8 1.jpg',
            note: '荒誕幽默卻拳拳到肉的車庫搖滾'
        },
        {
            id: 'd2-v3',
            day: 2,
            stage: 'voyage',
            start: 18 * 60,
            end: 18 * 60 + 55,
            band: '透明身體',
            genre: 'Ethereal Synth-Pop',
            image: 'img/artist-4 1.jpg',
            note: '夕暮折射下的空靈電子流行篇章'
        },
        {
            id: 'd2-g4',
            day: 2,
            stage: 'growth',
            start: 19 * 60,
            end: 19 * 60 + 55,
            band: '黑色隧道',
            genre: 'Darkwave / Post-Punk',
            image: 'img/artist-3 1.jpg',
            note: '冷冽鼓機與厚重貝斯劃開夜色'
        },
        {
            id: 'd2-v4',
            day: 2,
            stage: 'voyage',
            start: 20 * 60,
            end: 20 * 60 + 55,
            band: 'Glass Horizon',
            genre: 'Cosmic Shoegaze',
            image: 'img/artist-7 1.jpg',
            note: '折射星雲光的宇宙系瞪鞋音牆'
        },
        {
            id: 'd2-g5',
            day: 2,
            stage: 'growth',
            start: 21 * 60,
            end: 21 * 60 + 55,
            band: 'The Distant Echo',
            genre: 'Ambient Electronic Finale',
            image: 'img/artist-5 1.jpg',
            note: '閉幕演出：意識憑聲音出走，靈魂在遠方生長'
        }
    ];

    /* ── 周邊商品初始目錄：官方周邊溫室 6 款 + 樂團周邊拱廊 17 款 ── */
    const INITIAL_PRODUCTS = [
        // ═══ 官方周邊溫室 (Official Merch Pavilion) ═══
        {
            id: 'off-tee',
            booth: 'official',
            category: '服飾 APPAREL',
            name: '「凝視之淚」重磅水洗落肩 Tee',
            shortName: '凝視之淚 Tee',
            spec: '10.8oz 炭黑水洗棉 · M / L / XL',
            story: '延伸主視覺流淚之眼、沉水黑膠與古典石拱構圖，採多色手工仿舊網版印刷。',
            price: 1280,
            image: 'img/merch/official-tee.jpg',
            initialStock: 54,
            maxStock: 80,
            lowThreshold: 18,
            initialSold: 26,
            featured: true
        },
        {
            id: 'off-towel',
            booth: 'official',
            category: '應援 TOWEL',
            name: '「綠洲殘垣」雙面緹花長毛巾',
            shortName: '綠洲殘垣毛巾',
            spec: '110 × 22 cm · 青瓷綠 / 赤陶橘雙色',
            story: '將植物園玻璃穹頂線條與黑膠波紋織入厚磅純棉毛巾，夜晚微涼亦可作披肩。',
            price: 580,
            image: 'img/merch/official-towel.jpg',
            initialStock: 11,
            maxStock: 100,
            lowThreshold: 20,
            initialSold: 89,
            featured: true
        },
        {
            id: 'off-tote',
            booth: 'official',
            category: '袋包 BAG',
            name: '「意識出走」沉水黑膠重磅帆布袋',
            shortName: '黑膠帆布袋',
            spec: '16oz 原色 × 墨綠拼接 · 可裝 12 吋黑膠',
            story: '正面點綴赤陶橘黑膠圓標刺繡與流淚之眼織標，專為收藏黑膠與戰利品打造。',
            price: 780,
            image: 'img/merch/official-tote.jpg',
            initialStock: 38,
            maxStock: 60,
            lowThreshold: 12,
            initialSold: 22,
            featured: false
        },
        {
            id: 'off-bottle',
            booth: 'official',
            category: '器物 OBJECT',
            name: '「溫室星雲」雙層玻璃隨行水壺',
            shortName: '溫室隨行水壺',
            spec: '500 ml 煙燻森綠 · 古銅提把扣環',
            story: '瓶身環繞金色玻璃溫室穹頂細線與星雲漸層，擎天崗現場免費補水站專用。',
            price: 890,
            image: 'img/merch/official-bottle.jpg',
            initialStock: 8,
            maxStock: 50,
            lowThreshold: 12,
            initialSold: 42,
            featured: false
        },
        {
            id: 'off-pins',
            booth: 'official',
            category: '典藏 COLLECTIBLE',
            name: '「游離祭典」古銅浮雕徽章三入組',
            shortName: '古銅徽章三入組',
            spec: '黑絲絨收藏盒 · 琺瑯 × 仿舊古銅',
            story: '收錄流淚之眼、赤陶黑膠與青苔石拱門三枚立體鑄造徽章，現場首批配額已完售。',
            price: 650,
            image: 'img/merch/official-pins.jpg',
            initialStock: 0,
            maxStock: 60,
            lowThreshold: 10,
            initialSold: 60,
            featured: true
        },
        {
            id: 'off-hat',
            booth: 'official',
            category: '帽飾 HEADWEAR',
            name: '「擎天迷霧」山系防潑水漁夫帽',
            shortName: '山系漁夫帽',
            spec: '苔蘚橄欖綠 · 雙面異材質印花內裡',
            story: '專為陽明山陣雨與黃昏強風設計，翻起帽沿可見超現實雲彩油畫內裡。',
            price: 980,
            image: 'img/merch/official-hat.jpg',
            initialStock: 31,
            maxStock: 50,
            lowThreshold: 10,
            initialSold: 19,
            featured: false
        },

        // ═══ 樂團周邊拱廊 (Artist Merch Bazaar — 17 組參演樂團各 1 款) ═══
        {
            id: 'art-stinky',
            booth: 'artist',
            band: '臭豆腐交響樂',
            category: '7" 彩膠 VINYL',
            name: '《發酵序曲》限量青瓷綠 7" 彩膠',
            shortName: '發酵序曲 7"彩膠',
            spec: '手工編號 150 張 · 附樂手手寫內頁',
            price: 750,
            image: 'img/merch/band-vinyl.jpg',
            bandImage: 'img/artist-1 1.jpg',
            initialStock: 26,
            maxStock: 50,
            lowThreshold: 10,
            initialSold: 24
        },
        {
            id: 'art-cheap',
            booth: 'artist',
            band: 'The Cheap Romance',
            category: '卡帶 CASSETTE',
            name: '《Cheap Dreams》琥珀透明卡帶',
            shortName: 'Cheap Dreams 卡帶',
            spec: 'DOLBY 類比灌錄 · 折頁歌詞海報',
            price: 420,
            image: 'img/merch/band-cassette.jpg',
            bandImage: 'img/artist-3 1.jpg',
            initialStock: 9,
            maxStock: 40,
            lowThreshold: 10,
            initialSold: 31
        },
        {
            id: 'art-noodle',
            booth: 'artist',
            band: '泡麵幫交響樂',
            category: '服飾 APPAREL',
            name: '「三分鐘宇宙」重磅白字應援 Tee',
            shortName: '三分鐘宇宙 Tee',
            spec: 'L / XL · 背面完整巡迴場次表',
            price: 980,
            image: 'img/merch/official-tee.jpg',
            bandImage: 'img/artist-2 1.jpg',
            initialStock: 22,
            maxStock: 45,
            lowThreshold: 10,
            initialSold: 23
        },
        {
            id: 'art-keyboard',
            booth: 'artist',
            band: 'Keyboard Smashers',
            category: '周邊 ACCESSORY',
            name: '「Broken Esc」機械鍵帽鑰匙圈組',
            shortName: '鍵帽鑰匙圈組',
            spec: 'PBT 熱昇華工藝 · 限量現場版本',
            price: 380,
            image: 'img/merch/official-pins.jpg',
            bandImage: 'img/artist-5 1.jpg',
            initialStock: 18,
            maxStock: 50,
            lowThreshold: 10,
            initialSold: 32
        },
        {
            id: 'art-awkward',
            booth: 'artist',
            band: 'The Awkward Silence',
            category: 'ZINE 刊物',
            name: '《留白對話錄》雙色孔版攝影集',
            shortName: '留白對話錄 Zine',
            spec: 'A5 精裝 · 64 頁現場底片紀錄',
            price: 480,
            image: 'img/merch/band-cassette.jpg',
            bandImage: 'img/artist-4 1.jpg',
            initialStock: 14,
            maxStock: 35,
            lowThreshold: 8,
            initialSold: 21
        },
        {
            id: 'art-sushi',
            booth: 'artist',
            band: '半價壽司俱樂部',
            category: '7" 彩膠 VINYL',
            name: '《Evening Discount》迷幻彩膠',
            shortName: '半價壽司 7"彩膠',
            spec: '赤陶橘中心標 · 首刷現場限定版',
            price: 850,
            image: 'img/merch/band-vinyl.jpg',
            bandImage: 'img/artist-8 1.jpg',
            initialStock: 12,
            maxStock: 50,
            lowThreshold: 15,
            initialSold: 38
        },
        {
            id: 'art-bad',
            booth: 'artist',
            band: '壞',
            category: '卡帶 CASSETTE',
            name: '《工業回聲 #04》現場噪音卡帶',
            shortName: '工業回聲卡帶',
            spec: '單聲道粗糙錄音 · 附鐵盒包裝',
            price: 450,
            image: 'img/merch/band-cassette.jpg',
            bandImage: 'img/artist-6 1.jpg',
            initialStock: 6,
            maxStock: 30,
            lowThreshold: 8,
            initialSold: 24
        },
        {
            id: 'art-wang',
            booth: 'artist',
            band: '隔壁老王與他的影子',
            category: '袋包 BAG',
            name: '「夜行影子」斜背唱片隨身袋',
            shortName: '夜行影子隨身袋',
            spec: '防潑水軍綠尼龍 · 磁吸翻蓋',
            price: 680,
            image: 'img/merch/official-tote.jpg',
            bandImage: 'img/artist-10 1.jpg',
            initialStock: 28,
            maxStock: 45,
            lowThreshold: 9,
            initialSold: 17
        },
        {
            id: 'art-frog',
            booth: 'artist',
            band: '悲傷的青蛙',
            category: '應援 TOWEL',
            name: '「星夜濕漉」雙日壓軸限定毛巾',
            shortName: '悲傷青蛙毛巾',
            spec: 'Day1 / Day2 跨夜場特別版',
            price: 550,
            image: 'img/merch/official-towel.jpg',
            bandImage: 'img/artist-11 1.jpg',
            initialStock: 7,
            maxStock: 60,
            lowThreshold: 14,
            initialSold: 53
        },
        {
            id: 'art-dawn',
            booth: 'artist',
            band: 'Fragments of Dawn',
            category: '7" 彩膠 VINYL',
            name: '《Dawn Fragments》雙色大理石彩膠',
            shortName: 'Dawn 大理石彩膠',
            spec: '180g 重磅黑膠 · 附數位下載碼',
            price: 920,
            image: 'img/merch/band-vinyl.jpg',
            bandImage: 'img/artist-9 1.png',
            initialStock: 21,
            maxStock: 40,
            lowThreshold: 8,
            initialSold: 19
        },
        {
            id: 'art-plastic',
            booth: 'artist',
            band: '塑膠袋聖歌',
            category: '典藏 COLLECTIBLE',
            name: '「聖詠風切」透明徽章與貼紙包',
            shortName: '塑膠袋徽章組',
            spec: 'PVC 透明壓克力 × 5 入防水貼紙',
            price: 320,
            image: 'img/merch/official-pins.jpg',
            bandImage: 'img/artist-12 1.jpg',
            initialStock: 0,
            maxStock: 40,
            lowThreshold: 8,
            initialSold: 40
        },
        {
            id: 'art-nightlight',
            booth: 'artist',
            band: '夜行微光',
            category: '器物 OBJECT',
            name: '「凌晨三點」霧綠夜光玻璃杯',
            shortName: '夜光玻璃杯',
            spec: '350 ml · 微光線條星點印刷',
            price: 620,
            image: 'img/merch/official-bottle.jpg',
            bandImage: 'img/artist-6 1.jpg',
            initialStock: 19,
            maxStock: 35,
            lowThreshold: 7,
            initialSold: 16
        },
        {
            id: 'art-chicken',
            booth: 'artist',
            band: '鹹酥雞末世論',
            category: '服飾 APPAREL',
            name: '「九層塔啟示」做舊黑短 Tee',
            shortName: '鹹酥雞末世 Tee',
            spec: '重磅純棉 · 限量 40 件',
            price: 950,
            image: 'img/merch/official-tee.jpg',
            bandImage: 'img/artist-8 1.jpg',
            initialStock: 5,
            maxStock: 40,
            lowThreshold: 10,
            initialSold: 35
        },
        {
            id: 'art-clearbody',
            booth: 'artist',
            band: '透明身體',
            category: '卡帶 CASSETTE',
            name: '《折射呼吸》透明藍綠限量卡帶',
            shortName: '折射呼吸卡帶',
            spec: '首發 50 捲 · 附香氛卡片',
            price: 460,
            image: 'img/merch/band-cassette.jpg',
            bandImage: 'img/artist-4 1.jpg',
            initialStock: 16,
            maxStock: 50,
            lowThreshold: 10,
            initialSold: 34
        },
        {
            id: 'art-tunnel',
            booth: 'artist',
            band: '黑色隧道',
            category: '帽飾 HEADWEAR',
            name: '「Tunnel Vision」刺繡漁夫帽',
            shortName: '黑色隧道漁夫帽',
            spec: '霧黑尼龍布 · 內襯隱字織標',
            price: 880,
            image: 'img/merch/official-hat.jpg',
            bandImage: 'img/artist-3 1.jpg',
            initialStock: 13,
            maxStock: 30,
            lowThreshold: 6,
            initialSold: 17
        },
        {
            id: 'art-glass',
            booth: 'artist',
            band: 'Glass Horizon',
            category: '7" 彩膠 VINYL',
            name: '《Refraction》半透明星雲彩膠',
            shortName: 'Refraction 彩膠',
            spec: '進口壓片 · 雙面閘折精裝封套',
            price: 890,
            image: 'img/merch/band-vinyl.jpg',
            bandImage: 'img/artist-7 1.jpg',
            initialStock: 24,
            maxStock: 45,
            lowThreshold: 10,
            initialSold: 21
        },
        {
            id: 'art-echo',
            booth: 'artist',
            band: 'The Distant Echo',
            category: 'ZINE 刊物',
            name: '《遠方迴聲》閉幕紀念音景手冊',
            shortName: '遠方迴聲手冊',
            spec: '含獨家 Ambient 音軌 QR 卡',
            price: 520,
            image: 'img/merch/band-cassette.jpg',
            bandImage: 'img/artist-5 1.jpg',
            initialStock: 30,
            maxStock: 50,
            lowThreshold: 10,
            initialSold: 20
        }
    ];

    /* 預置幾筆初始 POS 交易流水，一進入主辦戰情視角就能看到生動的即時節奏 */
    const INITIAL_TRANSACTIONS = [
        {
            id: 'TX-1818-A',
            day: 1,
            minutes: 1098,
            booth: 'artist',
            items: [{ id: 'art-sushi', name: '《Evening Discount》迷幻彩膠', qty: 2, price: 850, band: '半價壽司俱樂部' }],
            total: 1700,
            source: 'POS #02'
        },
        {
            id: 'TX-1816-O',
            day: 1,
            minutes: 1096,
            booth: 'official',
            items: [
                { id: 'off-tee', name: '「凝視之淚」重磅水洗落肩 Tee', qty: 1, price: 1280 },
                { id: 'off-towel', name: '「綠洲殘垣」雙面緹花長毛巾', qty: 1, price: 580 }
            ],
            total: 1860,
            source: 'POS #01'
        },
        {
            id: 'TX-1813-A',
            day: 1,
            minutes: 1093,
            booth: 'artist',
            items: [{ id: 'art-awkward', name: '《留白對話錄》雙色孔版攝影集', qty: 1, price: 480, band: 'The Awkward Silence' }],
            total: 480,
            source: 'POS #02'
        },
        {
            id: 'TX-1809-O',
            day: 1,
            minutes: 1089,
            booth: 'official',
            items: [{ id: 'off-bottle', name: '「溫室星雲」雙層玻璃隨行水壺', qty: 1, price: 890 }],
            total: 890,
            source: 'POS #01'
        },
        {
            id: 'TX-1805-O',
            day: 1,
            minutes: 1085,
            booth: 'official',
            items: [{ id: 'off-hat', name: '「擎天迷霧」山系防潑水漁夫帽', qty: 1, price: 980 }],
            total: 980,
            source: 'POS #01'
        }
    ];

    global.DriftOasisData = {
        STAGES,
        BOOTHS,
        CLOCK_BOUNDS,
        TIME_PRESETS,
        SCHEDULE,
        INITIAL_PRODUCTS,
        INITIAL_TRANSACTIONS
    };
})(window);
