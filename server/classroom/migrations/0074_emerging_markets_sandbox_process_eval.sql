-- 0074_emerging_markets_sandbox_process_eval.sql
-- Package C: Process-Based Evaluation & Dolos/Winnowing Structural Similarity Engine,
-- Cloud Creative Sandbox (IDE + Vector/Figma-lite + DAW-lite + 3D Viewer),
-- Socratic AI Mentor + Solo Co-op Teammate + AI/English Verification Tracks,
-- Emerging Markets Suite (India/Africa/China/LatAm-SEA-MENA) + Offline/Lite/Shared Device,
-- Trust, Safety, Student IP Licensing, Anti-Burnout & Accessibility/Neurodiversity Suite (#/global-studio)

CREATE TABLE IF NOT EXISTS process_eval_submissions (
  submission_id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL DEFAULT 'default-student',
  course_id TEXT NOT NULL DEFAULT 'course-python-alg',
  title TEXT NOT NULL,
  modality TEXT NOT NULL DEFAULT 'code_ide',
  snapshots_json TEXT NOT NULL DEFAULT '[]',
  ai_hints_json TEXT NOT NULL DEFAULT '[]',
  live_challenges_json TEXT NOT NULL DEFAULT '[]',
  voice_defense_uri TEXT,
  process_integrity_score INTEGER NOT NULL DEFAULT 85,
  winnowing_fingerprints_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS process_scan_grades (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL DEFAULT 'default-student',
  course_id TEXT NOT NULL DEFAULT 'course-math-5',
  worksheet_title TEXT NOT NULL,
  scan_uri TEXT NOT NULL,
  detected_tokens_json TEXT NOT NULL DEFAULT '[]',
  rubric_scores_json TEXT NOT NULL DEFAULT '{}',
  total_score_pct INTEGER NOT NULL DEFAULT 80,
  teacher_feedback TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_sandbox_projects (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL DEFAULT 'default-student',
  course_id TEXT NOT NULL DEFAULT 'course-python-alg',
  title TEXT NOT NULL,
  modality TEXT NOT NULL DEFAULT 'code_ide',
  free_sandbox_mode INTEGER NOT NULL DEFAULT 0,
  content_payload_json TEXT NOT NULL DEFAULT '{}',
  inspector_feedback_json TEXT NOT NULL DEFAULT '{}',
  autosave_revision INTEGER NOT NULL DEFAULT 1,
  last_autosaved_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS socratic_mentor_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL DEFAULT 'default-student',
  session_kind TEXT NOT NULL DEFAULT 'socratic_coach',
  native_lang TEXT NOT NULL DEFAULT 'ru',
  mixed_mode INTEGER NOT NULL DEFAULT 1,
  prompt_text TEXT NOT NULL,
  response_json TEXT NOT NULL DEFAULT '{}',
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS regional_market_profiles (
  market_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  currency_symbol TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  ppp_monthly_price NUMERIC(10, 2) NOT NULL DEFAULT 299.00,
  micro_lesson_price NUMERIC(10, 2) NOT NULL DEFAULT 19.00,
  languages_json TEXT NOT NULL DEFAULT '[]',
  payment_methods_json TEXT NOT NULL DEFAULT '[]',
  compliance_frameworks_json TEXT NOT NULL DEFAULT '[]',
  partner_hubs_json TEXT NOT NULL DEFAULT '[]',
  tracks_json TEXT NOT NULL DEFAULT '[]',
  alumni_stories_json TEXT NOT NULL DEFAULT '[]',
  cloud_infrastructure TEXT NOT NULL DEFAULT 'Global Edge CDN',
  local_llm_adapter TEXT NOT NULL DEFAULT 'Multi-Model Router',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_market_configs (
  student_id TEXT PRIMARY KEY,
  market_code TEXT NOT NULL DEFAULT 'IN',
  preferred_lang TEXT NOT NULL DEFAULT 'hi-hinglish',
  hinglish_mode INTEGER NOT NULL DEFAULT 1,
  lite_mode_enabled INTEGER NOT NULL DEFAULT 0,
  nightly_prefetch_packs_json TEXT NOT NULL DEFAULT '[]',
  offline_sync_log_json TEXT NOT NULL DEFAULT '[]',
  shared_device_profiles_json TEXT NOT NULL DEFAULT '[]',
  ip_licenses_json TEXT NOT NULL DEFAULT '[]',
  accessibility_prefs_json TEXT NOT NULL DEFAULT '{}',
  updated_at BIGINT NOT NULL
);

INSERT INTO regional_market_profiles (
  market_code,
  title,
  subtitle,
  currency_symbol,
  currency_code,
  ppp_monthly_price,
  micro_lesson_price,
  languages_json,
  payment_methods_json,
  compliance_frameworks_json,
  partner_hubs_json,
  tracks_json,
  alumni_stories_json,
  cloud_infrastructure,
  local_llm_adapter,
  updated_at
) VALUES
(
  'IN',
  '🇮🇳 India Hub (Bharat Skill & Placement Engine)',
  'Tier-2/3 Colleges, Skill India / NSDC alignment, UPI micro-subscriptions, Hinglish Socratic Mentor & Transparent Parent Report',
  '₹',
  'INR',
  199.00,
  15.00,
  '["hi","bn","ta","te","mr","hi-hinglish","en"]',
  '["UPI (PhonePe / GPay / Paytm)","RuPay Micro-Mandate","BharatQR"]',
  '["DPDP Act 2023 (India)","CERT-In Guidelines","NSDC Skill Credit Framework"]',
  '["Skill India / NSDC","Tier-2/3 Engineering Colleges (Pune, Jaipur, Coimbatore)","NPTEL / SWAYAM Bridge"]',
  '["Full-Stack & System Design for IT Placement","Anime / VFX / YouTube Shorts Creator Studio","AI Prompt Engineering & FinTech Automation"]',
  '[{"name":"Aarav Kulkarni","city":"Pune","role":"Backend Engineer @ FinTech","quote":"Built my portfolio on a 3GB RAM Android phone with Hinglish Socratic hints and Process Proof."},{"name":"Priya Nair","city":"Coimbatore","role":"3D & Motion Designer","quote":"My parents tracked my weekly Parent Report via WhatsApp before I landed my first studio contract."}]',
  'Mumbai / Hyderabad Sovereign Edge',
  'Bharat-Hinglish Socratic Router (Indic + English Tech Terms)',
  1762340000000
),
(
  'AF',
  '🌍 Africa Hub (Pan-African Creator & Remote Tech Gateway)',
  'M-Pesa / MTN MoMo / Airtel Money, WhatsApp & USSD-SMS micro-lessons, ALX / iHub / CcHub tracks, Afrobeats & Nollywood Studio',
  'KSh',
  'KES',
  350.00,
  25.00,
  '["sw","ha","yo","am","fr","pt","en"]',
  '["M-Pesa (Safaricom)","MTN MoMo","Airtel Money","Payoneer Remote Payouts"]',
  '["NDPR (Nigeria)","POPIA (South Africa)","Kenya Data Protection Act"]',
  '["ALX Africa","iHub Nairobi","CcHub Lagos","Kigali Innovation City"]',
  '["Global Remote Software Engineering & Payoneer Readiness","Afrobeats DAW Production & Sound Design","Nollywood VFX, 3D Animation & Storytelling"]',
  '[{"name":"Chinedu Okafor","city":"Lagos","role":"Remote Full-Stack Developer","quote":"Offline sync queue saved my coding drafts during power cuts; Process Proof got me hired by a London team."},{"name":"Amina Wanjiku","city":"Nairobi","role":"Afrobeats & Game Audio Producer","quote":"Started in DAW-lite on a shared family tablet and licensed my synth stems under CC-BY-4.0."}]',
  'Lagos / Nairobi / Johannesburg Low-Latency Edge',
  'Afri-Lingua Socratic Adapter (Swahili/Yoruba/Hausa + English IT)',
  1762340000000
),
(
  'CN',
  '🇨🇳 China Sovereign Studio (Alibaba/Tencent Cloud & Mini-Program)',
  'PIPL / CSL / ICP sovereign data residency, WeChat Mini-Program & Alipay, Qwen / DeepSeek local LLM adapter, Indie GameDev & 3D E-Commerce',
  '¥',
  'CNY',
  29.00,
  3.00,
  '["zh-CN","en"]',
  '["WeChat Pay (微信支付)","Alipay (支付宝)","UnionPay Cloud"]',
  '["PIPL (Personal Information Protection Law)","CSL (Cybersecurity Law)","ICP Filing & Sovereign Residency"]',
  '["Alibaba Cloud Innovation Hub","Tencent Cloud Campus","Shenzhen / Wuhan Indie Game Incubators"]',
  '["WeChat Mini-Program & Cloud-Native Architecture","Technical Art, Shaders & 3D Character Pipeline","Cross-Border Live E-Commerce Automation & AI Agents"]',
  '[{"name":"Lin Wei (林伟)","city":"Wuhan","role":"Technical Artist & Shader Dev","quote":"Used the 3D silhouette inspector and Qwen Socratic mentor to ship our studio mini-game in 6 weeks."}]',
  'Alibaba Cloud (Hangzhou) & Tencent Cloud (Shanghai) Sovereign Nodes',
  'Qwen-2.5 / DeepSeek-V3 Local Sovereign Adapter',
  1762340000000
),
(
  'LATAM_SEA_MENA',
  '🌎 LatAm, SEA & MENA Hub (Pix, GCash & Regional Creative Tracks)',
  'Instant Pix (Brazil) & GCash (Philippines), Spanish/Portuguese/Indonesian/Vietnamese/Arabic, Respectful Cultural & Prayer-Aware Schedules',
  'R$',
  'BRL',
  19.90,
  2.50,
  '["es","pt","id","vi","ar","en"]',
  '["Pix Instantâneo (Brazil)","GCash (Philippines)","OVO / GoPay (Indonesia)","Mada / STC Pay (MENA)"]',
  '["LGPD (Brazil)","PDPA (ASEAN)","GDPR / MENA Data Sovereignty"]',
  '["São Paulo Tech Hub","Manila Digital Creative Guild","Jakarta & Ho Chi Minh Indie Labs","Riyadh / Cairo EdTech Bridge"]',
  '["Mobile GameDev & Pixel/Vector Art","Global English for Remote Client Calls & Standups","Full-Stack Web & Micro-SaaS Builder"]',
  '[{"name":"Mateus Silva","city":"São Paulo","role":"UI/UX & Frontend Engineer","quote":"Practiced client standups in the English for IT track and paid per micro-sprint via Pix."},{"name":"Marisol Reyes","city":"Manila","role":"2D Vector & Game Illustrator","quote":"Solo AI Co-op Teammate wrote the C# scripts while I designed all vector sprites and UI harmonies."}]',
  'São Paulo / Singapore / Dubai Regional Edge',
  'Multilingual Socratic Router (ES/PT/ID/VI/AR + Tech English)',
  1762340000000
)
ON CONFLICT (market_code) DO NOTHING;

INSERT INTO process_eval_submissions (
  submission_id,
  student_id,
  course_id,
  title,
  modality,
  snapshots_json,
  ai_hints_json,
  live_challenges_json,
  voice_defense_uri,
  process_integrity_score,
  winnowing_fingerprints_json,
  updated_at
) VALUES
(
  'sub-process-demo-1',
  'default-student',
  'course-python-alg',
  'Алгоритм Дейкстры и Оптимизация Маршрутов Доставки',
  'code_ide',
  '[
    {"id":"snap-1","step":1,"timestamp":1762336000000,"durationMinutes":14,"codeLength":240,"summary":"Черновик графа смежности и базовый цикл обхода узлов","codeSnippet":"def shortest_path(graph, start):\n    dist = {node: float(\"inf\") for node in graph}\n    dist[start] = 0\n    return dist"},
    {"id":"snap-2","step":2,"timestamp":1762337200000,"durationMinutes":22,"codeLength":590,"summary":"Добавлена очередь с приоритетом heapq и релаксация рёбер","codeSnippet":"import heapq\ndef shortest_path(graph, start):\n    dist = {n: float(\"inf\") for n in graph}\n    dist[start] = 0\n    pq = [(0, start)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if d > dist[u]: continue"},
    {"id":"snap-3","step":3,"timestamp":1762338400000,"durationMinutes":18,"codeLength":840,"summary":"Финальная версия с восстановлением пути и обработкой изолированных вершин","codeSnippet":"import heapq\ndef shortest_path(graph, start, target):\n    dist = {n: float(\"inf\") for n in graph}\n    prev = {}\n    dist[start] = 0\n    pq = [(0, start)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if u == target: break\n        for v, w in graph.get(u, []):\n            if d + w < dist.get(v, float(\"inf\")):\n                dist[v] = d + w\n                prev[v] = u\n                heapq.heappush(pq, (dist[v], v))\n    return dist, prev"}
  ]',
  '[
    {"id":"hint-1","timestamp":1762336800000,"topic":"Priority Queue Complexity","studentQuestion":"Почему обычный список делает алгоритм медленным?","socraticHintGiven":"Подумай: сколько операций потребуется для поиска минимума в несортированном списке из V вершин на каждом шаге, и как изменится сложность с бинарной кучей (heapq)?","solutionRevealed":false}
  ]',
  '[
    {"id":"live-1","timestamp":1762338700000,"prompt":"Измени условие так, чтобы алгоритм пропускал рёбра с весом больше max_weight","passed":true,"responseSec":48}
  ]',
  'voice://defense/sub-process-demo-1-60sec.webm',
  96,
  '[1042,2911,3387,4109,5821,6732]',
  1762339000000
)
ON CONFLICT (submission_id) DO NOTHING;

INSERT INTO cloud_sandbox_projects (
  id,
  student_id,
  course_id,
  title,
  modality,
  free_sandbox_mode,
  content_payload_json,
  inspector_feedback_json,
  autosave_revision,
  last_autosaved_at,
  updated_at
) VALUES
(
  'sandbox-demo-code',
  'default-student',
  'course-python-alg',
  'Smart Micro-Grid Battery Optimizer (Python AST Lab)',
  'code_ide',
  0,
  '{"language":"python","code":"def balance_load(solar_kw, battery_soc, demand_kw):\n    surplus = solar_kw - demand_kw\n    if surplus > 0 and battery_soc < 95:\n        return {\"action\": \"charge\", \"kw\": min(surplus, 10)}\n    elif surplus < 0 and battery_soc > 20:\n        return {\"action\": \"discharge\", \"kw\": min(abs(surplus), 8)}\n    return {\"action\": \"grid_hold\", \"kw\": 0}\n"}',
  '{"astConstructs":["FunctionDef","If/ElifBranch","DictLiteral","MinCall"],"pedagogicalScore":94,"hints":["Отличная декомпозиция условий заряда/разряда без мутации глобального состояния."]}',
  4,
  1762339500000,
  1762339500000
),
(
  'sandbox-demo-vector',
  'default-student',
  'course-design-ui',
  'M-Pesa & UPI Rural Solar App — UI Poster & Layout',
  'vector_canvas',
  1,
  '{"gridColumns":12,"baselinePx":8,"primaryColor":"#0f172a","accentColor":"#10b981","layers":[{"name":"Header Balance Card","x":16,"y":24,"w":328,"h":96,"contrastRatio":7.4},{"name":"One-Tap Pay CTA","x":16,"y":144,"w":328,"h":56,"contrastRatio":5.2}]}',
  '{"wcagContrastAA":true,"gridAlignedPct":100,"harmonyType":"complementary_emerald_slate","pedagogicalScore":92,"hints":["Контраст 7.4:1 превышает стандарт WCAG AAA — интерфейс отлично читается на ярком солнце."]}',
  3,
  1762339600000,
  1762339600000
),
(
  'sandbox-demo-daw',
  'default-student',
  'course-audio-daw',
  'Afrobeats & Lo-Fi Study Pulse (108 BPM Step Sequencer)',
  'daw_lite',
  1,
  '{"bpm":108,"swingPct":14,"tracks":[{"name":"Log Drum Bass","steps":[1,0,0,1,0,0,1,0,0,1,0,1,0,0,1,0],"gainDb":-3.5,"freqHz":65},{"name":"Shaker & Rimshot","steps":[1,0,1,1,0,1,1,0,1,0,1,1,0,1,1,0],"gainDb":-6.0,"freqHz":4200},{"name":"Warm Rhodes Chords","steps":[1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],"gainDb":-5.0,"freqHz":440}]}',
  '{"headroomDb":4.2,"syncopationScore":91,"frequencyClash":false,"pedagogicalScore":95,"hints":["Отличное разделение частот между Log Drum (65 Hz) и Rhodes (440 Hz), запас по пикам +4.2 dB."]}',
  5,
  1762339700000,
  1762339700000
),
(
  'sandbox-demo-3d',
  'default-student',
  'course-3d-art',
  'Low-Poly Solar Tuk-Tuk & Modular Market Stall',
  'viewer_3d',
  0,
  '{"polyCount":1840,"maxBudgetPolys":3000,"silhouetteReadability":93,"keyLightAngleDeg":45,"rimLightIntensity":1.3,"lodLevels":3}',
  '{"mobileGpuReady":true,"silhouetteScore":93,"lightingRatio":"3-point-cinematic","pedagogicalScore":91,"hints":["1840 полигонов укладываются в бюджет мобильного GPU (3000 tris), контровой свет чётко выделяет силуэт."]}',
  2,
  1762339800000,
  1762339800000
)
ON CONFLICT (id) DO NOTHING;
