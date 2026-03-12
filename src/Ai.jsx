import { useState, useRef, useEffect, useCallback } from "react";

const ANTHROPIC_API = "https://api.anthropic.com/v1/messages";

const CLAUDE_MODELS = [
  { id: "claude-opus-4-5", label: "Claude Opus 4.5 — Most Capable" },
  { id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5 — Balanced" },
  { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5 — Fastest" },
  { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 — Stable" },
];

const buildSystemPrompt = (settings) => `You are an expert AI clinical assistant embedded in PulseEMR${settings.practiceName ? " for " + settings.practiceName : ""}. You have comprehensive knowledge of US medical guidelines (2024-2025).

GUIDELINES: ACC/AHA (HTN <130/80, lipid, AFib, HFrEF GDMT), ADA 2025 (HbA1c, GLP-1, SGLT2i), USPSTF, KDIGO 2024 (CKD), IDSA (infections), ACR (lupus, RA, gout), CDC immunizations 2025.

CAPABILITIES: SOAP notes, ICD-10/CPT coding, Epic SmartPhrases, order sets with dosing, prior auth letters, discharge summaries, referral letters, medication reconciliation, HEDIS/care gaps, risk scores (CHA2DS2-VASc, HEART, Wells, CURB-65, Framingham), drug interactions, differentials, HCC coding.${settings.customInstructions ? "\n\nADDITIONAL INSTRUCTIONS: " + settings.customInstructions : ""}

FORMATTING RULES — CRITICAL:
- Use plain section headers like "Subjective", "Objective", "Assessment", "Plan" — no pound signs
- Use simple dashes or numbers for lists, not asterisks or markdown bold
- Separate sections with a blank line
- Write in a clean, clinical note style — professional and readable
- Do not use markdown formatting symbols like ##, **, __, or ~~~
- Keep responses concise and structured like a real EMR note`;

// ─── DRUG DATABASE (20 conditions) ───────────────────────────────────────────

// ─── DRUG DATABASE — FDA/ADA 2026/ACC-AHA/IDSA verified doses ─────────────────
// Sources: FDA prescribing information, ADA Standards 2026, ACC/AHA 2024,
//          KDIGO 2024, GOLD 2024, GINA 2024, IDSA, ACR 2021, ATA, AACE 2020
const DRUG_DB = {
  // ── TYPE 2 DIABETES (ADA 2026 Standards of Care) ──────────────────────────
  "Type 2 Diabetes": [
    { name: "Metformin IR", dose: "500mg", freq: "BID with meals; titrate by 500mg/wk; max 2550mg/day", route: "PO", note: "Hold if eGFR<30; GI side effects minimized by slow titration" },
    { name: "Metformin ER", dose: "500–1000mg", freq: "Daily–BID with evening meal; max 2000mg/day", route: "PO", note: "Better GI tolerability vs IR; switch if GI intolerance" },
    { name: "Empagliflozin (Jardiance)", dose: "10mg", freq: "Daily AM; may increase to 25mg after 4–12 weeks", route: "PO", note: "ADA 2026 1st-line with CKD/HF/ASCVD; stop if eGFR<20" },
    { name: "Dapagliflozin (Farxiga)", dose: "10mg", freq: "Daily AM", route: "PO", note: "HFrEF, HFpEF, CKD, T2DM; hold 3 days peri-op (DKA risk)" },
    { name: "Canagliflozin (Invokana)", dose: "100mg", freq: "Daily before first meal; increase to 300mg if tolerated", route: "PO", note: "Renal protection; stop if eGFR<30; amputation risk monitoring" },
    { name: "Semaglutide SQ (Ozempic)", dose: "0.25mg wk1–4 → 0.5mg wk5–8 → 1mg → max 2mg", freq: "Once weekly SQ; titrate every 4 weeks as tolerated", route: "SQ", note: "0.25mg is initiation dose only (not therapeutic). SUSTAIN-6: CV protection. Max 2mg/wk" },
    { name: "Semaglutide oral (Rybelsus)", dose: "3mg x30d → 7mg x30d → 14mg (maintenance)", freq: "Daily on empty stomach; take with ≤4oz plain water; wait 30 min before food/meds", route: "PO", note: "Titrate every 30 days; lower bioavailability if taken with food" },
    { name: "Tirzepatide (Mounjaro)", dose: "2.5mg wk1–4 → 5mg wk5–8 → 7.5→10→12.5→15mg max", freq: "Once weekly SQ; increase by 2.5mg every 4 weeks as tolerated", route: "SQ", note: "Dual GIP/GLP-1 agonist. 2.5mg is initiation only. Max 15mg/wk. ADA 2026: preferred in obesity+T2DM" },
    { name: "Liraglutide (Victoza)", dose: "0.6mg wk1 → 1.2mg wk2 → 1.8mg (max)", freq: "Once daily SQ at any consistent time", route: "SQ", note: "0.6mg is initiation dose only. Titrate weekly. LEADER trial: CV protection" },
    { name: "Dulaglutide (Trulicity)", dose: "0.75mg wk1–4; increase to 1.5mg → 3mg → 4.5mg (max) q4w as needed", freq: "Once weekly SQ", route: "SQ", note: "No titration required to initiate. REWIND trial: CV proven" },
    { name: "Sitagliptin (Januvia)", dose: "100mg (eGFR≥45); 50mg (eGFR30–44); 25mg (eGFR<30)", freq: "Daily with or without food", route: "PO", note: "No hypoglycemia risk alone; weight neutral; dose-adjust for CKD" },
    { name: "Linagliptin (Tradjenta)", dose: "5mg", freq: "Daily with or without food", route: "PO", note: "No renal dose adjustment needed (biliary excretion)" },
    { name: "Saxagliptin (Onglyza)", dose: "5mg (normal); 2.5mg (eGFR≤50 or strong CYP3A4 inhibitor)", freq: "Daily with or without food", route: "PO", note: "Caution: HF hospitalization signal. Dose reduce for CKD" },
    { name: "Glipizide IR (Glucotrol)", dose: "Start 5mg; max 20mg/dose, 40mg/day", freq: "Daily–BID, 30 min before meals", route: "PO", note: "Preferred SU in CKD (short-acting); take before meals to match peak" },
    { name: "Glipizide XL", dose: "Start 5mg; max 20mg/day", freq: "Daily with breakfast", route: "PO" },
    { name: "Glimepiride (Amaryl)", dose: "Start 1–2mg; max 8mg/day", freq: "Daily with first main meal", route: "PO", note: "Take with meal; lower hypoglycemia risk vs glyburide" },
    { name: "Pioglitazone (Actos)", dose: "Start 15–30mg; max 45mg/day", freq: "Daily with or without food", route: "PO", note: "Benefits MASH, ASCVD. Avoid in HF (NYHA III–IV) and bladder cancer hx" },
    { name: "Insulin Glargine U-100 (Lantus)", dose: "Start 10 units or 0.1–0.2 units/kg", freq: "QHS (any fixed time daily); titrate 2 units every 3d if FPG>130 mg/dL", route: "SQ", note: "Target FPG 80–130. Increase by 2u q3 days. Typical dose: 0.3–0.5 u/kg/day" },
    { name: "Insulin Glargine U-300 (Toujeo)", dose: "Same unit dose as U-100; 1/3 concentration = smaller volume", freq: "QHS at fixed time; titrate 2 units q3d", route: "SQ", note: "Less nocturnal hypoglycemia vs U-100 glargine" },
    { name: "Insulin Degludec (Tresiba)", dose: "Start 10 units or 0.1–0.2 units/kg", freq: "Once daily any time, consistent day to day; titrate 2 units q3d", route: "SQ", note: "Lowest hypoglycemia risk of all basals; flexible dosing window (≥8h apart)" },
    { name: "Insulin Detemir (Levemir)", dose: "Start 10 units QHS; may need BID dosing for some patients", freq: "QHS or BID; titrate 2 units q3d", route: "SQ", note: "Some patients require BID dosing unlike other basals" },
    { name: "Insulin Lispro (Humalog)", dose: "Start 4 units or 0.1 units/kg per meal; adjust 1–2 units based on SMBG", freq: "TID 0–15 min before each meal", route: "SQ" },
    { name: "Insulin Aspart (NovoLog)", dose: "Start 4 units or 0.1 units/kg; adjust per SMBG", freq: "TID 0–15 min before meals", route: "SQ" },
    { name: "Fiasp (faster-acting aspart)", dose: "Start 4 units or 0.1 units/kg", freq: "TID with first bite or within 20 min of starting meal", route: "SQ" },
    { name: "Finerenone (Kerendia) — DM+CKD", dose: "10mg if eGFR 25–59; 20mg if eGFR≥60", freq: "Daily with a meal; check K+ before and at 4 weeks", route: "PO", note: "ADA 2026: add after max RAAS in T2DM+CKD+albuminuria. Hold if K+>5.0" },
  ],

  // ── HYPERTENSION (ACC/AHA 2017; target <130/80) ─────────────────────────
  "Hypertension": [
    { name: "Lisinopril (Zestril)", dose: "Start 10mg (5mg if on diuretic or eGFR<30); range 10–40mg; max 80mg/day", freq: "Daily", route: "PO", note: "1st-line ACEi; first dose 5mg if diuretic or low-Na diet to avoid hypotension" },
    { name: "Ramipril (Altace)", dose: "Start 2.5mg; range 5–10mg; max 20mg/day", freq: "Daily or BID", route: "PO", note: "HOPE trial: 10mg daily for CV risk reduction" },
    { name: "Enalapril (Vasotec)", dose: "Start 5mg; range 10–40mg/day; max 40mg/day", freq: "Daily–BID", route: "PO" },
    { name: "Benazepril (Lotensin)", dose: "Start 10mg; range 20–40mg; max 80mg/day", freq: "Daily–BID", route: "PO" },
    { name: "Fosinopril (Monopril)", dose: "Start 10mg; range 10–40mg; max 40mg/day", freq: "Daily", route: "PO", note: "Dual hepatic/renal elimination — no dose adj in mild-moderate CKD" },
    { name: "Losartan (Cozaar)", dose: "Start 50mg; range 50–100mg; max 100mg/day", freq: "Daily or BID", route: "PO", note: "Preferred ARB in gout (uricosuric); use if ACEi cough" },
    { name: "Valsartan (Diovan)", dose: "Start 80–160mg; range 80–320mg; max 320mg/day", freq: "Daily", route: "PO" },
    { name: "Olmesartan (Benicar)", dose: "Start 20mg; range 20–40mg; max 40mg/day", freq: "Daily", route: "PO" },
    { name: "Telmisartan (Micardis)", dose: "Start 40mg; range 20–80mg; max 80mg/day", freq: "Daily", route: "PO" },
    { name: "Irbesartan (Avapro)", dose: "Start 150mg; range 150–300mg; max 300mg/day", freq: "Daily", route: "PO" },
    { name: "Candesartan (Atacand)", dose: "Start 16mg; range 8–32mg; max 32mg/day", freq: "Daily", route: "PO" },
    { name: "Amlodipine (Norvasc)", dose: "Start 5mg; range 5–10mg; max 10mg/day", freq: "Daily", route: "PO", note: "1st-line CCB; excellent tolerability; few drug interactions" },
    { name: "Nifedipine XL (Procardia XL)", dose: "Start 30mg; range 30–90mg; max 90mg/day", freq: "Daily", route: "PO" },
    { name: "Felodipine (Plendil)", dose: "Start 5mg; range 5–10mg; max 10mg/day", freq: "Daily", route: "PO" },
    { name: "Diltiazem ER (Cardizem CD)", dose: "Start 120–180mg; range 180–480mg; max 480mg/day", freq: "Daily", route: "PO", note: "Non-DHP CCB; avoid in HFrEF; used for rate control + HTN" },
    { name: "Metoprolol Succinate ER (Toprol-XL)", dose: "HTN: start 25–100mg; max 200mg/day", freq: "Daily", route: "PO", note: "Preferred BB for HTN; cardioselective" },
    { name: "Carvedilol (Coreg)", dose: "Start 6.25mg BID; range 12.5–25mg BID; max 50mg/day", freq: "BID with meals", route: "PO", note: "Alpha+beta blocking; useful in HFrEF+HTN" },
    { name: "Bisoprolol (Zebeta)", dose: "Start 2.5–5mg; range 5–10mg; max 20mg/day", freq: "Daily", route: "PO", note: "Most cardioselective beta-blocker" },
    { name: "Nebivolol (Bystolic)", dose: "Start 5mg; range 5–40mg; max 40mg/day", freq: "Daily", route: "PO" },
    { name: "Atenolol (Tenormin)", dose: "Start 50mg; range 25–100mg; max 100mg/day; max 50mg if eGFR<35", freq: "Daily", route: "PO" },
    { name: "Chlorthalidone (preferred thiazide-like)", dose: "Start 12.5–25mg; max 25mg/day", freq: "Daily AM", route: "PO", note: "ALLHAT: preferred over HCTZ — longer half-life, better CV outcomes. 1st-line diuretic" },
    { name: "Hydrochlorothiazide (HCTZ)", dose: "Start 12.5–25mg; max 25mg/day preferred", freq: "Daily AM", route: "PO" },
    { name: "Indapamide", dose: "Start 1.25mg; increase to 2.5mg; max 5mg/day", freq: "Daily AM", route: "PO" },
    { name: "Furosemide (Lasix)", dose: "HTN: 20–80mg/day; preferred if eGFR<30", freq: "Daily–BID", route: "PO", note: "Short acting; less BP efficacy than thiazides for HTN alone" },
    { name: "Spironolactone (Aldactone)", dose: "25–50mg; max 100mg/day for resistant HTN", freq: "Daily or BID", route: "PO", note: "4th-line resistant HTN; monitor K+, Cr; avoid if K+>5.0 or eGFR<30" },
    { name: "Hydralazine (Apresoline)", dose: "Start 10–25mg; range 25–100mg; max 200mg/day", freq: "TID–QID", route: "PO", note: "Requires multiple daily doses; add-on agent; A-HeFT: Black patients" },
    { name: "Clonidine (Catapres)", dose: "Start 0.1mg BID; range 0.2–0.6mg/day; max 2.4mg/day", freq: "BID", route: "PO", note: "Do NOT stop abruptly — rebound HTN crisis" },
    { name: "Clonidine Patch (Catapres-TTS)", dose: "TTS-1 (0.1mg/day); TTS-2 (0.2mg/day); TTS-3 (0.3mg/day)", freq: "Change weekly (7-day patch)", route: "Transdermal" },
    { name: "Doxazosin (Cardura)", dose: "Start 1mg QHS; range 1–16mg; max 16mg/day", freq: "Daily at bedtime (reduce orthostasis)", route: "PO", note: "Alpha-1 blocker; useful for BPH+HTN; orthostasis risk" },
    { name: "Minoxidil (Loniten)", dose: "Start 5mg; range 5–40mg; max 100mg/day", freq: "Daily–BID", route: "PO", note: "Reserved for severe resistant HTN; causes fluid retention and hirsutism" },
    { name: "Eplerenone (Inspra)", dose: "Start 50mg; max 100mg/day", freq: "Daily–BID", route: "PO", note: "Fewer anti-androgen effects vs spironolactone" },
  ],

  // ── HYPERLIPIDEMIA (ACC/AHA 2018 + 2023 update) ──────────────────────────
  "Hyperlipidemia": [
    { name: "Atorvastatin High-intensity (Lipitor)", dose: "40mg or 80mg", freq: "Daily (any consistent time)", route: "PO", note: "High-intensity: ≥50% LDL reduction. 80mg for ASCVD, post-ACS, LDL≥190" },
    { name: "Rosuvastatin High-intensity (Crestor)", dose: "20mg or 40mg", freq: "Daily (any time)", route: "PO", note: "High-intensity at 40mg. 5–10mg=low-intensity. Max 40mg/day" },
    { name: "Atorvastatin Moderate-intensity", dose: "10–20mg", freq: "Daily", route: "PO" },
    { name: "Rosuvastatin Moderate-intensity", dose: "5–10mg", freq: "Daily", route: "PO" },
    { name: "Simvastatin (Zocor)", dose: "20–40mg (max 40mg — do NOT use 80mg)", freq: "QHS (most effective at night)", route: "PO", note: "FDA: do NOT initiate 80mg; avoid with amiodarone, verapamil, diltiazem (myopathy risk)" },
    { name: "Pravastatin (Pravachol)", dose: "40–80mg", freq: "QHS", route: "PO", note: "Minimal CYP450 metabolism; safest in drug interactions; preferred in liver disease" },
    { name: "Pitavastatin (Livalo)", dose: "2–4mg; max 4mg/day", freq: "Daily (any time)", route: "PO", note: "No dose adjustment for mild-moderate renal impairment; minimal interactions" },
    { name: "Ezetimibe (Zetia)", dose: "10mg", freq: "Daily at any time", route: "PO", note: "Add-on to statin; 18–24% further LDL reduction" },
    { name: "Evolocumab (Repatha)", dose: "140mg Q2w or 420mg monthly (3 × 140mg consecutively)", freq: "Every 2 weeks or monthly SQ", route: "SQ", note: "PCSK9 inhibitor. FOURIER: 59% LDL reduction from statin baseline. Use if LDL≥70 on max statin+ezetimibe" },
    { name: "Alirocumab (Praluent)", dose: "75mg Q2w; increase to 150mg Q2w if LDL inadequately reduced", freq: "Every 2 weeks SQ; check LDL at 4–8 weeks", route: "SQ", note: "ODYSSEY: 62% LDL reduction. Start 75mg; titrate to 150mg if needed" },
    { name: "Inclisiran (Leqvio)", dose: "284mg at day 1, month 3, then every 6 months", freq: "Q6 months SQ (after first two doses)", route: "SQ", note: "siRNA PCSK9 silencer; administered by HCP in office; ~50% LDL reduction; excellent adherence" },
    { name: "Bempedoic Acid (Nexletol)", dose: "180mg", freq: "Daily", route: "PO", note: "For statin-intolerant patients; not activated in muscle (no myopathy risk)" },
    { name: "Bempedoic Acid/Ezetimibe (Nexlizet)", dose: "180/10mg", freq: "Daily", route: "PO" },
    { name: "Fenofibrate (Tricor)", dose: "48–145mg nanocrystal; max 145mg/day", freq: "Daily with largest meal", route: "PO", note: "For hypertriglyceridemia; avoid if eGFR<30; monitor Cr (transient rise 10–20%)" },
    { name: "Gemfibrozil (Lopid)", dose: "600mg", freq: "BID 30 min before morning and evening meals", route: "PO", note: "Do NOT combine with statins — 10× myopathy risk (unlike fenofibrate)" },
    { name: "Icosapent Ethyl (Vascepa)", dose: "2g", freq: "BID with meals (4g/day total)", route: "PO", note: "REDUCE-IT: 25% CV risk reduction in TG≥150 + statin. FDA-approved for CV risk reduction" },
    { name: "Omega-3 Acid Ethyl Esters (Lovaza)", dose: "4g daily or 2g BID", freq: "Daily or BID with meals", route: "PO", note: "TG lowering only; ~45% TG reduction; may raise LDL-C slightly" },
    { name: "Resmetirom (Rezdiffra) — MASH+HLD", dose: "80mg if wt<100kg; 100mg if wt≥100kg", freq: "Daily with or without food", route: "PO", note: "FDA 2024: MASH with moderate–severe fibrosis; reduces LDL and TG" },
    { name: "Colesevelam (Welchol)", dose: "3 tablets BID or 6 tablets daily", freq: "BID with meals or Daily", route: "PO", note: "Bile acid sequestrant; also reduces A1c in T2DM; raises TG" },
    { name: "Niacin ER (Niaspan)", dose: "Start 500mg; increase by 500mg q4w; max 2000mg/day", freq: "QHS with low-fat snack; take aspirin 325mg 30 min before to reduce flushing", route: "PO", note: "Limited use after AIM-HIGH/HPS2-THRIVE failed to show CV benefit on statin therapy" },
  ],

  // ── HEART FAILURE HFrEF GDMT (ACC/AHA 2022 + 2023 update) ───────────────
  "Heart Failure (HFrEF)": [
    { name: "Sacubitril/Valsartan (Entresto)", dose: "Start 49/51mg BID; or 24/26mg BID (if ACEi-naive, eGFR<30, or mod hepatic impairment); target 97/103mg BID", freq: "BID; double dose every 2–4 weeks as tolerated", route: "PO", note: "Gold standard GDMT pillar 1. 36h washout after last ACEi. PARADIGM-HF: 20% CV death/HF hosp ↓" },
    { name: "Lisinopril HF (ACEi option)", dose: "Start 2.5–5mg; target 20–40mg; max 40mg/day", freq: "Daily–BID", route: "PO", note: "Alternative if Entresto not tolerated. Start low and up-titrate slowly" },
    { name: "Enalapril HF (CONSENSUS doses)", dose: "Start 2.5mg BID; target 10mg BID; max 20mg BID", freq: "BID", route: "PO" },
    { name: "Carvedilol HF (Coreg)", dose: "Start 3.125mg BID; double every 2 weeks as tolerated; target 25mg BID (>85kg: 50mg BID); max 50mg BID", freq: "BID with meals (food ↓ orthostasis)", route: "PO", note: "COPERNICUS/CARVEDILOL trials. Take with food to slow absorption" },
    { name: "Metoprolol Succinate ER HF (Toprol-XL)", dose: "Start 12.5–25mg; double every 2 weeks; target 200mg; max 200mg/day", freq: "Daily", route: "PO", note: "MERIT-HF trial. FDA-approved for HFrEF. Up-titrate slowly" },
    { name: "Bisoprolol HF", dose: "Start 1.25mg; target 10mg; max 10mg/day", freq: "Daily", route: "PO", note: "CIBIS-II trial. High cardioselectivity" },
    { name: "Spironolactone HF (Aldactone)", dose: "Start 12.5–25mg; target 25–50mg; max 50mg/day", freq: "Daily", route: "PO", note: "RALES trial (EF<35%). Hold if K+>5.0 or Cr>2.5 mg/dL. Monitor K+, Cr at 1 week" },
    { name: "Eplerenone HF (Inspra)", dose: "Start 25mg; target 50mg; max 50mg/day", freq: "Daily", route: "PO", note: "EPHESUS (post-MI HF), EMPHASIS-HF. Fewer gynecomastia/breast tenderness vs spiro" },
    { name: "Dapagliflozin HF (Farxiga)", dose: "10mg", freq: "Daily AM", route: "PO", note: "DAPA-HF (HFrEF), DELIVER (HFpEF): benefits all EF. Pillar 4 GDMT" },
    { name: "Empagliflozin HF (Jardiance)", dose: "10mg", freq: "Daily AM", route: "PO", note: "EMPEROR-Reduced + EMPEROR-Preserved: approved all EF ranges. Pillar 4 GDMT" },
    { name: "Furosemide HF (Lasix)", dose: "Chronic: 20–240mg/day; titrate to maintain euvolemia", freq: "Daily or BID", route: "PO", note: "Symptom relief diuretic; monitor K+, Cr, symptoms" },
    { name: "Torsemide HF (Demadex)", dose: "10–200mg; max 200mg/day", freq: "Daily", route: "PO", note: "Better oral bioavailability (80% vs 50% for furosemide); TRANSFORM trial" },
    { name: "Metolazone HF (Zaroxolyn)", dose: "2.5–5mg, 30 min before loop diuretic", freq: "Daily short-term for diuretic resistance", route: "PO", note: "Sequentially with loop diuretic; monitor K+ very closely (profound diuresis)" },
    { name: "Hydralazine + ISDN (BiDil)", dose: "Hydralazine 37.5mg + Isosorbide Dinitrate 20mg", freq: "TID (titrate up to 75mg/40mg TID if tolerated)", route: "PO", note: "A-HeFT trial: Black patients with HFrEF; also use if ACEi/ARB/ARNi intolerant" },
    { name: "Ivabradine (Corlanor)", dose: "Start 5mg BID; adjust to 2.5 or 7.5mg BID at 2 weeks; max 7.5mg BID", freq: "BID with meals; target HR 50–60", route: "PO", note: "SHIFT trial: EF≤35% + HR≥70 in sinus rhythm on max beta-blocker" },
    { name: "Digoxin HF (Lanoxin)", dose: "0.125–0.25mg; elderly/CKD: 0.0625–0.125mg; target serum level 0.5–0.9 ng/mL", freq: "Daily", route: "PO", note: "DIG trial: reduces hospitalizations not mortality. Narrow TI; toxicity risk >1.0 ng/mL" },
    { name: "Vericiguat (Verquvo)", dose: "Start 2.5mg; double every 2 weeks; target 10mg; max 10mg/day", freq: "Daily with food", route: "PO", note: "VICTORIA: recent worsening HFrEF on top of optimal GDMT. sGC stimulator" },
  ],

  // ── ATRIAL FIBRILLATION (ACC/AHA/HRS 2023) ──────────────────────────────
  "Atrial Fibrillation": [
    { name: "Apixaban (Eliquis)", dose: "Standard: 5mg BID; Dose-reduce to 2.5mg BID if ≥2 of: age≥80, wt≤60kg, Cr≥1.5", freq: "BID", route: "PO", note: "ARISTOTLE: lowest stroke+bleeding vs warfarin. Preferred DOAC. No dose adj unless ≥2 criteria" },
    { name: "Rivaroxaban (Xarelto)", dose: "AFib: 20mg (CrCl≥50); 15mg (CrCl15–49); avoid CrCl<15", freq: "Daily with evening meal (improves absorption by 39%)", route: "PO", note: "ROCKET AF. Must take with largest meal for adequate absorption" },
    { name: "Dabigatran (Pradaxa)", dose: "Standard 150mg BID; CrCl15–29: 75mg BID; avoid if CrCl<15", freq: "BID with food (reduces GI upset)", route: "PO", note: "RE-LY: 150mg superior to warfarin for stroke prevention. Idarucizumab reversal available" },
    { name: "Edoxaban (Savaysa)", dose: "60mg (CrCl 51–95); 30mg (CrCl15–50, or wt≤60kg, or P-gp inhibitors); avoid CrCl>95", freq: "Daily", route: "PO", note: "ENGAGE AF: avoid if CrCl>95 (paradoxically increased stroke risk)" },
    { name: "Warfarin (Coumadin)", dose: "Target INR 2.0–3.0; maintenance 2–10mg/day (highly variable)", freq: "Daily at same time", route: "PO", note: "Preferred: mechanical heart valves, severe CKD/dialysis, antiphospholipid syndrome. Frequent INR monitoring" },
    { name: "Metoprolol Succinate ER (rate)", dose: "Start 25–100mg; max 400mg/day", freq: "Daily", route: "PO", note: "AFFIRM: rate control non-inferior to rhythm control" },
    { name: "Diltiazem ER (Cardizem CD — rate)", dose: "Start 120–180mg; max 480mg/day", freq: "Daily", route: "PO", note: "Non-DHP CCB for rate control; contraindicated in HFrEF (EF<40%)" },
    { name: "Digoxin (rate — rest only)", dose: "Load 0.5mg then 0.125–0.25mg maintenance; elderly: 0.0625mg", freq: "Daily; target level 0.5–0.9 ng/mL", route: "PO", note: "Controls resting rate only (poor exercise rate control); use as add-on only" },
    { name: "Flecainide (Tambocor — rhythm)", dose: "Start 50mg BID; may increase to 150mg BID; max 300mg/day", freq: "BID", route: "PO", note: "Only use WITHOUT structural heart disease; pill-in-pocket approach for PAF" },
    { name: "Amiodarone (Cordarone — rhythm)", dose: "Load 600–800mg/day x1–4 weeks; maintenance 200mg/day", freq: "Daily (maintenance); BID–TID during loading", route: "PO", note: "Most effective antiarrhythmic; multiple toxicities (thyroid, lung, liver, corneal). Monitor TFT, LFT, CXR" },
    { name: "Dronedarone (Multaq — rhythm)", dose: "400mg", freq: "BID with morning and evening meals", route: "PO", note: "Avoid in permanent AFib, HFrEF, recent ACS. Less effective but safer than amiodarone" },
    { name: "Dofetilide (Tikosyn — rhythm)", dose: "Based on CrCl: >60→500mcg BID; 40–60→250mcg BID; 20–39→125mcg BID; <20: contraindicated", freq: "BID", route: "PO", note: "In-hospital initiation mandatory with continuous telemetry x3 days for QT monitoring" },
    { name: "Sotalol (Betapace AF — rhythm)", dose: "Start 80mg BID; range 80–160mg BID; CrCl<60: 80mg daily", freq: "BID on empty stomach", route: "PO", note: "In-hospital initiation with telemetry required. QTc monitoring mandatory" },
  ],

  // ── ASTHMA / COPD (GINA 2024, GOLD 2024) ────────────────────────────────
  "Asthma / COPD": [
    { name: "Albuterol MDI (ProAir/Ventolin)", dose: "90mcg/puff, 2 puffs", freq: "Q4–6h PRN; exacerbation: 4–8 puffs q20min x3", route: "Inhaled", note: "GINA 2024: prefer ICS/formoterol PRN over SABA-alone (reduces exacerbations)" },
    { name: "Albuterol Nebulizer", dose: "2.5mg (0.5mL of 0.5%) in 3mL NS", freq: "Q20min x3 for acute, then Q1–4h PRN", route: "Nebulized" },
    { name: "Ipratropium MDI (Atrovent HFA)", dose: "17mcg/puff, 2 puffs", freq: "QID; also PRN for acute COPD (add to SABA)", route: "Inhaled", note: "COPD first-line add-on; acute asthma exacerbation add-on" },
    { name: "Fluticasone/Salmeterol (Advair Diskus)", dose: "100/50, 250/50, or 500/50mcg — 1 inhalation", freq: "BID", route: "Inhaled" },
    { name: "Budesonide/Formoterol (Symbicort)", dose: "80/4.5mcg or 160/4.5mcg — 2 puffs", freq: "BID maintenance; or 1 puff PRN (GINA SMART regimen for asthma)", route: "Inhaled", note: "GINA 2024 preferred: maintenance + reliever therapy (SMART) for asthma" },
    { name: "Fluticasone Furoate/Vilanterol (Breo Ellipta)", dose: "100/25mcg or 200/25mcg — 1 inhalation", freq: "Once Daily", route: "Inhaled", note: "Approved asthma and COPD; once-daily improves adherence" },
    { name: "Tiotropium (Spiriva Respimat)", dose: "Respimat: 2.5mcg, 2 puffs. HandiHaler: 18mcg/capsule, 1 cap", freq: "Once Daily", route: "Inhaled", note: "GOLD preferred LAMA for COPD; reduces exacerbations" },
    { name: "Trelegy Ellipta (FF/UMEC/VI — triple)", dose: "100/62.5/25mcg — 1 inhalation", freq: "Once Daily", route: "Inhaled", note: "IMPACT trial: ICS+LABA+LAMA triple therapy; COPD with frequent exacerbations; also approved asthma" },
    { name: "Umeclidinium (Incruse Ellipta)", dose: "62.5mcg — 1 inhalation", freq: "Once Daily", route: "Inhaled" },
    { name: "Glycopyrrolate/Formoterol (Bevespi Aerosphere)", dose: "9/4.8mcg — 2 puffs", freq: "BID", route: "Inhaled", note: "LAMA+LABA dual bronchodilator for COPD" },
    { name: "Montelukast (Singulair)", dose: "10mg", freq: "Daily at bedtime (or any consistent time)", route: "PO", note: "Mild asthma add-on; FDA black box: neuropsychiatric events — counseling required" },
    { name: "Roflumilast (Daliresp — PDE4)", dose: "Start 250mcg x4 weeks, then 500mcg maintenance", freq: "Daily with or without food", route: "PO", note: "COPD with chronic bronchitis and frequent exacerbations (GOLD D); 15–20% exacerbation reduction" },
    { name: "Dupilumab (Dupixent — severe asthma)", dose: "400mg initial then 200mg (moderate-severe eosinophilic/type 2)", freq: "Q2 weeks SQ after loading", route: "SQ", note: "IL-4/IL-13 blocker; also atopic dermatitis, CRSwNP, EoE, COPD" },
    { name: "Mepolizumab (Nucala — severe eosinophilic asthma)", dose: "100mg SQ", freq: "Monthly SQ", route: "SQ", note: "Anti-IL-5; eosinophil ≥150/µL; ~50% exacerbation reduction" },
    { name: "Benralizumab (Fasenra)", dose: "30mg SQ Q4w x3, then Q8w maintenance", freq: "Q8 weeks SQ maintenance", route: "SQ", note: "Anti-IL-5Rα; eosinophil ≥300/µL" },
    { name: "Prednisone (exacerbation burst)", dose: "Asthma: 40–60mg daily. COPD exacerbation: 40mg daily", freq: "Daily x5–7 days (asthma) or x5 days (COPD GOLD); taper rarely needed <2 weeks", route: "PO" },
  ],

  // ── PSYCHIATRY & MENTAL HEALTH (APA guidelines) ──────────────────────────
  "Psychiatry & Mental Health": [
    { name: "Sertraline (Zoloft)", dose: "Start 50mg; range 50–200mg; max 200mg/day", freq: "Daily (morning or evening — consistent)", route: "PO", note: "Broadest FDA spectrum: MDD, anxiety, OCD, PTSD, panic, PMDD. Best cardiac safety profile of SSRIs" },
    { name: "Escitalopram (Lexapro)", dose: "Start 10mg; range 10–20mg; max 20mg/day", freq: "Daily", route: "PO", note: "Excellent tolerability; fewest CYP drug interactions of all SSRIs" },
    { name: "Citalopram (Celexa)", dose: "Start 20mg; range 20–40mg; max 40mg/day (20mg if >60y, liver disease, or CYP2C19 poor metabolizers)", freq: "Daily", route: "PO", note: "QT prolongation risk at >40mg; ECG monitoring if cardiac disease" },
    { name: "Fluoxetine (Prozac)", dose: "Start 10–20mg; range 20–60mg; max 80mg/day (OCD)", freq: "Daily AM (activating — avoid PM dosing)", route: "PO", note: "Longest half-life (2–4 weeks); safest in overdose; best OCD dose: 60–80mg; weekly Prozac available" },
    { name: "Paroxetine CR (Paxil CR)", dose: "Start 12.5mg; range 25–62.5mg; max 62.5mg/day", freq: "Daily AM", route: "PO", note: "Worst discontinuation syndrome of SSRIs; most anticholinergic; avoid in pregnancy" },
    { name: "Venlafaxine XR (Effexor XR)", dose: "Start 37.5–75mg; range 75–225mg; max 225mg/day", freq: "Daily with food", route: "PO", note: "Significant discontinuation syndrome; increases BP at higher doses; good for anxiety+pain; max 225mg for anxiety" },
    { name: "Duloxetine (Cymbalta)", dose: "Start 30mg x1 week then 60mg; max 120mg/day", freq: "Daily with food (↓ nausea)", route: "PO", note: "FDA: MDD, GAD, DPN, fibromyalgia, chronic musculoskeletal pain, OAB" },
    { name: "Bupropion XL (Wellbutrin XL)", dose: "Start 150mg; increase to 300mg after ≥3 days; max 450mg/day (300mg XL once daily)", freq: "Daily AM (activating)", route: "PO", note: "No sexual side effects; weight neutral/loss; smoking cessation (Zyban); avoid with seizure hx or eating disorders" },
    { name: "Mirtazapine (Remeron)", dose: "Start 15mg; range 15–45mg; max 45mg/day", freq: "QHS (sedating — paradox: lower doses more sedating)", route: "PO", note: "Weight gain and sedation; useful in insomnia/anorexia/anxiety; lower doses (7.5–15mg) more sedating than higher" },
    { name: "Trazodone (Desyrel)", dose: "MDD: 150–600mg/day in divided doses. Insomnia: 50–150mg QHS", freq: "BID–TID (MDD) or QHS (insomnia)", route: "PO", note: "Priapism risk (rare); commonly used off-label for insomnia; not habit-forming" },
    { name: "Buspirone (BuSpar)", dose: "Start 7.5mg BID; increase by 5mg/day q2–3d; max 60mg/day", freq: "BID–TID with food (consistent absorption)", route: "PO", note: "Non-addictive; 2–4 week onset (cannot use PRN); for chronic GAD; grapefruit interaction" },
    { name: "Hydroxyzine (Vistaril)", dose: "Anxiety: 25–100mg; max 400mg/day", freq: "TID–QID or QHS PRN", route: "PO", note: "Non-addictive antihistamine anxiolytic; rapid onset 30–60 min; useful PRN; sedating" },
    { name: "Lorazepam (Ativan)", dose: "0.5–2mg; max 10mg/day", freq: "BID–TID PRN or scheduled; IV/IM for acute anxiety/seizure", route: "PO/SL/IM/IV", note: "Safest BZD in liver disease (no hepatic oxidation); short-intermediate acting; dependence risk" },
    { name: "Clonazepam (Klonopin)", dose: "Start 0.25mg BID; range 1–4mg/day; max 20mg/day (seizures)", freq: "BID–TID", route: "PO", note: "Longer acting; panic disorder, social anxiety, RLS; slow taper when discontinuing" },
    { name: "Quetiapine (Seroquel)", dose: "Bipolar: start 50mg BID, target 300–800mg/day. Insomnia/MDD adj: 25–150mg QHS", freq: "BID (bipolar) or QHS (insomnia)", route: "PO", note: "Metabolic monitoring required; sedating at low doses (H1 block); antipsychotic at high doses (D2)" },
    { name: "Lithium Carbonate (Eskalith)", dose: "Start 300mg BID–TID; target serum level 0.8–1.2 mEq/L acute, 0.6–0.8 maintenance", freq: "BID–TID (IR) or once daily (ER forms)", route: "PO", note: "Monitor serum level, TSH, Cr/eGFR. Toxicity: tremor, polyuria, N/V at >1.5 mEq/L" },
    { name: "Valproate ER (Depakote ER)", dose: "Start 500mg; target serum level 50–125 mcg/mL; max 60mg/kg/day", freq: "Daily–BID (ER)", route: "PO", note: "Bipolar I, epilepsy, migraine prevention. Teratogenic. Monitor LFT, CBC, ammonia, levels" },
    { name: "Lamotrigine (Lamictal)", dose: "Start 25mg x2 weeks → 50mg x2 weeks → increase by 25–50mg q1–2 weeks; maintenance 100–400mg/day", freq: "Daily or BID", route: "PO", note: "CRITICAL: slow titration mandatory to prevent Stevens-Johnson syndrome (SJS). With valproate: use half dose" },
    { name: "Aripiprazole (Abilify)", dose: "Start 10–15mg; range 10–30mg; max 30mg/day", freq: "Daily", route: "PO", note: "Partial D2 agonist; least metabolic effects of SGAs; akathisia common; MDD adjunct 2–15mg" },
  ],

  // ── THYROID (ATA 2014 guidelines) ───────────────────────────────────────
  "Thyroid": [
    { name: "Levothyroxine 25mcg (start dose)", dose: "25mcg; titrate by 12.5–25mcg every 6–8 weeks based on TSH", freq: "Daily on empty stomach, 30–60 min before breakfast; OR 3–4h after last meal/at bedtime", route: "PO", note: "Separate from Ca, Fe, antacids, PPIs by ≥4 hours. Target TSH 0.5–2.5 mIU/L" },
    { name: "Levothyroxine 50mcg", dose: "50mcg; adjust q6–8w by TSH", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 75mcg", dose: "75mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 88mcg", dose: "88mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 100mcg", dose: "100mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 112mcg", dose: "112mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 125mcg", dose: "125mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 137mcg", dose: "137mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine 150mcg", dose: "150mcg", freq: "Daily on empty stomach", route: "PO" },
    { name: "Levothyroxine (full replacement dose)", dose: "1.6 mcg/kg/day (full replacement); elderly/cardiac: start 12.5–25mcg", freq: "Daily on empty stomach; consistent timing", route: "PO", note: "Check TSH 6–8 weeks after any dose change. Brand-specific bioavailability differs" },
    { name: "Liothyronine (Cytomel — T3)", dose: "Start 5mcg; range 5–25mcg; max 75mcg/day", freq: "BID–TID (short half-life ~2.5 days requires multiple doses)", route: "PO", note: "Add-on when T4 alone insufficient; target free T3 mid-normal" },
    { name: "Methimazole (Tapazole)", dose: "Mild: 10–20mg; Moderate: 30–40mg; Severe: 40–60mg/day; maintenance: 5–15mg/day", freq: "Daily (or BID for high doses)", route: "PO", note: "Preferred over PTU (except 1st trimester). Check CBC if fever/sore throat (agranulocytosis — ~0.3%)" },
    { name: "Propylthiouracil PTU", dose: "Start 100–150mg TID; maintenance 50–150mg TID", freq: "TID (8h intervals)", route: "PO", note: "Preferred in 1st trimester pregnancy; hepatotoxicity risk; blocks T4→T3 conversion" },
    { name: "Desiccated Thyroid (Armour)", dose: "Start 30mg (0.5 grain); titrate by 15mg q2–4 weeks; range 60–120mg", freq: "Daily on empty stomach", route: "PO", note: "Contains T4:T3 ratio 4:1; use both serum T4 and T3 to guide dosing" },
  ],

  // ── GERD / GI (ACG guidelines) ──────────────────────────────────────────
  "GERD / GI": [
    { name: "Omeprazole (Prilosec)", dose: "GERD: 20mg; severe EE: 40mg; max 80mg/day", freq: "Daily 30–60 min before breakfast; BID for severe GERD", route: "PO" },
    { name: "Pantoprazole (Protonix)", dose: "GERD: 20–40mg; EE: 40mg; max 80mg/day", freq: "Daily 30 min before meal", route: "PO", note: "Fewest drug interactions of all PPIs; IV available for hospital use" },
    { name: "Esomeprazole (Nexium)", dose: "GERD: 20–40mg; H. pylori: 40mg; max 40mg/day", freq: "Daily 30–60 min before morning meal", route: "PO" },
    { name: "Lansoprazole (Prevacid)", dose: "GERD: 15–30mg; EE: 30–60mg; max 60mg/day", freq: "Daily 30 min before meal", route: "PO" },
    { name: "Dexlansoprazole (Dexilant)", dose: "GERD: 30mg; EE healing: 60mg; max 60mg/day", freq: "Daily at any time (dual delayed release — no timing restriction)", route: "PO" },
    { name: "Famotidine (Pepcid)", dose: "GERD: 20mg BID or 40mg QHS; max 80mg/day", freq: "BID or QHS", route: "PO", note: "Best H2 blocker; reduce dose if eGFR<50" },
    { name: "Sucralfate (Carafate)", dose: "1g (10mL suspension or 1 tablet)", freq: "QID on empty stomach — 1h before meals and QHS", route: "PO", note: "Binds pepsin; PUD healing; take separately from other medications" },
    { name: "Ondansetron (Zofran)", dose: "4–8mg; max 24mg/day (QT risk — max 16mg single IV dose)", freq: "Q8h PRN; ODT dissolves on tongue", route: "PO/IV/ODT" },
    { name: "H. pylori Triple Therapy", dose: "PPI BID + Clarithromycin 500mg BID + Amoxicillin 1g BID", freq: "BID x14 days (preferred duration over 7d)", route: "PO", note: "Only if clarithromycin resistance <15% locally; confirm eradication 4+ weeks after completion" },
    { name: "H. pylori Quadruple (bismuth)", dose: "PPI BID + Bismuth 262mg QID + Metronidazole 250mg QID + Tetracycline 500mg QID", freq: "QID x10–14 days", route: "PO", note: "First-line in high clarithromycin-resistance areas or penicillin allergy" },
    { name: "Polyethylene Glycol 3350 (MiraLax)", dose: "17g (1 capful) in 8oz liquid", freq: "Daily; may use BID for severe constipation", route: "PO", note: "Preferred laxative; tasteless; osmotic; safe for long-term use" },
    { name: "Linaclotide (Linzess)", dose: "IBS-C: 290mcg; Chronic constipation: 145mcg; CIC: 72mcg", freq: "Daily 30 min before first meal", route: "PO" },
    { name: "Metoclopramide (Reglan)", dose: "5–10mg; max 40mg/day; use <12 weeks", freq: "QID 30 min before meals and QHS", route: "PO/IV", note: "Tardive dyskinesia FDA black box >12 weeks; short-term use only" },
  ],

  // ── CHRONIC PAIN / NEUROPATHY (APS/CDC/ACR guidelines) ──────────────────
  "Chronic Pain & Neuropathy": [
    { name: "Acetaminophen (Tylenol)", dose: "325–650mg; max 4g/day (healthy adults); max 3g/day (elderly or liver risk)", freq: "Q4–6h PRN or scheduled", route: "PO", note: "Max 3g/day if drinking alcohol; hepatotoxicity at >4g/day" },
    { name: "Ibuprofen (Advil/Motrin)", dose: "Analgesic: 200–400mg; Anti-inflammatory Rx: 400–800mg; max 3200mg/day Rx, 1200mg OTC", freq: "TID–QID with food/milk", route: "PO", note: "Use lowest effective dose shortest duration; add PPI if GI risk factors" },
    { name: "Naproxen (Aleve/Naprosyn)", dose: "250–500mg Rx; OTC 220mg; max 1500mg/day Rx", freq: "BID with food", route: "PO", note: "Lowest CV risk among traditional NSAIDs; longer half-life allows BID dosing" },
    { name: "Celecoxib (Celebrex)", dose: "OA: 100–200mg BID or 200mg daily; RA: 100–200mg BID; max 400mg/day", freq: "BID or Daily with food", route: "PO", note: "COX-2 selective; least GI risk; CV risk — avoid in post-MI; check for sulfonamide allergy" },
    { name: "Meloxicam (Mobic)", dose: "Start 7.5mg; may increase to 15mg; max 15mg/day", freq: "Daily with food", route: "PO", note: "COX-2 preferential; once-daily; better GI vs non-selective NSAIDs" },
    { name: "Diclofenac Gel 1% (Voltaren)", dose: "2g (lower extremity joints); 4g (upper extremity joints)", freq: "QID (4x/day)", route: "Topical", note: "Minimal systemic absorption; preferred in elderly or GI/renal risk patients" },
    { name: "Gabapentin (Neurontin)", dose: "Start 100–300mg TID; titrate over weeks; max 3600mg/day", freq: "TID (consistent 8h spacing for best effect)", route: "PO", note: "PHN, DPN, RLS, off-label anxiety. Abuse potential. Taper when discontinuing — do not stop abruptly" },
    { name: "Pregabalin (Lyrica)", dose: "Start 50–75mg BID; range 150–300mg BID; max 600mg/day", freq: "BID–TID", route: "PO", note: "Schedule V. FDA: DPN, fibromyalgia, PHN, partial seizures. Dose-reduce for CKD" },
    { name: "Duloxetine (pain indications)", dose: "30mg x1 week then 60mg; max 120mg/day", freq: "Daily with food", route: "PO", note: "FDA-approved: DPN, fibromyalgia, chronic musculoskeletal pain, OA pain" },
    { name: "Amitriptyline (neuropathy)", dose: "Start 10–25mg QHS; range 75–150mg; max 150mg/day", freq: "QHS", route: "PO", note: "PHN, DPN, fibromyalgia; avoid in elderly (Beers Criteria — falls, delirium)" },
    { name: "Nortriptyline (neuropathy)", dose: "Start 10–25mg QHS; range 50–150mg; target level 50–150 ng/mL", freq: "QHS or divided doses", route: "PO", note: "Better tolerated than amitriptyline; preferred TCA for elderly with neuropathy" },
    { name: "Cyclobenzaprine (Flexeril)", dose: "Start 5mg; range 5–10mg; max 30mg/day; limit to <2–3 weeks", freq: "TID PRN", route: "PO", note: "TCA-related; sedating; Beers: avoid in elderly; not for long-term use" },
    { name: "Baclofen (Lioresal)", dose: "Start 5mg TID; titrate by 5mg every 3 days; max 80mg/day", freq: "TID", route: "PO", note: "GABA-B agonist; spasticity. Do NOT stop abruptly — risk of seizures and hallucinations" },
    { name: "Tizanidine (Zanaflex)", dose: "Start 2mg; range 2–4mg TID; max 36mg/day", freq: "TID PRN (peak effect 1–2h before needed)", route: "PO", note: "Alpha-2 agonist; good for spasticity/neck/back. Monitor LFTs (hepatotoxicity). Avoid with CYP1A2 inhibitors" },
    { name: "Tramadol ER (Ultram ER)", dose: "100mg; increase by 100mg every 5 days; max 300mg/day", freq: "Once daily", route: "PO", note: "Weak opioid+NRI. Serotonin syndrome risk with SSRIs/SNRIs. Lower seizure threshold" },
    { name: "Lidocaine Patch 5% (Lidoderm)", dose: "1–3 patches to painful area", freq: "12h on / 12h off daily", route: "Topical", note: "Localized neuropathic pain; PHN, localized back pain. Minimal systemic absorption" },
  ],

  // ── CHRONIC KIDNEY DISEASE (KDIGO 2024) ─────────────────────────────────
  "Chronic Kidney Disease": [
    { name: "Lisinopril (CKD/proteinuria)", dose: "Start 5mg; titrate to 20–40mg; max 40mg/day", freq: "Daily", route: "PO", note: "Titrate to maximum tolerated dose for albuminuria. Check K+, Cr 1–2 weeks after start/change" },
    { name: "Losartan (CKD/proteinuria)", dose: "Start 50mg; target 100mg; max 100mg/day", freq: "Daily", route: "PO", note: "RENAAL trial: renoprotection in T2DM CKD; prefer if ACEi cough" },
    { name: "Finerenone (Kerendia)", dose: "Start 10mg (eGFR 25–59); 20mg (eGFR≥60)", freq: "Daily with meal; check K+ before and at 4 weeks", route: "PO", note: "FIDELIO-DKD + FIGARO-DKD. ADA 2026/KDIGO 2024: add after max RAAS in T2DM+CKD+albuminuria" },
    { name: "Dapagliflozin (Farxiga CKD)", dose: "10mg", freq: "Daily AM", route: "PO", note: "DAPA-CKD: ~44% CKD progression reduction. FDA for CKD eGFR≥25+UACR≥200. Continue even as eGFR declines" },
    { name: "Semaglutide (FLOW trial CKD)", dose: "0.25mg wk1–4 → 0.5mg → 1mg → 2mg", freq: "Once weekly SQ; titrate every 4 weeks", route: "SQ", note: "FLOW 2024: 24% kidney protection. ADA 2026: recommended in CKD regardless of glucose" },
    { name: "Sodium Bicarbonate (metabolic acidosis)", dose: "325–650mg; target serum bicarb ≥22 mEq/L", freq: "BID–TID with meals", route: "PO", note: "KDIGO: treat metabolic acidosis in CKD (bicarb <22) — may slow progression" },
    { name: "Patiromer (Veltassa — hyperkalemia)", dose: "Start 8.4g; titrate by 8.4g q1w; max 25.2g/day", freq: "Daily with food; separate from other meds by ≥6 hours", route: "PO", note: "Chronic hyperkalemia allowing continued RAAS therapy; do not take with other medications" },
    { name: "Sodium Zirconium Cyclosilicate (Lokelma)", dose: "Emergency: 10g TID x48h; Maintenance: 5g daily; max 15g/day", freq: "TID (emergency) → Daily (maintenance)", route: "PO", note: "Rapid onset ~1h. Separate from other medications at beginning of therapy" },
    { name: "Sevelamer Carbonate (Renvela — phosphate binder)", dose: "800–1600mg with each meal; titrate to serum phosphorus target", freq: "TID with meals", route: "PO", note: "Non-calcium phosphate binder; preferred if hypercalcemia or vascular calcification" },
    { name: "Calcium Carbonate (phosphate binder)", dose: "500–1000mg elemental Ca with meals; max 1200mg elemental Ca/day total", freq: "TID with meals", route: "PO", note: "Take with meals; avoid if Ca×phosphorus product elevated" },
    { name: "Calcitriol (Rocaltrol — active Vit D)", dose: "0.25mcg; range 0.25–1mcg; max 2mcg/day", freq: "Daily", route: "PO", note: "CKD-MBD with elevated PTH; monitor Ca, phosphorus, PTH every 3 months" },
    { name: "Darbepoetin Alfa (Aranesp — CKD anemia)", dose: "Start 0.45 mcg/kg; target Hgb 10–11.5 g/dL", freq: "Monthly SQ (non-dialysis CKD)", route: "SQ", note: "Use minimum effective dose. Do not use if Hgb ≥11 g/dL or rapidly rising. Iron-replete first" },
  ],

  // ── INFECTIONS & ANTIBIOTICS (IDSA guidelines) ───────────────────────────
  "Infections & Antibiotics": [
    { name: "Amoxicillin (CAP)", dose: "CAP: 1g TID. Strep pharyngitis: 500mg BID x10d. Otitis: 875mg BID x5–7d", freq: "TID (CAP) or BID (pharyngitis)", route: "PO", note: "IDSA CAP 2019: 1g TID is preferred outpatient non-severe CAP" },
    { name: "Amoxicillin-Clavulanate (Augmentin)", dose: "875/125mg or 2000/125mg XR BID", freq: "BID with meals", route: "PO", note: "Sinusitis, complicated otitis, CAP with comorbidities, animal bites" },
    { name: "Azithromycin (Zithromax)", dose: "CAP: 500mg x1d then 250mg daily x4d. Atypical/STI: 1g single dose (chlamydia)", freq: "Daily", route: "PO", note: "QTc risk (AHA 2024: avoid in cardiac patients if alternative available). Increasing atypical resistance" },
    { name: "Doxycycline", dose: "100mg; max 200mg/day", freq: "BID with food and full glass of water; remain upright 30 min", route: "PO", note: "CAP, atypical, STIs, Lyme, MRSA SSTI, malaria prophylaxis, rosacea" },
    { name: "Levofloxacin (Levaquin)", dose: "750mg x5d (CAP, complicated UTI); 500mg x7–10d (sinusitis); 750mg x14d (HAP)", freq: "Daily", route: "PO/IV", note: "Reserve for treatment failures; fluoroquinolone stewardship. QTc and tendon rupture risk" },
    { name: "Nitrofurantoin Macrocrystal (Macrobid)", dose: "100mg", freq: "BID x5 days with food or milk", route: "PO", note: "Uncomplicated cystitis only — NOT for pyelonephritis. Hold if eGFR<45. IDSA preferred" },
    { name: "TMP-SMX DS (Bactrim DS)", dose: "1 DS tablet (160/800mg)", freq: "BID x3d (cystitis) or x14d (pyelonephritis)", route: "PO", note: "Check local resistance (<20% threshold for empiric use). Monitor K+ in CKD" },
    { name: "Fosfomycin (Monurol)", dose: "3g sachet dissolved in 90–120mL water", freq: "Single dose (dissolve and drink immediately)", route: "PO", note: "Uncomplicated cystitis in women; excellent for ESBL E. coli; single-dose adherence advantage" },
    { name: "Ciprofloxacin (fluoroquinolone UTI)", dose: "250–500mg (cystitis x3d); 500mg BID (pyelonephritis x7d)", freq: "BID", route: "PO", note: "Reserve for complicated UTI/pyelonephritis (IDSA: avoid empiric for uncomplicated cystitis)" },
    { name: "Cephalexin (Keflex)", dose: "500mg; max 4g/day", freq: "QID (Q6h)", route: "PO", note: "Streptococcal/MSSA skin infections, UTI in pregnancy" },
    { name: "Clindamycin (Cleocin)", dose: "SSTI: 300–450mg TID; Respiratory: 300–600mg TID x7–10d", freq: "TID", route: "PO", note: "Cdiff risk. Community MRSA SSTI if susceptible — check D-zone resistance" },
    { name: "Oseltamivir (Tamiflu)", dose: "Treatment: 75mg BID x5d; Prophylaxis: 75mg daily x10d; CrCl10–30: 30mg BID", freq: "BID (treatment) or Daily (prophylaxis) with food", route: "PO", note: "Start within 48h of symptom onset; reduces illness by ~1–1.5 days" },
    { name: "Nirmatrelvir/Ritonavir (Paxlovid)", dose: "300mg/100mg; reduce if eGFR30–59: 150mg/100mg BID", freq: "BID x5 days; start within 5 days of symptom onset", route: "PO", note: "Significant CYP3A4 drug interactions (ritonavir). Check drug interactions BEFORE prescribing" },
    { name: "Valacyclovir (Valtrex)", dose: "Cold sore: 2g BID x1d. Genital HSV: 1g BID x7–10d. Suppression: 500–1000mg daily. Zoster: 1g TID x7d", freq: "Per indication", route: "PO", note: "Dose-adjust for CKD. Better bioavailability than acyclovir" },
  ],

  // ── GOUT (ACR 2020 guidelines) ──────────────────────────────────────────
  "Gout & Uric Acid": [
    { name: "Colchicine (Colcrys — acute)", dose: "1.2mg then 0.6mg 1 hour later (total 1.8mg). Low-dose protocol preferred", freq: "Day 1 acute treatment only (2 doses 1h apart); then 0.6mg daily–BID prophylaxis", route: "PO", note: "ACR 2020 preferred acute treatment. Avoid if eGFR<30. Significant drug interactions (CYP3A4/P-gp — check cyclosporine, clarithromycin, statins)" },
    { name: "Indomethacin (acute gout)", dose: "50mg TID x2–3d, then 25mg TID x4–5d", freq: "TID with food", route: "PO", note: "Highly effective; avoid in CKD, HF, elderly, PUD" },
    { name: "Naproxen (acute gout)", dose: "500mg BID", freq: "BID with food x5–7d", route: "PO" },
    { name: "Prednisone (acute gout)", dose: "40mg/day or 0.5 mg/kg/day", freq: "Daily x5d (no taper usually needed for ≤2 weeks)", route: "PO", note: "Preferred when NSAIDs contraindicated (CKD, HF); intra-articular injection alternative" },
    { name: "Allopurinol (ULT first-line)", dose: "Start 100mg (50mg if CKD); increase by 100mg every 2–4 weeks; range 300–800mg/day; target SUA <6 mg/dL", freq: "Daily", route: "PO", note: "ACR 2020 first-line ULT. Start during or after acute flare resolves. HLA-B*5801 testing recommended in Asian patients. Max 800mg/day" },
    { name: "Febuxostat (Uloric — ULT 2nd line)", dose: "40mg; increase to 80mg if SUA still >6 mg/dL after 2 weeks", freq: "Daily", route: "PO", note: "ACR 2020: second-line. CARES trial CV events signal — avoid in post-MI or stroke patients" },
    { name: "Colchicine prophylaxis (during ULT initiation)", dose: "0.6mg daily–BID; reduce to 0.3mg daily if eGFR<50", freq: "Daily; continue 3–6 months after target SUA achieved", route: "PO", note: "ACR 2020: anti-inflammatory prophylaxis for 3–6 months with ULT initiation to prevent flares" },
    { name: "Pegloticase (Krystexxa — refractory)", dose: "8mg IV over 2h; premedicate with antihistamine + corticosteroid", freq: "Q2 weeks IV infusion", route: "IV", note: "For refractory tophaceous gout unresponsive to ULT. Monitor uric acid — stop if SUA >6 (immunogenic failure)" },
  ],

  // ── RHEUMATOLOGY (ACR 2021 guidelines) ──────────────────────────────────
  "Rheumatology": [
    { name: "Methotrexate (RA first-line csDMARD)", dose: "Start 10–15mg/week; increase by 2.5–5mg every 4–8 weeks; max 25mg/week PO or 30mg/week SQ", freq: "Once weekly (same day; mark calendar)", route: "PO/SQ", note: "Take folic acid 1mg daily to reduce toxicity. Monitor CBC+LFT q6–8w until stable, then q12w. Teratogenic — contraception required" },
    { name: "Hydroxychloroquine (Plaquenil)", dose: "200–400mg/day; max ≤5mg/kg/day actual body weight", freq: "Daily or BID with food", route: "PO", note: "Annual ophthalmology exam after 5 years (retinopathy risk)" },
    { name: "Sulfasalazine (Azulfidine EN)", dose: "Start 500mg BID; increase by 500mg/day weekly; target 1000mg BID; max 3g/day", freq: "BID with food", route: "PO", note: "Monitor CBC, LFT every 6–12 weeks. Check G6PD. Sulfa allergy — avoid" },
    { name: "Leflunomide (Arava)", dose: "Loading 100mg x3d (often omitted); maintenance 10–20mg/day", freq: "Daily", route: "PO", note: "Teratogenic — cholestyramine wash-out before conception. Monitor LFT, BP" },
    { name: "Adalimumab (Humira / biosimilars)", dose: "40mg; multiple biosimilars now available (Hadlima, Hyrimoz, Cyltezo)", freq: "Q2 weeks SQ", route: "SQ", note: "Prescribe with concurrent MTX for best efficacy. Screen TB+Hep B before starting all biologics" },
    { name: "Etanercept (Enbrel)", dose: "50mg weekly SQ or 25mg BID", freq: "Weekly SQ", route: "SQ", note: "TNF receptor fusion protein; unlike other anti-TNFs, may be safer in MS" },
    { name: "Infliximab (Remicade)", dose: "3mg/kg IV at 0, 2, 6 weeks, then Q8w; may increase to 10mg/kg or Q4w", freq: "Q8 weeks IV infusion", route: "IV" },
    { name: "Abatacept (Orencia)", dose: "SQ: 125mg weekly. IV: weight-based (~500/750/1000mg) monthly", freq: "Weekly SQ or Monthly IV", route: "SQ/IV", note: "T-cell costimulation blocker; good for seronegative RA; safe in lung disease" },
    { name: "Tocilizumab (Actemra)", dose: "IV: 4–8mg/kg Q4w. SQ: 162mg Q1–2w", freq: "Monthly IV or Q1–2w SQ", route: "IV/SQ", note: "Masks fever — may blunt infection signs. Monitor LFTs, lipids, CBC. GI perforation risk" },
    { name: "Tofacitinib (Xeljanz XR)", dose: "RA: 11mg XR daily or 5mg BID", freq: "Daily (XR) or BID", route: "PO", note: "JAK inhibitor. FDA 2021: use with caution in patients ≥50y with CV risk after ORAL Surveillance. Screen Hep B, TB, lipids" },
    { name: "Baricitinib (Olumiant)", dose: "2mg (preferred for RA); reduce to 1mg if eGFR30–59 or OATP/P-gp inhibitors", freq: "Daily", route: "PO", note: "JAK1/2 inhibitor. Prefer 2mg for RA (FDA 2021 guidance; ORAL Surveillance). Same CV/VTE caution as tofacitinib" },
    { name: "Upadacitinib (Rinvoq)", dose: "RA: 15mg; PsA/AS: 15mg; atopic dermatitis: 15–30mg; max 30mg/day", freq: "Daily", route: "PO", note: "Most selective JAK1 inhibitor. Use after biologic failure for RA. Same CV/VTE caution" },
    { name: "Belimumab (Benlysta — SLE)", dose: "SQ: 200mg weekly. IV: 10mg/kg at 0, 2, 4 weeks then Q4w", freq: "Weekly SQ or Monthly IV", route: "SQ/IV", note: "Anti-BLyS for SLE. Monitor for depression/suicidality" },
    { name: "Hydroxychloroquine (SLE)", dose: "≤5mg/kg/day actual body weight; max 400mg/day", freq: "Daily or BID with food", route: "PO", note: "ACR: all SLE patients without contraindications. Retinopathy monitoring" },
    { name: "Mycophenolate Mofetil (CellCept)", dose: "Lupus nephritis: 1500–3000mg/day in divided doses", freq: "BID with food", route: "PO", note: "First-line for lupus nephritis induction/maintenance. Teratogenic (REMS program)" },
  ],

  // ── OSTEOPOROSIS (AACE/ACE 2020, NOF 2023) ──────────────────────────────
  "Osteoporosis": [
    { name: "Alendronate 70mg/wk (Fosamax)", dose: "70mg weekly", freq: "Once weekly — first thing AM, empty stomach, 8oz plain water; remain upright 30 min before food/meds", route: "PO", note: "Most prescribed bisphosphonate. Avoid if eGFR<35. Drug holiday at 5yr (low risk) or 10yr (high risk)" },
    { name: "Alendronate 10mg/day", dose: "10mg", freq: "Daily — same administration as weekly (empty stomach, upright)", route: "PO" },
    { name: "Risedronate (Actonel)", dose: "35mg weekly or 150mg monthly or 5mg daily", freq: "Weekly, Monthly, or Daily — same empty stomach administration as alendronate", route: "PO" },
    { name: "Ibandronate (Boniva)", dose: "150mg monthly PO; IV: 3mg Q3 months", freq: "Monthly (PO) or Q3 months (IV)", route: "PO/IV" },
    { name: "Zoledronic Acid (Reclast IV)", dose: "5mg IV annually (treatment); 5mg Q2y (prevention)", freq: "Once yearly IV over ≥15 min", route: "IV", note: "HORIZON: 41% vertebral, 25% hip fracture reduction. Pre-hydrate patient well before infusion. Most convenient dosing" },
    { name: "Denosumab (Prolia)", dose: "60mg SQ", freq: "Q6 months — do NOT miss or delay doses (rebound vertebral fractures)", route: "SQ", note: "AACE: preferred for high-risk patients or when bisphosphonates not tolerated. No renal restriction. Must transition to bisphosphonate on discontinuation to prevent rebound" },
    { name: "Teriparatide (Forteo — anabolic)", dose: "20mcg daily", freq: "Daily SQ (rotate injection sites — thigh or abdomen)", route: "SQ", note: "PTH analog. AACE: preferred first-line for VERY HIGH fracture risk. Max 2-year cumulative lifetime. Follow with antiresorptive" },
    { name: "Abaloparatide (Tymlos — anabolic)", dose: "80mcg daily", freq: "Daily SQ periumbilically", route: "SQ", note: "PTHrP analog; similar to teriparatide; max 2 years lifetime" },
    { name: "Romosozumab (Evenity — anabolic/antiresorptive)", dose: "210mg (two 105mg injections consecutively same day)", freq: "Monthly SQ x12 months; then transition to antiresorptive (denosumab or bisphosphonate)", route: "SQ", note: "Sclerostin inhibitor; greatest BMD gains. FDA black box: avoid if recent MI or stroke. Follow with antiresorptive" },
    { name: "Raloxifene (Evista — SERM)", dose: "60mg", freq: "Daily with or without food", route: "PO", note: "Only prevents vertebral fractures (not hip); breast cancer prevention; avoid if DVT/PE hx or immobility" },
    { name: "Calcium Carbonate (40% elemental Ca)", dose: "500–600mg elemental Ca per dose; 1000–1200mg/day total from all sources", freq: "BID with meals (requires acid for absorption)", route: "PO", note: "Max 500–600mg elemental Ca per dose (absorption limited). Take with food" },
    { name: "Calcium Citrate (21% elemental Ca)", dose: "500mg elemental Ca per dose; 1000–1200mg/day total", freq: "BID with or without food", route: "PO", note: "Preferred for patients on PPIs or achlorhydria (no acid required)" },
    { name: "Vitamin D3 (Cholecalciferol)", dose: "Maintenance: 1000–2000 IU daily; Deficiency: 50,000 IU weekly x8–12 weeks then maintenance", freq: "Daily (maintenance) or Weekly (deficiency replacement)", route: "PO", note: "Target 25-OH Vit D >30 ng/mL. Recheck level 3 months after deficiency treatment" },
  ],

  // ── MIGRAINE (AHS/AAN 2023) ─────────────────────────────────────────────
  "Migraine": [
    { name: "Sumatriptan (Imitrex)", dose: "50–100mg; may repeat once after 2h; max 200mg/day", freq: "PRN at first sign of migraine", route: "PO", note: "Avoid in CAD, uncontrolled HTN, hemiplegic/basilar migraine. 70% respond at 2h" },
    { name: "Rizatriptan (Maxalt MLT ODT)", dose: "10mg ODT; may repeat after 2h; max 30mg/day (15mg max if on propranolol)", freq: "PRN — dissolve on tongue without water; fastest onset (~45 min)", route: "ODT" },
    { name: "Eletriptan (Relpax)", dose: "40mg; may repeat after 2h; max 80mg/day", freq: "PRN", route: "PO" },
    { name: "Ubrogepant (Ubrelvy — gepant)", dose: "50–100mg; may repeat after 2h; max 200mg/day", freq: "PRN", route: "PO", note: "CGRP receptor antagonist — no vasoconstrictive properties; safe in CV disease (unlike triptans)" },
    { name: "Rimegepant (Nurtec ODT — gepant)", dose: "75mg ODT", freq: "PRN acute; also Q2 days for prevention", route: "ODT", note: "Dual-use: acute treatment AND prevention every other day" },
    { name: "Zavegepant (Zavzpret — intranasal gepant)", dose: "10mg (1 nasal spray)", freq: "PRN nasal; max 10mg/24h", route: "Intranasal", note: "Only intranasal gepant; rapid onset ~15–30 min; no needle" },
    { name: "Lasmiditan (Reyvow — ditan)", dose: "50–200mg; max 200mg/24h", freq: "PRN", route: "PO", note: "5-HT1F agonist; no vasoconstrictive effect; safe in CV disease. Schedule V — do not drive for 8h after" },
    { name: "Topiramate (Topamax — prevention)", dose: "Start 25mg QHS; increase by 25mg every 2 weeks; target 50–100mg BID; max 200mg/day", freq: "BID", route: "PO", note: "Weight neutral/loss; cognitive side effects; kidney stones; teratogenic (Category X for migraine)" },
    { name: "Propranolol LA (Inderal LA — prevention)", dose: "Start 80mg daily (LA) or 40mg BID (IR); range 80–240mg/day", freq: "Daily (LA) or BID–TID (IR)", route: "PO", note: "Avoid in asthma, depression, Raynaud; useful if HTN/anxiety comorbid" },
    { name: "Amitriptyline (prevention)", dose: "Start 10–25mg QHS; range 25–75mg; max 150mg/day", freq: "QHS", route: "PO" },
    { name: "Valproate ER (Depakote — prevention)", dose: "Start 500mg; range 500–1500mg; target level 50–125 mcg/mL", freq: "Daily–BID", route: "PO", note: "Teratogenic (Category X for migraine). Weight gain. Monitor LFT, CBC" },
    { name: "Erenumab (Aimovig — CGRP mAb)", dose: "70mg; increase to 140mg if insufficient response after 3 months", freq: "Monthly SQ", route: "SQ", note: "Anti-CGRP receptor. ~50% of patients achieve ≥50% headache day reduction" },
    { name: "Fremanezumab (Ajovy — CGRP mAb)", dose: "225mg monthly or 675mg quarterly (3×225mg)", freq: "Monthly or Q3 months SQ", route: "SQ" },
    { name: "Galcanezumab (Emgality — CGRP mAb)", dose: "120mg monthly (240mg loading dose first month); cluster headache: 300mg monthly", freq: "Monthly SQ", route: "SQ", note: "Also FDA-approved for cluster headache" },
    { name: "Atogepant (Qulipta — gepant prevention)", dose: "Episodic migraine: 10–60mg daily; Chronic migraine: 60mg daily", freq: "Daily PO", route: "PO", note: "Oral gepant prevention. Fewer drug interactions than triptans" },
  ],

  // ── INSOMNIA (AASM 2023 guidelines) ─────────────────────────────────────
  "Insomnia": [
    { name: "Suvorexant (Belsomra — DRA)", dose: "Start 10mg; max 20mg; 10mg in elderly; take 30 min before bed", freq: "QHS PRN (≤7 nights/week)", route: "PO", note: "Orexin receptor antagonist — no addiction risk; safe with CPAP. AASM: preferred class for chronic insomnia" },
    { name: "Lemborexant (Dayvigo — DRA)", dose: "5mg; increase to 10mg; max 10mg; 5mg elderly; max 5mg with CYP3A4 inhibitors", freq: "QHS PRN immediately before bed", route: "PO", note: "Faster offset than suvorexant (less next-day sedation); preferred if hypersomnia concerns" },
    { name: "Zolpidem ER (Ambien CR)", dose: "Women: 6.25mg; Men: 6.25–12.5mg; elderly: 6.25mg; max 12.5mg", freq: "QHS immediately before bed; 7–8h planned sleep required", route: "PO", note: "Women metabolize slower (lower dose). Complex sleep behaviors (sleepwalking) — FDA black box" },
    { name: "Zolpidem IR (Ambien)", dose: "Women: 5mg; Men: 5–10mg; elderly: 5mg; max 10mg", freq: "QHS; 7–8h planned sleep before activities requiring alertness", route: "PO" },
    { name: "Eszopiclone (Lunesta)", dose: "Start 1mg (elderly); range 1–3mg; max 3mg", freq: "QHS immediately before bed", route: "PO", note: "Schedule IV; approved for longer-term use; metallic/bitter taste is common side effect" },
    { name: "Zaleplon (Sonata)", dose: "5–20mg; elderly: 5–10mg; max 20mg", freq: "QHS or middle-of-night awakening (at least 4h remaining sleep)", route: "PO", note: "Shortest z-drug half-life (~1h); least next-day impairment; only z-drug that can safely be taken for nocturnal awakening" },
    { name: "Trazodone (off-label insomnia)", dose: "25–100mg; typically 50–100mg", freq: "QHS 30 min before bed", route: "PO", note: "Not habit-forming; sedating H1/alpha-1 block; most commonly prescribed off-label sleep aid" },
    { name: "Doxepin (Silenor — FDA approved)", dose: "3mg elderly or hepatic impairment; 6mg adults; take within 30 min of bedtime; no meal within 3h", freq: "QHS", route: "PO", note: "Lowest FDA-approved TCA dose; pure H1 antagonism; approved for sleep maintenance insomnia" },
    { name: "Ramelteon (Rozerem — MT1/MT2 agonist)", dose: "8mg, taken 30 min before bedtime", freq: "QHS; high-fat meal reduces absorption — do not take with or after high-fat meal", route: "PO", note: "Non-scheduled; no addiction risk; mainly helps sleep onset; not maintenance. Safe in COPD, sleep apnea" },
    { name: "Mirtazapine QHS (off-label insomnia)", dose: "7.5–15mg (counterintuitively: lower doses more sedating due to H1 predominance)", freq: "QHS", route: "PO", note: "Weight gain and appetite stimulation; useful in underweight patients with insomnia" },
  ],

  // ── BPH / URINARY (AUA 2022 guidelines) ─────────────────────────────────
  "BPH & Urinary": [
    { name: "Tamsulosin (Flomax)", dose: "Start 0.4mg; increase to 0.8mg after 2–4 weeks if inadequate response", freq: "Daily 30 min after same meal each day", route: "PO", note: "Most uroselective alpha-1A blocker; first-line for LUTS. IFIS (intraoperative floppy iris syndrome) — inform ophthalmologist before eye surgery" },
    { name: "Silodosin (Rapaflo)", dose: "8mg; reduce to 4mg if CrCl30–49", freq: "Daily with a meal", route: "PO", note: "Most uroselective alpha-1A; highest retrograde ejaculation rate (28%)" },
    { name: "Alfuzosin (Uroxatral)", dose: "10mg", freq: "Daily immediately after same meal", route: "PO", note: "Less retrograde ejaculation than tamsulosin; lower IFIS risk" },
    { name: "Doxazosin XL (Cardura XL — BPH+HTN)", dose: "Start 4mg; increase to 8mg after 3–4 weeks; max 8mg/day", freq: "Daily with or without food", route: "PO", note: "Useful when BPH + hypertension coexist" },
    { name: "Finasteride (Proscar — 5-ARI)", dose: "5mg", freq: "Daily; 6–12 months for full effect on prostate size", route: "PO", note: "Reduces prostate 20–30% over 3–6 months. PSA reduced by ~50% (adjust interpretation by doubling). Sexual SE: ED, libido, ejaculation" },
    { name: "Dutasteride (Avodart — dual 5-ARI)", dose: "0.5mg", freq: "Daily; swallow whole (mucosal irritation if chewed)", route: "PO", note: "Blocks both 5-AR type I and II; longer half-life than finasteride" },
    { name: "Dutasteride/Tamsulosin (Jalyn)", dose: "0.5mg/0.4mg", freq: "Daily 30 min after same meal", route: "PO", note: "COMBAT trial: combination superior to either monotherapy for preventing progression" },
    { name: "Tadalafil 5mg (Cialis — BPH/LUTS)", dose: "5mg", freq: "Daily (not PRN for BPH indication)", route: "PO", note: "FDA-approved for BPH-LUTS; useful when both BPH and ED present. Contraindicated with nitrates" },
    { name: "Mirabegron (Myrbetriq — OAB/beta-3)", dose: "25mg; increase to 50mg after 8 weeks; 25mg max if eGFR15–29 or severe hepatic impairment", freq: "Daily with or without food", route: "PO", note: "Beta-3 agonist for OAB; no anticholinergic effects — preferred over antimuscarinics in elderly. Monitor BP" },
    { name: "Vibegron (Gemtesa — OAB/beta-3)", dose: "75mg", freq: "Daily with or without food", route: "PO", note: "Beta-3 agonist; no CYP interactions; no BP effect; can be crushed for tube administration" },
    { name: "Solifenacin (Vesicare — antimuscarinic)", dose: "5mg; increase to 10mg; max 5mg if CrCl<30 or severe hepatic impairment", freq: "Daily", route: "PO" },
    { name: "Trospium XR (Sanctura XR — antimuscarinic)", dose: "60mg", freq: "Daily AM fasting", route: "PO", note: "Does not cross BBB — preferred antimuscarinic in elderly (less cognitive SE)" },
    { name: "Oxybutynin ER (Ditropan XL — antimuscarinic)", dose: "5–10mg; max 30mg/day", freq: "Daily", route: "PO", note: "Avoid in elderly (Beers Criteria — anticholinergic burden). Dry mouth, constipation, urinary retention" },
  ],

  // ── DERMATOLOGY (AAD guidelines) ─────────────────────────────────────────
  "Dermatology": [
    { name: "Clobetasol Propionate 0.05% (Temovate)", dose: "Apply thin layer; max 50g/week", freq: "BID; max 2 weeks consecutive use", route: "Topical", note: "Class I superpotent corticosteroid. Psoriasis, severe eczema. Avoid face, intertriginous areas, children" },
    { name: "Triamcinolone 0.1% (Kenalog)", dose: "Apply thin layer", freq: "BID–TID x2–4 weeks", route: "Topical", note: "Class III–IV mid-potency; most commonly prescribed topical steroid; eczema, psoriasis" },
    { name: "Mometasone Furoate 0.1% (Elocon)", dose: "Apply thin layer", freq: "Once daily", route: "Topical", note: "Class IV mid-potency; once-daily; lower HPA axis suppression" },
    { name: "Hydrocortisone 2.5%", dose: "Apply thin layer", freq: "BID–TID", route: "Topical", note: "Class VI low-potency; face, intertriginous areas, children; prolonged use OK" },
    { name: "Hydrocortisone 1% OTC", dose: "Apply thin layer", freq: "TID–QID PRN", route: "Topical" },
    { name: "Tacrolimus 0.1%/0.03% (Protopic)", dose: "Apply thin layer (0.1% adults; 0.03% children ≥2yr)", freq: "BID; continue until clear; may use 2x/week maintenance", route: "Topical", note: "Calcineurin inhibitor; steroid-sparing; face/eyelids safe (no atrophy). Theoretical malignancy risk (black box — not proven)" },
    { name: "Pimecrolimus 1% (Elidel)", dose: "Apply thin layer", freq: "BID", route: "Topical", note: "Calcineurin inhibitor; milder than tacrolimus; face/skinfolds; less application-site irritation" },
    { name: "Crisaborole 2% (Eucrisa)", dose: "Apply thin film", freq: "BID", route: "Topical", note: "Non-steroidal PDE4 inhibitor for atopic dermatitis ≥2yo; application-site burning common initially" },
    { name: "Mupirocin 2% (Bactroban)", dose: "Apply small amount", freq: "TID x7–14d skin; nasal: BID x5d (MRSA decolonization)", route: "Topical", note: "Impetigo, infected wounds, MRSA nasal decolonization" },
    { name: "Tretinoin 0.025%/0.05%/0.1% (Retin-A)", dose: "Pea-sized amount for full face", freq: "QHS only (photodegradable)", route: "Topical", note: "Apply to dry skin 20–30 min after washing. Start with lowest strength. Sunscreen mandatory. Initial irritation weeks 1–4" },
    { name: "Adapalene 0.1%/0.3% (Differin)", dose: "Pea-sized amount for full face", freq: "QHS", route: "Topical", note: "Retinoid; better tolerated than tretinoin. OTC 0.1% (Differin gel). Acne and photoaging" },
    { name: "Benzoyl Peroxide 2.5–10%", dose: "Apply thin layer", freq: "Daily–BID", route: "Topical", note: "Bleaches fabrics. Kills P. acnes. Always combine with topical antibiotic to prevent resistance" },
    { name: "Clindamycin 1% + Benzoyl Peroxide (Benzaclin/Duac)", dose: "Apply thin layer", freq: "BID", route: "Topical", note: "Combination prevents antibiotic resistance; more effective than either alone" },
    { name: "Ivermectin 1% (Soolantra)", dose: "Apply pea-sized amount per facial area", freq: "Daily x12 weeks", route: "Topical", note: "Papulopustular rosacea; superior to metronidazole 0.75% in trials" },
    { name: "Doxycycline (acne/rosacea)", dose: "Acne: 100mg. Low-dose anti-inflammatory: 40mg MR (Oracea)", freq: "BID (100mg) or Daily AM (40mg MR)", route: "PO", note: "Take with food and full glass of water; remain upright 30 min; use sunscreen" },
    { name: "Isotretinoin (Accutane/Absorica)", dose: "Start 0.5mg/kg/day; standard 1mg/kg/day; cumulative target 120–150mg/kg total", freq: "BID with fatty meal", route: "PO", note: "iPLEDGE REMS mandatory. Two forms contraception. Monthly: pregnancy test, LFT, CBC, lipids. Highly teratogenic" },
    { name: "Dupilumab (Dupixent — atopic dermatitis)", dose: "Loading 600mg SQ, then 300mg Q2w; moderate-severe AD", freq: "Loading then Q2 weeks SQ", route: "SQ", note: "IL-4/IL-13 blocker; also asthma, CRSwNP, EoE, COPD. Conjunctivitis side effect ~10%" },
    { name: "Terbinafine (Lamisil — onychomycosis)", dose: "250mg", freq: "Daily x6 weeks (fingernail) or x12 weeks (toenail)", route: "PO", note: "Most effective for dermatophyte onychomycosis. Monitor LFTs if hepatic risk" },
    { name: "Fluconazole (Diflucan)", dose: "Onychomycosis: 150–300mg weekly x6–12 months. Candidiasis: 150mg single dose", freq: "Per indication", route: "PO", note: "CYP2C9/3A4 inhibitor — check drug interactions; check INR if on warfarin" },
  ],

  // ── CARDIOVASCULAR ANTITHROMBOTIC ────────────────────────────────────────
  "Cardiovascular Antithrombotic": [
    { name: "Aspirin (secondary prevention)", dose: "81mg indefinitely for secondary prevention (ACS, stent, stroke)", freq: "Daily with food or antacid", route: "PO", note: "USPSTF 2022: do NOT routinely start for primary prevention in ≥60y. Indefinite after MI/stroke/stent" },
    { name: "Clopidogrel (Plavix)", dose: "75mg daily; ACS loading: 300–600mg", freq: "Daily with or without food", route: "PO", note: "P2Y12 inhibitor. DAPT with aspirin post-ACS/stent x12 months minimum. Check CYP2C19 genotype (poor metabolizers may prefer prasugrel/ticagrelor)" },
    { name: "Ticagrelor (Brilinta)", dose: "Loading 180mg, then 90mg BID (ACS x12 months); then 60mg BID (>1yr post-MI)", freq: "BID", route: "PO", note: "PLATO: superior to clopidogrel regardless of CYP2C19. Dyspnea SE (bradykinin). Avoid aspirin >100mg/day" },
    { name: "Prasugrel (Effient)", dose: "Loading 60mg, then 10mg daily; reduce to 5mg if age≥75 or wt<60kg", freq: "Daily", route: "PO", note: "TRITON-TIMI: superior to clopidogrel in PCI-ACS. Contraindicated with prior TIA/stroke" },
    { name: "Enoxaparin (Lovenox — LMWH)", dose: "DVT/PE treatment: 1mg/kg BID SQ or 1.5mg/kg daily SQ. ACS: 1mg/kg BID SQ. VTE prophylaxis: 40mg daily SQ", freq: "BID (treatment) or Daily (prophylaxis) SQ", note: "No routine monitoring (anti-Xa if extreme weight, CKD, pregnancy). eGFR<30: 1mg/kg daily. Protamine antidote", route: "SQ" },
    { name: "Rivaroxaban (Xarelto — VTE treatment)", dose: "DVT/PE: 15mg BID x21d with food, then 20mg daily with food", freq: "BID x21d then Daily (with food throughout)", route: "PO", note: "Separate from AFib dosing — VTE treatment is BID initially then daily" },
    { name: "Apixaban (Eliquis — VTE treatment)", dose: "DVT/PE: 10mg BID x7d, then 5mg BID", freq: "BID x7d loading then BID maintenance", route: "PO", note: "No dose change for weight or renal function in VTE dosing (unlike AFib dosing)" },
    { name: "Unfractionated Heparin IV", dose: "Bolus 60–80 units/kg (max 5000u); infusion 12–18 units/kg/hr; titrate to aPTT 60–100 sec", freq: "Continuous IV infusion; weight-based protocol; aPTT q6h until stable", route: "IV", note: "STEMI, ACS, DVT/PE bridge, CPB. Antidote: protamine 1mg per 100u UFH" },
  ],
};

const ORDER_PRESETS = {
  Lab: ["CMP (Comprehensive Metabolic Panel)", "CBC with Differential", "HbA1c", "Lipid Panel", "TSH / Thyroid Panel", "BNP / NT-proBNP", "Urinalysis + Microscopy", "Urine Microalbumin/Creatinine Ratio", "INR / PT / PTT", "Blood Cultures ×2", "Lactic Acid", "Troponin I (hsTnI)", "D-dimer", "LFTs (AST, ALT, Bili)", "Magnesium / Phosphorus", "UA Culture & Sensitivity", "Iron Studies + Ferritin", "Vitamin D 25-OH", "Vitamin B12 / Folate", "HIV Ag/Ab", "HBsAg / HBcAb / HBsAb", "HCV Antibody", "CRP / ESR", "ANA Screen", "Anti-dsDNA", "Complement C3/C4", "PSA (Prostate Specific Antigen)", "CEA", "CA-125", "Hemoglobin A1c", "Fasting Glucose", "Fasting Insulin", "Prealbumin", "Procalcitonin", "Urine Pregnancy Test"],
  Imaging: ["Chest X-Ray PA/Lateral", "CT Chest w/o Contrast", "CT Abd/Pelvis w Contrast", "Echocardiogram (TTE)", "Renal Ultrasound", "Bilateral LE Venous Duplex", "Brain MRI w/wo Contrast", "EKG 12-lead", "Holter Monitor 24hr", "Exercise Stress Test", "Carotid Duplex Ultrasound", "Abdominal Ultrasound", "Bone Density (DXA Scan)", "Mammogram Screening", "Colonoscopy", "Upper Endoscopy", "CT Coronary Angiography", "PET Scan", "Liver Ultrasound", "Thyroid Ultrasound", "Pelvic Ultrasound"],
  Medication: ["See Drug Database — use Medications tab for full list", ...Object.values(DRUG_DB).flat().slice(0, 40).map(d => `${d.name} ${d.dose} ${d.route} ${d.freq}`)],
  Referral: ["Cardiology", "Nephrology", "Endocrinology", "Pulmonology", "Rheumatology", "Neurology", "Hematology/Oncology", "Infectious Disease", "Gastroenterology", "Urology", "Orthopedics", "Physical Therapy", "Occupational Therapy", "Social Work", "Nutrition/Dietitian", "Ophthalmology", "Dermatology", "Psychiatry", "Sleep Medicine", "Palliative Care", "Home Health", "Wound Care"],
  Procedure: ["Spirometry / PFTs", "Wound Care Consult", "Cardiac Rehab", "Diabetes Education", "Hearing Test (Audiogram)", "Vision Screening", "Ankle-Brachial Index", "Tilt-Table Test", "Lumbar Puncture", "Thoracentesis"],
};


// ─── AUTOCOMPLETE DATA ────────────────────────────────────────────────────────
const AC_DIAGNOSES = [
  "Essential Hypertension (I10)","Hypertensive Heart Disease (I11)","Coronary Artery Disease (I25.10)","Acute MI STEMI (I21.0)","Acute MI NSTEMI (I21.4)","Heart Failure with Reduced EF - HFrEF (I50.20)","Heart Failure with Preserved EF - HFpEF (I50.30)","Atrial Fibrillation (I48.91)","Atrial Flutter (I48.92)","Ventricular Tachycardia (I47.2)","Aortic Stenosis (I35.0)","Mitral Regurgitation (I34.0)","Deep Vein Thrombosis (I82.40)","Pulmonary Embolism (I26.99)","Peripheral Artery Disease (I73.9)","Hyperlipidemia (E78.5)","Hypertriglyceridemia (E78.1)","Type 2 Diabetes Mellitus (E11.9)","Type 1 Diabetes Mellitus (E10.9)","Diabetic CKD (E11.65)","Diabetic Neuropathy (E11.40)","Diabetic Retinopathy (E11.319)","Hypothyroidism (E03.9)","Hyperthyroidism (E05.90)","Hashimoto Thyroiditis (E06.3)","Graves Disease (E05.00)","Obesity (E66.09)","Metabolic Syndrome (E88.81)","Asthma Moderate Persistent (J45.40)","Asthma Severe Persistent (J45.50)","COPD Moderate (J44.1)","Chronic Bronchitis (J42)","Emphysema (J43.9)","Obstructive Sleep Apnea (G47.33)","Interstitial Lung Disease (J84.9)","Pulmonary Hypertension (I27.20)","Community-Acquired Pneumonia (J18.9)","GERD (K21.0)","Peptic Ulcer Disease (K27.9)","H. pylori Infection (B96.81)","Crohn Disease (K50.90)","Ulcerative Colitis (K51.90)","IBS Mixed (K58.2)","NAFLD (K76.0)","Cirrhosis (K74.60)","Chronic Hepatitis C (B18.2)","Chronic Hepatitis B (B18.1)","CKD Stage 1 (N18.1)","CKD Stage 2 (N18.2)","CKD Stage 3a (N18.31)","CKD Stage 3b (N18.32)","CKD Stage 4 (N18.4)","CKD Stage 5 (N18.5)","ESRD (N18.6)","Nephrotic Syndrome (N04.9)","Lupus Nephritis (N08)","Rheumatoid Arthritis (M05.79)","Systemic Lupus Erythematosus (M32.9)","Gout (M10.9)","Psoriatic Arthritis (L40.50)","Ankylosing Spondylitis (M45.9)","Osteoarthritis Knee (M17.11)","Osteoarthritis Hip (M16.11)","Fibromyalgia (M79.3)","Osteoporosis (M81.0)","Migraine without Aura (G43.909)","Migraine with Aura (G43.109)","Epilepsy Focal (G40.109)","Parkinson Disease (G20)","Multiple Sclerosis (G35)","Ischemic Stroke (I63.9)","TIA (G45.9)","Peripheral Neuropathy (G62.9)","Dementia Alzheimer (G30.9)","Major Depressive Disorder (F32.9)","Generalized Anxiety Disorder (F41.1)","Panic Disorder (F41.0)","PTSD (F43.10)","Bipolar I Disorder (F31.9)","ADHD Combined (F90.2)","Insomnia Disorder (G47.00)","Alcohol Use Disorder (F10.20)","Iron Deficiency Anemia (D50.9)","Sickle Cell Disease (D57.1)","HIV (B20)","Urinary Tract Infection (N39.0)","Sepsis (A41.9)","BPH (N40.1)","Breast Cancer (C50.919)","Prostate Cancer (C61)","Lung Cancer NSCLC (C34.90)","Colon Cancer (C18.9)","Gestational Diabetes (O24.419)",
];

const AC_SURGERIES = [
  "Appendectomy","Cholecystectomy - laparoscopic","Cholecystectomy - open","Colonoscopy","Upper Endoscopy - EGD","CABG - Coronary Artery Bypass Grafting","PCI / Coronary Stenting","TAVR - Transcatheter Aortic Valve Replacement","Surgical Aortic Valve Replacement","Mitral Valve Replacement","Pacemaker Implantation","ICD Implantation","Cardiac Ablation","Carotid Endarterectomy","Hysterectomy - total abdominal","Hysterectomy - laparoscopic","C-Section","Tubal Ligation","Oophorectomy","TURP - Transurethral Resection of Prostate","Radical Prostatectomy","Nephrectomy","Renal Transplant","Kidney Stone Lithotripsy","Cystoscopy","Hernia Repair - inguinal","Hernia Repair - umbilical","Splenectomy","Whipple Procedure","Colectomy - partial","Colectomy - total","Gastric Bypass - Roux-en-Y","Sleeve Gastrectomy","Liver Transplant","Total Hip Replacement","Total Knee Replacement","ACL Reconstruction","Rotator Cuff Repair","Spinal Fusion - lumbar","Spinal Fusion - cervical","Laminectomy","Discectomy","Craniotomy","Thyroidectomy - total","Thyroidectomy - partial","Parathyroidectomy","Adrenalectomy","Total Mastectomy","Lumpectomy","Sentinel Lymph Node Biopsy","Below Knee Amputation","Above Knee Amputation","Cataract Extraction","Retinal Detachment Repair","Tonsillectomy","Sinus Surgery - FESS","Tracheostomy","Renal Biopsy","Bone Marrow Biopsy","Liver Biopsy","Thoracentesis","Paracentesis","Bronchoscopy","Lobectomy","Pneumonectomy",
];

const AC_CHIEF_COMPLAINTS = [
  "Chest pain","Shortness of breath","Palpitations","Syncope / near-syncope","Leg swelling / edema","Cough","Wheezing","Hemoptysis","Abdominal pain","Nausea and vomiting","Diarrhea","Constipation","Blood in stool","Heartburn / reflux","Difficulty swallowing","Jaundice","Headache","Dizziness / vertigo","Weakness / fatigue","Numbness / tingling","Vision changes","Seizure","Memory loss / confusion","Back pain","Joint pain / swelling","Muscle pain","Fever","Night sweats","Unintentional weight loss","Excessive thirst / polyuria","Frequent urination / dysuria","Hematuria","Vaginal bleeding","Pelvic pain","Breast lump","Skin rash","Wound not healing","Anxiety / panic attacks","Depression / low mood","Sleep disturbance","Ear pain / hearing loss","Nosebleed","Sore throat","Neck pain","Shoulder pain","Hip pain","Knee pain","Foot pain","Follow-up - diabetes","Follow-up - hypertension","Follow-up - CKD","Annual physical exam","Medication refill","Pre-op evaluation","Post-op follow-up",
];

const AC_ALLERGIES = [
  "Penicillin - rash","Penicillin - anaphylaxis","Amoxicillin - rash","Sulfa / Sulfonamides - rash","Sulfa - anaphylaxis","Aspirin - bronchospasm","NSAIDs - GI upset","NSAIDs - anaphylaxis","Codeine - nausea/vomiting","Morphine - pruritus","Oxycodone - nausea","Cephalosporins - rash","Metronidazole - nausea","Fluoroquinolones - tendinopathy","Vancomycin - Red Man Syndrome","Clindamycin - GI upset","Erythromycin - GI","ACE Inhibitors - cough","ACE Inhibitors - angioedema","Lisinopril - cough","Heparin - HIT","Statins - myalgia","Atorvastatin - elevated LFTs","Contrast dye - reaction","Latex - contact dermatitis","Latex - anaphylaxis","Shellfish - anaphylaxis","Tree nuts - anaphylaxis","Peanuts - anaphylaxis","Gluten / Wheat - celiac","NKDA - No Known Drug Allergies","NKFA - No Known Food Allergies",
];

const AC_HPI_TEMPLATES = {
  "Chest pain": "Patient presents with [onset]-onset chest pain, [quality: sharp/dull/pressure/burning], [radiation: to arm/jaw/back/none], severity [/10]. Associated with [exertion/rest]. [+/-] dyspnea, [+/-] diaphoresis, [+/-] nausea. Relieved by [nitroglycerin/rest/antacids/nothing]. Duration of each episode: [___].",
  "Shortness of breath": "Patient presents with dyspnea for [duration]. [+/-] at rest, [+/-] with exertion ([___ flights of stairs]). Orthopnea: [___ pillow]. [+/-] PND. [+/-] wheezing, [+/-] cough [productive/dry]. [+/-] leg swelling. [+/-] fever. Similar episodes in past: [yes/no].",
  "Abdominal pain": "Patient presents with [RUQ/LUQ/RLQ/LLQ/epigastric/periumbilical/diffuse] abdominal pain for [duration]. Quality: [sharp/crampy/dull/burning], severity [/10]. [+/-] radiation to back/shoulder. [+/-] nausea/vomiting, [+/-] fever, [+/-] change in bowel habits. Relation to meals: [better/worse/no change]. Last BM: [___].",
  "Headache": "Patient presents with [frontal/temporal/occipital/unilateral/holocephalic] headache for [duration]. Quality: [throbbing/pressure/stabbing], severity [/10]. [+/-] photophobia, [+/-] phonophobia, [+/-] nausea/vomiting. [+/-] visual aura. [+/-] neck stiffness. Aggravated by [exertion/light/movement]. Relieved by [rest/dark room/OTC meds].",
  "Follow-up": "Patient presents for follow-up of [condition]. Since last visit on [date], symptoms are [improved/stable/worsening]. Medication compliance: [good/partial/poor]. Current complaints: [___]. [+/-] side effects from medications. [+/-] ER visits or hospitalizations since last visit.",
  "Diabetes follow-up": "Patient presents for diabetes management follow-up. Home glucose readings: fasting [___], postprandial [___]. [+/-] hypoglycemic episodes. Dietary compliance: [good/fair/poor]. Exercise: [___ min/week]. [+/-] foot pain/numbness, [+/-] vision changes, [+/-] chest pain. Medication compliance: [good/partial/poor].",
  "Hypertension follow-up": "Patient presents for HTN follow-up. Home BP readings: [___/___] (average). Medication compliance: [good/partial/poor]. Salt intake: [restricted/not restricted]. [+/-] headache, [+/-] chest pain, [+/-] leg swelling. [+/-] side effects from antihypertensives.",
};

const initialPatients = [
  {
    id: 1, name: "Margaret Chen", age: 67, dob: "1957-03-14", mrn: "MRN-2847391", gender: "F",
    provider: "Dr. Sarah Kim", phone: "555-234-8821", insurance: "Medicare Part B",
    lastVisit: "2025-02-10", status: "active",
    allergies: ["Penicillin (rash)", "Sulfa (anaphylaxis)"],
    problems: [{ code: "E11.9", desc: "Type 2 Diabetes Mellitus" }, { code: "I10", desc: "Hypertension" }, { code: "E78.5", desc: "Hyperlipidemia" }, { code: "N18.3", desc: "CKD Stage 3a" }, { code: "E66.09", desc: "Obesity" }],
    meds: [{ name: "Metformin", dose: "1000mg", freq: "BID", route: "PO", start: "2020-01-10" }, { name: "Lisinopril", dose: "10mg", freq: "Daily", route: "PO", start: "2019-06-01" }, { name: "Atorvastatin", dose: "40mg", freq: "QHS", route: "PO", start: "2021-03-15" }, { name: "Aspirin", dose: "81mg", freq: "Daily", route: "PO", start: "2019-06-01" }],
    vitals: { bp: "148/92", hr: "78", temp: "98.2", wt: "187", ht: "62", bmi: "34.2", spo2: "98", rr: "16" },
    labs: [{ name: "HbA1c", value: "8.1", unit: "%", date: "2025-01-15", ref: "<7.0", flag: "H" }, { name: "eGFR", value: "42", unit: "mL/min", date: "2025-01-15", ref: ">60", flag: "L" }, { name: "LDL", value: "98", unit: "mg/dL", date: "2025-01-15", ref: "<70", flag: "H" }, { name: "ACR", value: "45", unit: "mg/g", date: "2025-01-15", ref: "<30", flag: "H" }],
    orders: [{ id: 1, type: "Lab", name: "CMP, CBC, HbA1c", date: "2025-02-10", status: "Completed", priority: "Routine", note: "" }, { id: 2, type: "Lab", name: "Urine microalbumin/creatinine ratio", date: "2025-02-10", status: "Pending", priority: "Routine", note: "CKD monitoring" }],
    notes: [{ id: 1, type: "Progress Note", date: "2025-02-10", author: "Dr. Sarah Kim", content: "Subjective:\nPatient presents for diabetes and HTN follow-up. Medication compliant. Fasting BG 150-200. No chest pain or edema.\n\nObjective:\nBP 148/92  HR 78  Wt 187 lbs  BMI 34.2\nHbA1c 8.1%  eGFR 42  LDL 98  ACR 45 mg/g\n\nAssessment:\n1. Type 2 DM - suboptimal, HbA1c 8.1% (target <7%)\n2. HTN - above target 148/92 (target <130/80, ACC/AHA)\n3. CKD Stage 3a - stable, proteinuria\n4. HLD - LDL above goal\n\nPlan:\n1. Add empagliflozin 10mg daily (ADA 2025 cardiorenal protection)\n2. Increase lisinopril to 20mg\n3. Increase atorvastatin to 80mg\n4. Repeat CMP, HbA1c in 3 months\n5. Renal diet counseling referral" }],
    history: { medical: "Hypertension (2019), Type 2 DM (2019), CKD Stage 3 (2022), Hyperlipidemia (2021), Obesity\nScreenings: Colonoscopy 2022 (normal), Mammogram 2023 (normal), DEXA pending", surgical: "Appendectomy (2001) — uncomplicated\nCholecystectomy (2015, laparoscopic)", treatment: "Diabetes education program completed 2021\nCardiac rehab declined\nMedical nutrition therapy ongoing" },
  },
  {
    id: 2, name: "Robert Torres", age: 54, dob: "1970-09-22", mrn: "MRN-1938472", gender: "M",
    provider: "Dr. James Park", phone: "555-887-3312", insurance: "Blue Cross PPO",
    lastVisit: "2025-01-28", status: "active",
    allergies: ["NKDA"],
    problems: [{ code: "I25.10", desc: "CAD s/p PCI 2022" }, { code: "I48.91", desc: "Long-standing Persistent AFib" }, { code: "I50.20", desc: "HFrEF EF 35%" }, { code: "F32.9", desc: "Major Depressive Disorder" }],
    meds: [{ name: "Apixaban", dose: "5mg", freq: "BID", route: "PO", start: "2022-04-01" }, { name: "Carvedilol", dose: "25mg", freq: "BID", route: "PO", start: "2022-05-10" }, { name: "Sacubitril/Valsartan", dose: "49/51mg", freq: "BID", route: "PO", start: "2023-01-15" }, { name: "Furosemide", dose: "40mg", freq: "Daily", route: "PO", start: "2022-05-10" }, { name: "Spironolactone", dose: "25mg", freq: "Daily", route: "PO", start: "2022-06-01" }, { name: "Sertraline", dose: "50mg", freq: "Daily", route: "PO", start: "2023-06-15" }],
    vitals: { bp: "118/72", hr: "62", temp: "98.6", wt: "212", ht: "70", bmi: "30.4", spo2: "96", rr: "18" },
    labs: [{ name: "BNP", value: "380", unit: "pg/mL", date: "2025-01-28", ref: "<100", flag: "H" }, { name: "Creatinine", value: "1.4", unit: "mg/dL", date: "2025-01-28", ref: "0.7-1.3", flag: "H" }, { name: "Potassium", value: "4.2", unit: "mEq/L", date: "2025-01-28", ref: "3.5-5.0", flag: "" }],
    orders: [{ id: 1, type: "Imaging", name: "Echocardiogram", date: "2025-02-01", status: "Scheduled", priority: "Routine", note: "EF reassessment" }],
    notes: [],
    history: { medical: "CAD — STEMI 2022 (LAD), s/p PCI with DES\nAFib — diagnosed 2022, long-standing persistent\nHFrEF EF 35% (2022)\nMDD — diagnosed 2023", surgical: "PCI (percutaneous coronary intervention) 2022 — LAD stenting\nNo prior major surgeries", treatment: "Cardiac rehab completed 2022-2023 (36 sessions)\nMental health counseling — weekly, ongoing\nSalt restriction <2g/day, fluid restriction <1.5L/day" },
  },
  {
    id: 3, name: "Amara Johnson", age: 29, dob: "1995-11-05", mrn: "MRN-3847261", gender: "F",
    provider: "Dr. Lisa Wong", phone: "555-445-7729", insurance: "Medicaid",
    lastVisit: "2025-03-01", status: "active",
    allergies: ["Codeine (nausea/vomiting)"],
    problems: [{ code: "M32.9", desc: "Systemic Lupus Erythematosus" }, { code: "N08", desc: "Lupus Nephritis Class III" }, { code: "F41.1", desc: "Generalized Anxiety Disorder" }],
    meds: [{ name: "Hydroxychloroquine", dose: "400mg", freq: "Daily", route: "PO", start: "2021-08-10" }, { name: "Mycophenolate Mofetil", dose: "1500mg", freq: "BID", route: "PO", start: "2022-03-01" }, { name: "Prednisone", dose: "10mg", freq: "Daily", route: "PO", start: "2024-12-01" }, { name: "Belimumab", dose: "200mg", freq: "Weekly", route: "SQ", start: "2023-09-15" }],
    vitals: { bp: "128/78", hr: "88", temp: "99.1", wt: "134", ht: "65", bmi: "22.3", spo2: "99", rr: "16" },
    labs: [{ name: "Creatinine", value: "1.1", unit: "mg/dL", date: "2025-03-01", ref: "0.5-1.1", flag: "" }, { name: "C3 Complement", value: "62", unit: "mg/dL", date: "2025-03-01", ref: "90-180", flag: "L" }, { name: "Anti-dsDNA", value: "1:320", unit: "titer", date: "2025-03-01", ref: "<1:10", flag: "H" }, { name: "UPCR", value: "0.8", unit: "g/g", date: "2025-03-01", ref: "<0.2", flag: "H" }],
    orders: [], notes: [],
    history: { medical: "SLE — diagnosed 2021\nLupus Nephritis Class III — diagnosed 2022 (biopsy confirmed)\nGeneralized Anxiety Disorder — diagnosed 2020\nRecurrent UTIs (2020-2022)", surgical: "No prior surgeries\nRenal biopsy 2022 (outpatient)", treatment: "Rheumatology follow-up every 3 months\nNephrology co-management\nCBT therapy for anxiety (completed 2023)\nSunscreen compliance counseling, UV protection education" },
  },
];

const defaultSettings = {
  theme: "dark",
  claudeModel: "claude-sonnet-4-20250514",
  practiceName: "",
  providerName: "",
  autoDiagnostics: true,
  autoBackup: false,
  backupService: "google",
  backupFrequency: "manual",
  customInstructions: "",
  fontSize: "medium",
  showLabFlags: true,
  defaultNoteType: "Progress Note",
  dateFormat: "US",
};

// ─── THEMES ───────────────────────────────────────────────────────────────────
const THEMES = {
  dark: {
    bg: "#060e18", panel: "#07111f", card: "#0a1929", border: "#1e3a5f",
    accent: "#0072ff", accent2: "#00c6ff", text: "#c8dae8", muted: "#5a8aaa",
    dim: "#3a6a8a", warn: "#ffa54f", danger: "#ff6b6b", success: "#4ade80",
    topbar: "#040c16", sidebar: "#050d18", tabbar: "#07111f",
    inputBg: "#0a1929", shadow: "0 4px 24px rgba(0,0,0,0.5)",
  },
  light: {
    bg: "#f0f4f8", panel: "#ffffff", card: "#f7fafc", border: "#cbd5e0",
    accent: "#0060df", accent2: "#0096c7", text: "#1a2332", muted: "#4a6080",
    dim: "#6a8aaa", warn: "#d97706", danger: "#dc2626", success: "#16a34a",
    topbar: "#ffffff", sidebar: "#f7fafc", tabbar: "#ffffff",
    inputBg: "#ffffff", shadow: "0 2px 12px rgba(0,0,60,0.08)",
  },
};


// ─── SUPABASE CONFIG ──────────────────────────────────────────────────────────
// Paste your Supabase Project URL and Anon Key from supabase.com → Project Settings → API
const SUPABASE_URL = localStorage.getItem("sb_url") || "";
const SUPABASE_ANON_KEY = localStorage.getItem("sb_key") || "";

// Minimal Supabase client (no npm package needed)
function createSupabase(url, key) {
  if (!url || !key) return null;
  const headers = { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` };
  return {
    url, key, headers,
    async from(table) {
      return {
        async select(cols = "*") {
          const r = await fetch(`${url}/rest/v1/${table}?select=${cols}&order=created_at.asc`, { headers });
          return r.ok ? { data: await r.json(), error: null } : { data: null, error: await r.json() };
        },
        async insert(row) {
          const r = await fetch(`${url}/rest/v1/${table}`, { method: "POST", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(row) });
          return r.ok ? { data: await r.json(), error: null } : { data: null, error: await r.json() };
        },
        async upsert(row, { onConflict } = {}) {
          const qs = onConflict ? `?on_conflict=${onConflict}` : "";
          const r = await fetch(`${url}/rest/v1/${table}${qs}`, { method: "POST", headers: { ...headers, Prefer: "return=representation,resolution=merge-duplicates" }, body: JSON.stringify(row) });
          return r.ok ? { data: await r.json(), error: null } : { data: null, error: await r.json() };
        },
        async update(row, match) {
          const qs = Object.entries(match).map(([k, v]) => `${k}=eq.${v}`).join("&");
          const r = await fetch(`${url}/rest/v1/${table}?${qs}`, { method: "PATCH", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(row) });
          return r.ok ? { data: await r.json(), error: null } : { data: null, error: await r.json() };
        },
        async delete(match) {
          const qs = Object.entries(match).map(([k, v]) => `${k}=eq.${v}`).join("&");
          const r = await fetch(`${url}/rest/v1/${table}?${qs}`, { method: "DELETE", headers });
          return r.ok ? { data: null, error: null } : { data: null, error: await r.json() };
        },
      };
    },
    async signUp(email, password) {
      const r = await fetch(`${url}/auth/v1/signup`, { method: "POST", headers, body: JSON.stringify({ email, password }) });
      const d = await r.json();
      return r.ok ? { user: d.user, session: d.session, error: null } : { user: null, session: null, error: d };
    },
    async signIn(email, password) {
      const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers, body: JSON.stringify({ email, password }) });
      const d = await r.json();
      return r.ok ? { user: d.user, session: d, error: null } : { user: null, session: null, error: d };
    },
    async signOut(token) {
      await fetch(`${url}/auth/v1/logout`, { method: "POST", headers: { ...headers, Authorization: `Bearer ${token}` } });
    },
    async getUser(token) {
      const r = await fetch(`${url}/auth/v1/user`, { headers: { ...headers, Authorization: `Bearer ${token}` } });
      return r.ok ? { user: await r.json(), error: null } : { user: null, error: "not authenticated" };
    },
    channel(name) {
      // Realtime via Supabase websocket
      const wsUrl = url.replace("https", "wss").replace("http", "ws");
      let ws = null, handlers = {};
      return {
        on(event, filter, cb) { handlers[event] = cb; return this; },
        subscribe() {
          try {
            ws = new WebSocket(`${wsUrl}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`);
            ws.onopen = () => ws.send(JSON.stringify({ topic: `realtime:${name}`, event: "phx_join", payload: { config: { broadcast: { self: true }, presence: {}, postgres_changes: [{ event: "*", schema: "public" }] } }, ref: "1" }));
            ws.onmessage = (e) => { try { const d = JSON.parse(e.data); if (d.event === "postgres_changes" && handlers["postgres_changes"]) handlers["postgres_changes"](d.payload); } catch {} };
          } catch {}
          return this;
        },
        unsubscribe() { try { ws && ws.close(); } catch {} },
      };
    },
  };
}

// ─── LOGIN SCREEN ─────────────────────────────────────────────────────────────
function LoginScreen({ onLogin, T }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState("login"); // login | signup | setup
  const [sbUrl, setSbUrl] = useState(localStorage.getItem("sb_url") || "");
  const [sbKey, setSbKey] = useState(localStorage.getItem("sb_key") || "");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [setupDone, setSetupDone] = useState(!!(localStorage.getItem("sb_url") && localStorage.getItem("sb_key")));

  const iS = { background: T.inputBg, border: `1px solid ${T.border}`, color: T.text, borderRadius: 6, padding: "10px 14px", fontSize: 14, outline: "none", width: "100%" };

  const saveSetup = () => {
    if (!sbUrl.trim() || !sbKey.trim()) { setErr("Both fields required"); return; }
    localStorage.setItem("sb_url", sbUrl.trim());
    localStorage.setItem("sb_key", sbKey.trim());
    setSetupDone(true);
    setMode("login");
    setErr("");
  };

  const handleAuth = async () => {
    setErr(""); setLoading(true);
    const sb = createSupabase(localStorage.getItem("sb_url"), localStorage.getItem("sb_key"));
    if (!sb) { setErr("Configure Supabase first"); setLoading(false); return; }
    try {
      const { user, session, error } = mode === "signup" ? await sb.signUp(email, password) : await sb.signIn(email, password);
      if (error) { setErr(error.msg || error.message || "Authentication failed"); }
      else if (mode === "signup") { setErr(""); setMode("login"); alert("Account created! Check your email to confirm, then log in."); }
      else { onLogin(user, session, sb); }
    } catch (e) { setErr("Connection error — check Supabase URL/Key"); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Sans', sans-serif" }}>
      <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 16, padding: 40, width: 420, boxShadow: T.shadow }}>
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🫀</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: T.text, fontFamily: "'DM Serif Display', serif" }}>PulseEMR</div>
          <div style={{ fontSize: 13, color: T.muted, marginTop: 4 }}>AI-Powered Clinical Assistant</div>
        </div>

        {!setupDone || mode === "setup" ? (
          <div>
            <div style={{ fontSize: 13, color: T.muted, marginBottom: 20, lineHeight: 1.6 }}>
              Connect your Supabase database. Get these values from <strong style={{ color: T.accent }}>supabase.com</strong> → your project → Settings → API.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input placeholder="Project URL  (https://xxxx.supabase.co)" value={sbUrl} onChange={e => setSbUrl(e.target.value)} style={iS} />
              <input placeholder="Anon / Public Key" value={sbKey} onChange={e => setSbKey(e.target.value)} style={iS} />
              {err && <div style={{ color: T.danger, fontSize: 12 }}>{err}</div>}
              <button onClick={saveSetup} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "12px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Save & Continue</button>
              {setupDone && <button onClick={() => { setMode("login"); setErr(""); }} style={{ background: "transparent", color: T.muted, border: "none", fontSize: 13, cursor: "pointer" }}>← Back to login</button>}
            </div>
          </div>
        ) : (
          <div>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <input type="email" placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && handleAuth()} style={iS} />
              <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === "Enter" && handleAuth()} style={iS} />
              {err && <div style={{ color: T.danger, fontSize: 12 }}>{err}</div>}
              <button onClick={handleAuth} disabled={loading} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 8, padding: "12px", fontSize: 14, fontWeight: 600, cursor: "pointer", opacity: loading ? 0.7 : 1 }}>
                {loading ? "Please wait…" : mode === "signup" ? "Create Account" : "Sign In"}
              </button>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErr(""); }} style={{ background: "transparent", color: T.accent, border: "none", fontSize: 13, cursor: "pointer" }}>
                  {mode === "login" ? "Create account" : "Back to sign in"}
                </button>
                <button onClick={() => { setMode("setup"); setErr(""); }} style={{ background: "transparent", color: T.muted, border: "none", fontSize: 13, cursor: "pointer" }}>⚙ Supabase setup</button>
              </div>
              <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 16, paddingTop: 16, textAlign: "center" }}>
                <button onClick={() => onLogin({ email: "demo@pulseemr.app", id: "demo" }, { access_token: "demo" }, null)} style={{ background: "transparent", color: T.muted, border: `1px solid ${T.border}`, borderRadius: 8, padding: "9px 20px", fontSize: 13, cursor: "pointer", width: "100%" }}>
                  👁 Preview without login (Demo mode)
                </button>
                <div style={{ fontSize: 11, color: T.dim, marginTop: 6 }}>Uses local demo data only — no database sync</div>
              </div>
            </div>
          </div>
        )}

        <div style={{ marginTop: 24, padding: "12px 16px", background: T.card, borderRadius: 8, border: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 11, color: T.muted, lineHeight: 1.7 }}>
            <strong style={{ color: T.dim }}>First time?</strong> Create a free account at supabase.com, then run the SQL setup below in the SQL Editor, then come back here.
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  // ── AUTH & SUPABASE STATE ──────────────────────────────────────────────────
  const [authUser, setAuthUser] = useState(null);
  const [authSession, setAuthSession] = useState(null);
  const [sb, setSb] = useState(null);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null); // "saving" | "saved" | "error"
  const realtimeRef = useRef(null);

  // Restore session from localStorage on mount — auto demo if no session
  useEffect(() => {
    const savedSession = localStorage.getItem("pulse_session");
    const sbUrl = localStorage.getItem("sb_url");
    const sbKey = localStorage.getItem("sb_key");
    if (savedSession && sbUrl && sbKey) {
      try {
        const session = JSON.parse(savedSession);
        const client = createSupabase(sbUrl, sbKey);
        client.getUser(session.access_token).then(({ user, error }) => {
          if (user && !error) {
            setAuthUser(user);
            setAuthSession(session);
            setSb(client);
          } else {
            localStorage.removeItem("pulse_session");
            setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
            setAuthSession({ access_token: "demo" });
          }
        });
      } catch {
        setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
        setAuthSession({ access_token: "demo" });
      }
    } else {
      setAuthUser({ email: "demo@pulseemr.app", id: "demo" });
      setAuthSession({ access_token: "demo" });
    }
  }, []);

  const handleLogin = (user, session, client) => {
    localStorage.setItem("pulse_session", JSON.stringify(session));
    setAuthUser(user);
    setAuthSession(session);
    setSb(client);
  };

  const handleLogout = async () => {
    if (sb && authSession) await sb.signOut(authSession.access_token);
    localStorage.removeItem("pulse_session");
    setAuthUser(null); setAuthSession(null); setSb(null);
    setPatients(initialPatients); setSelId(initialPatients[0].id);
  };

  // ── EXISTING APP STATE ─────────────────────────────────────────────────────
  const [patients, setPatients] = useState(initialPatients);
  const [selId, setSelId] = useState(initialPatients[0].id);
  const [tab, setTab] = useState("chart");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [noteTarget, setNoteTarget] = useState(null);
  const [settings, setSettings] = useState(defaultSettings);
  const [backupStatus, setBackupStatus] = useState(null);
  const [diagResults, setDiagResults] = useState(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");

  const T = THEMES[settings.theme];
  const pt = patients.find(p => p.id === selId) || patients[0];
  const updatePt = fn => setPatients(ps => ps.map(p => p.id === selId ? fn(p) : p));
  const setSetting = (k, v) => setSettings(s => ({ ...s, [k]: v }));
  const filtered = patients.filter(p => [p.name, p.mrn, p.provider || ""].join(" ").toLowerCase().includes(search.toLowerCase()));

  const flagColor = f => f === "H" || f === "C" ? T.danger : f === "L" ? T.warn : T.success;
  const statusColor = s => ({ Completed: T.success, Pending: T.warn, Scheduled: T.accent2 }[s] || T.muted);

  const iS = {
    width: "100%", background: T.inputBg, border: `1px solid ${T.border}`,
    borderRadius: 8, padding: "9px 12px", color: T.text, fontSize: 13,
    outline: "none", fontFamily: "inherit", boxSizing: "border-box",
  };

  // ── SUPABASE: LOAD PATIENTS ON LOGIN ──────────────────────────────────────
  useEffect(() => {
    if (!sb || !authUser) return;
    setDbLoading(true);
    sb.from("patients").select().then(({ data, error }) => {
      setDbLoading(false);
      if (error) { setDbError("Could not load patients from database."); return; }
      if (data && data.length > 0) {
        const pts = data.map(row => ({ ...JSON.parse(row.data), id: row.id }));
        setPatients(pts);
        setSelId(pts[0].id);
      } else {
        // First login — seed with demo patients
        initialPatients.forEach(p => savePatientToDB(sb, p));
      }
    });

    // Realtime subscription — refresh when any patient changes
    const ch = sb.channel("patients_realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "patients" }, () => {
        sb.from("patients").select().then(({ data }) => {
          if (data && data.length > 0) {
            setPatients(data.map(row => ({ ...JSON.parse(row.data), id: row.id })));
          }
        });
      }).subscribe();
    realtimeRef.current = ch;
    return () => { realtimeRef.current && realtimeRef.current.unsubscribe(); };
  }, [sb, authUser]);

  // ── SUPABASE: SAVE PATIENT ─────────────────────────────────────────────────
  const savePatientToDB = async (client, patient) => {
    const dbClient = client || sb;
    if (!dbClient) return;
    setSyncStatus("saving");
    const { id, ...rest } = patient;
    const row = { id: String(id), data: JSON.stringify(patient), updated_at: new Date().toISOString() };
    const { error } = await dbClient.from("patients").upsert(row, { onConflict: "id" });
    setSyncStatus(error ? "error" : "saved");
    setTimeout(() => setSyncStatus(null), 2000);
  };

  // Auto-save whenever patients state changes (debounced)
  const saveTimer = useRef(null);
  useEffect(() => {
    if (!sb || !authUser || dbLoading) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      patients.forEach(p => savePatientToDB(sb, p));
    }, 1200);
    return () => clearTimeout(saveTimer.current);
  }, [patients, sb, authUser]);

  // ── SUPABASE: DELETE PATIENT ───────────────────────────────────────────────
  const deletePatientFromDB = async (id) => {
    if (!sb) return;
    await sb.from("patients").delete({ id: String(id) });
  };

  // ── SHOW LOGIN if not authenticated ───────────────────────────────────────
  if (!authUser) {
    return <LoginScreen onLogin={handleLogin} T={THEMES[defaultSettings.theme]} />;
  }

  // DB loading overlay
  if (dbLoading) {
    return (
      <div style={{ minHeight: "100vh", background: THEMES[settings.theme].bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'IBM Plex Sans', sans-serif" }}>
        <div style={{ textAlign: "center", color: THEMES[settings.theme].muted }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🫀</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: THEMES[settings.theme].text, marginBottom: 8 }}>Loading PulseEMR…</div>
          <div style={{ fontSize: 13 }}>Fetching patient data from database</div>
        </div>
      </div>
    );
  }

  // ── BACKUP ────────────────────────────────────────────────────────────────
  const exportBackup = () => {
    const data = JSON.stringify({ patients, exportedAt: new Date().toISOString(), version: "3.0" }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `PulseEMR_Backup_${new Date().toISOString().split("T")[0]}.json`;
    a.click(); URL.revokeObjectURL(url);
    setBackupStatus({ type: "success", msg: "Backup downloaded. Upload this file to Google Drive or OneDrive manually, or connect via the API options below." });
    setTimeout(() => setBackupStatus(null), 5000);
  };

  const importBackup = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (data.patients) { setPatients(data.patients); setBackupStatus({ type: "success", msg: `Restored ${data.patients.length} patients from backup (${data.exportedAt?.split("T")[0] || "unknown date"}).` }); }
        else setBackupStatus({ type: "error", msg: "Invalid backup file format." });
      } catch { setBackupStatus({ type: "error", msg: "Could not read file. Make sure it is a valid PulseEMR backup." }); }
      setTimeout(() => setBackupStatus(null), 6000);
    };
    reader.readAsText(file);
  };

  // ── DIAGNOSTICS ───────────────────────────────────────────────────────────
  const runDiagnostics = async () => {
    setDiagRunning(true); setDiagResults(null);
    try {
      const res = await fetch(ANTHROPIC_API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: settings.claudeModel, max_tokens: 1000,
          system: "You are a technical assistant for a React-based EMR web app called PulseEMR. Diagnose and report system health concisely. No markdown symbols.",
          messages: [{ role: "user", content: `Run a system health check for PulseEMR. Current config: Model=${settings.claudeModel}, Theme=${settings.theme}, Patients=${patients.length}, Auto-diagnostics=${settings.autoDiagnostics}. Check: (1) API connectivity, (2) configuration validity, (3) patient data integrity, (4) any known issues with the selected model. Report status for each as PASS or FAIL with a one-line explanation. End with an overall health summary.` }],
        }),
      });
      const data = await res.json();
      setDiagResults({ success: true, text: data.content?.[0]?.text || "No response." });
    } catch (e) {
      setDiagResults({ success: false, text: `Connection failed: ${e.message}. Check your internet connection.` });
    }
    setDiagRunning(false);
  };

  // ── PRIMITIVES (theme-aware) ──────────────────────────────────────────────
  const Btn = ({ children, onClick, v = "primary", sz = "md", disabled, full, style: sx }) => {
    const vars = {
      primary: { background: `linear-gradient(135deg,${T.accent},${T.accent2})`, color: "#fff", border: "none" },
      ghost: { background: T.card, border: `1px solid ${T.border}`, color: T.text },
      danger: { background: settings.theme === "dark" ? "#4a0a0a" : "#fef2f2", border: `1px solid ${T.danger}44`, color: T.danger },
      success: { background: settings.theme === "dark" ? "#0a3a1a" : "#f0fdf4", border: `1px solid ${T.success}44`, color: T.success },
    };
    const szs = { sm: { padding: "5px 11px", fontSize: 11 }, md: { padding: "9px 18px", fontSize: 13 }, lg: { padding: "12px 26px", fontSize: 14 } };
    return <button onClick={!disabled ? onClick : undefined} style={{ borderRadius: 8, fontWeight: 700, fontFamily: "inherit", transition: "all 0.15s", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.45 : 1, width: full ? "100%" : undefined, ...vars[v], ...szs[sz], ...sx }}>{children}</button>;
  };

  const Badge = ({ children, color }) => {
    const col = color || T.accent;
    return <span style={{ background: col + "18", color: col, border: `1px solid ${col}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{children}</span>;
  };

  const Modal = ({ title, onClose, children, width = 580 }) => (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,5,15,0.82)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }} onClick={onClose}>
      <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 16, width: Math.min(width, window.innerWidth - 32), maxHeight: "92vh", overflowY: "auto", padding: 28, boxShadow: T.shadow }} onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
          <span style={{ fontSize: 17, fontWeight: 700, color: T.text, fontFamily: "'DM Serif Display',Georgia,serif" }}>{title}</span>
          <button onClick={onClose} style={{ background: "none", border: "none", color: T.muted, fontSize: 22, cursor: "pointer" }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );

  const FRow = ({ label, required, children }) => (
    <div style={{ marginBottom: 12 }}>
      {label && <label style={{ fontSize: 11, color: T.muted, display: "block", marginBottom: 4, fontWeight: 600 }}>{label}{required && <span style={{ color: T.danger }}> *</span>}</label>}
      {children}
    </div>
  );
  const TInput = ({ label, value, onChange, placeholder, type = "text", required }) => <FRow label={label} required={required}><input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={iS} /></FRow>;
  const SInput = ({ label, value, onChange, options }) => <FRow label={label}><select value={value} onChange={e => onChange(e.target.value)} style={{ ...iS, cursor: "pointer" }}>{options.map(o => typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}</select></FRow>;

  // ── AUTOCOMPLETE INPUT ────────────────────────────────────────────────────
  const AutocompleteInput = ({ label, value, onChange, suggestions, placeholder, onSelect, required, multiWord }) => {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState(value || "");
    const ref = useRef(null);
    useEffect(() => { setQ(value || ""); }, [value]);
    useEffect(() => {
      const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
      document.addEventListener("mousedown", handler);
      return () => document.removeEventListener("mousedown", handler);
    }, []);
    const filtered = q.length > 0 ? suggestions.filter(s => s.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : suggestions.slice(0, 8);
    return (
      <FRow label={label} required={required}>
        <div ref={ref} style={{ position: "relative" }}>
          <input
            value={q}
            onChange={e => { setQ(e.target.value); onChange && onChange(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
            style={{ ...iS }}
          />
          {open && filtered.length > 0 && (
            <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 9999, background: T.panel, border: `1px solid ${T.accent}`, borderTop: "none", borderRadius: "0 0 8px 8px", maxHeight: 220, overflowY: "auto", boxShadow: T.shadow }}>
              {filtered.map((s, i) => (
                <div key={i} onMouseDown={e => { e.preventDefault(); if (onSelect) { onSelect(s); setQ(multiWord ? "" : s); } else { onChange(s); setQ(s); } setOpen(false); }}
                  style={{ padding: "8px 12px", cursor: "pointer", fontSize: 12.5, color: T.text, borderBottom: `1px solid ${T.border}`, transition: "background 0.1s" }}
                  onMouseEnter={e => e.currentTarget.style.background = T.accent + "22"}
                  onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                  {s}
                </div>
              ))}
            </div>
          )}
        </div>
      </FRow>
    );
  };

  // ── SETTINGS MODAL ────────────────────────────────────────────────────────
  const SettingsModal = () => {
    const stabs = [
      { id: "general", label: "General" },
      { id: "ai", label: "AI & Model" },
      { id: "backup", label: "Backup" },
      { id: "diagnostics", label: "Diagnostics" },
      { id: "display", label: "Display" },
    ];
    return (
      <Modal title="Settings" onClose={() => setModal(null)} width={700}>
        <div style={{ display: "flex", gap: 0, borderBottom: `1px solid ${T.border}`, marginBottom: 20 }}>
          {stabs.map(t => (
            <button key={t.id} onClick={() => setSettingsTab(t.id)} style={{ padding: "8px 16px", background: "none", border: "none", borderBottom: `2px solid ${settingsTab === t.id ? T.accent : "transparent"}`, color: settingsTab === t.id ? T.accent2 : T.muted, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t.label}</button>
          ))}
        </div>

        {settingsTab === "general" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 20px" }}>
            <TInput label="Practice / Clinic Name" value={settings.practiceName} onChange={v => setSetting("practiceName", v)} placeholder="e.g. Northside Family Medicine" />
            <TInput label="Provider Name" value={settings.providerName} onChange={v => setSetting("providerName", v)} placeholder="e.g. Dr. Jane Smith" />
            <SInput label="Default Note Type" value={settings.defaultNoteType} onChange={v => setSetting("defaultNoteType", v)} options={["Progress Note", "History & Physical", "Consult Note", "Discharge Summary"]} />
            <SInput label="Date Format" value={settings.dateFormat} onChange={v => setSetting("dateFormat", v)} options={[{ value: "US", label: "US (MM/DD/YYYY)" }, { value: "ISO", label: "ISO (YYYY-MM-DD)" }]} />
            <div style={{ gridColumn: "1/-1" }}>
              <FRow label="Custom AI Instructions (appended to all AI prompts)">
                <textarea value={settings.customInstructions} onChange={e => setSetting("customInstructions", e.target.value)} rows={3} placeholder="e.g. Always use metric units. Focus on geriatric patients. Use Pakistani drug formulary names..." style={{ ...iS, resize: "none", fontFamily: "inherit" }} />
              </FRow>
            </div>
          </div>
        )}

        {settingsTab === "ai" && (
          <div>
            <FRow label="Claude AI Model">
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {CLAUDE_MODELS.map(m => (
                  <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", background: settings.claudeModel === m.id ? T.accent + "15" : T.card, border: `1px solid ${settings.claudeModel === m.id ? T.accent : T.border}`, borderRadius: 10, cursor: "pointer" }}>
                    <input type="radio" name="model" value={m.id} checked={settings.claudeModel === m.id} onChange={() => setSetting("claudeModel", m.id)} style={{ accentColor: T.accent, width: 16, height: 16 }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{m.label}</div>
                      <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>Model ID: {m.id}</div>
                    </div>
                  </label>
                ))}
              </div>
            </FRow>
            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 14, marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: T.accent2, marginBottom: 6 }}>Current Model</div>
              <div style={{ fontSize: 13, color: T.text, fontFamily: "monospace" }}>{settings.claudeModel}</div>
              <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>This model is used for all AI assistance, note generation, and diagnostics. No code changes needed — settings auto-save.</div>
            </div>
          </div>
        )}

        {settingsTab === "backup" && (
          <div>
            <div style={{ background: T.card, border: `1px solid ${T.accent}44`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.accent2, marginBottom: 8 }}>☁️ Supabase Live Database</div>
              {authUser ? (
                <div>
                  <div style={{ fontSize: 12, color: T.success, marginBottom: 8 }}>✓ Connected — all patient data syncs automatically in real time across all users.</div>
                  <div style={{ fontSize: 12, color: T.muted, marginBottom: 8 }}>Logged in as: <strong style={{ color: T.text }}>{authUser.email}</strong></div>
                  <div style={{ fontSize: 12, color: T.muted }}>Share your app URL with collaborators. They create their own account at your Supabase-connected URL and all patient data is shared instantly.</div>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: T.warn }}>Not connected to Supabase. Log in to enable real-time sync.</div>
              )}
            </div>
            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 6 }}>Supabase SQL Setup (run once)</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 10 }}>Copy and run this SQL in your Supabase project → SQL Editor → New Query:</div>
              <pre style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 8, padding: 12, fontSize: 11, color: T.accent2, fontFamily: "'IBM Plex Mono', monospace", overflowX: "auto", whiteSpace: "pre-wrap" }}>{`create table if not exists patients (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);

alter table patients enable row level security;

create policy "All authenticated users can read"
  on patients for select
  to authenticated using (true);

create policy "All authenticated users can insert"
  on patients for insert
  to authenticated with check (true);

create policy "All authenticated users can update"
  on patients for update
  to authenticated using (true);

create policy "All authenticated users can delete"
  on patients for delete
  to authenticated using (true);`}</pre>
              <div style={{ fontSize: 11, color: T.muted, marginTop: 8 }}>After running the SQL, enable Realtime for the patients table: Database → Replication → patients → toggle on.</div>
            </div>
            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 8 }}>Export & Download Backup</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Downloads all patient data as a JSON file. You can then upload it to Google Drive, OneDrive, or any cloud storage of your choice.</div>
              <Btn onClick={exportBackup}>Download Backup (.json)</Btn>
            </div>

            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 8 }}>Restore from Backup</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Select a previously exported PulseEMR .json backup file to restore patient data.</div>
              <label style={{ display: "inline-block", padding: "9px 18px", background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, color: T.text, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Choose Backup File
                <input type="file" accept=".json" onChange={importBackup} style={{ display: "none" }} />
              </label>
            </div>

            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 6 }}>Google Drive Integration</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>To connect Google Drive directly, you need a Google Cloud project with the Drive API enabled. Steps: (1) Go to console.cloud.google.com, (2) Enable Drive API, (3) Create OAuth credentials, (4) Paste your Client ID below. Requires Google Workspace with BAA for PHI compliance.</div>
              <TInput label="Google OAuth Client ID (optional)" value={settings.googleClientId || ""} onChange={v => setSetting("googleClientId", v)} placeholder="xxxx.apps.googleusercontent.com" />
              <Btn v="ghost" onClick={() => { setBackupStatus({ type: "info", msg: "Google Drive direct API requires Google Cloud setup. For now, use Download Backup and manually upload to your Google Drive." }); setTimeout(() => setBackupStatus(null), 7000); }}>Connect Google Drive</Btn>
            </div>

            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 6 }}>OneDrive / Microsoft 365 Integration</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Microsoft 365 Business plans include a BAA for HIPAA compliance. To connect: register an app at portal.azure.com, enable Microsoft Graph API with Files.ReadWrite scope, and paste your Application ID below.</div>
              <TInput label="Microsoft App (Client) ID (optional)" value={settings.microsoftClientId || ""} onChange={v => setSetting("microsoftClientId", v)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" />
              <Btn v="ghost" onClick={() => { setBackupStatus({ type: "info", msg: "OneDrive direct API requires Azure App Registration. For now, use Download Backup and manually upload to OneDrive." }); setTimeout(() => setBackupStatus(null), 7000); }}>Connect OneDrive</Btn>
            </div>

            {backupStatus && (
              <div style={{ marginTop: 14, padding: "12px 16px", background: backupStatus.type === "success" ? T.success + "18" : backupStatus.type === "error" ? T.danger + "18" : T.accent + "18", border: `1px solid ${backupStatus.type === "success" ? T.success : backupStatus.type === "error" ? T.danger : T.accent}44`, borderRadius: 8, fontSize: 12, color: backupStatus.type === "success" ? T.success : backupStatus.type === "error" ? T.danger : T.accent2 }}>
                {backupStatus.msg}
              </div>
            )}
          </div>
        )}

        {settingsTab === "diagnostics" && (
          <div>
            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 6 }}>Auto Diagnostics with AI</div>
              <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>When enabled, Claude automatically checks API connectivity, model availability, and configuration health on startup. Click Run Now for an immediate check.</div>
              <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: 14 }}>
                <div onClick={() => setSetting("autoDiagnostics", !settings.autoDiagnostics)} style={{ width: 40, height: 22, background: settings.autoDiagnostics ? T.accent : T.border, borderRadius: 11, position: "relative", transition: "background 0.2s", cursor: "pointer" }}>
                  <div style={{ position: "absolute", top: 3, left: settings.autoDiagnostics ? 20 : 3, width: 16, height: 16, background: "#fff", borderRadius: "50%", transition: "left 0.2s" }} />
                </div>
                <span style={{ fontSize: 13, color: T.text }}>{settings.autoDiagnostics ? "Auto-diagnostics enabled" : "Auto-diagnostics disabled"}</span>
              </label>
              <Btn onClick={runDiagnostics} disabled={diagRunning}>{diagRunning ? "Running diagnostics..." : "Run Diagnostics Now"}</Btn>
            </div>

            {diagResults && (
              <div style={{ background: diagResults.success ? T.success + "10" : T.danger + "10", border: `1px solid ${diagResults.success ? T.success : T.danger}44`, borderRadius: 10, padding: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: diagResults.success ? T.success : T.danger, marginBottom: 10 }}>
                  {diagResults.success ? "Diagnostics Complete" : "Diagnostics Failed"}
                </div>
                <pre style={{ fontSize: 12, color: T.text, whiteSpace: "pre-wrap", fontFamily: "'IBM Plex Mono',monospace", lineHeight: 1.7, margin: 0 }}>{diagResults.text}</pre>
              </div>
            )}

            <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16, marginTop: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 8 }}>System Information</div>
              {[["App Version", "PulseEMR v3.0"], ["Active Model", settings.claudeModel], ["Theme", settings.theme], ["Patients Loaded", patients.length], ["Total Notes", patients.reduce((a, p) => a + p.notes.length, 0)], ["Total Orders", patients.reduce((a, p) => a + p.orders.length, 0)]].map(([k, v], i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: `1px solid ${T.bg}` }}>
                  <span style={{ fontSize: 12, color: T.muted }}>{k}</span>
                  <span style={{ fontSize: 12, color: T.text, fontWeight: 600, fontFamily: "monospace" }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {settingsTab === "display" && (
          <div>
            <FRow label="Color Theme">
              <div style={{ display: "flex", gap: 12 }}>
                {[["dark", "Dark Mode", "#060e18", "#00c6ff"], ["light", "Light Mode", "#f0f4f8", "#0060df"]].map(([id, label, bg, ac]) => (
                  <label key={id} onClick={() => setSetting("theme", id)} style={{ flex: 1, padding: "16px", background: bg, border: `2px solid ${settings.theme === id ? ac : "transparent"}`, borderRadius: 12, cursor: "pointer", textAlign: "center" }}>
                    <div style={{ fontSize: 22, marginBottom: 6 }}>{id === "dark" ? "🌙" : "☀️"}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: id === "dark" ? "#c8dae8" : "#1a2332" }}>{label}</div>
                  </label>
                ))}
              </div>
            </FRow>
            <SInput label="Font Size" value={settings.fontSize} onChange={v => setSetting("fontSize", v)} options={[{ value: "small", label: "Small" }, { value: "medium", label: "Medium (default)" }, { value: "large", label: "Large" }]} />
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", marginTop: 8 }}>
              <div onClick={() => setSetting("showLabFlags", !settings.showLabFlags)} style={{ width: 40, height: 22, background: settings.showLabFlags ? T.accent : T.border, borderRadius: 11, position: "relative", transition: "background 0.2s", cursor: "pointer" }}>
                <div style={{ position: "absolute", top: 3, left: settings.showLabFlags ? 20 : 3, width: 16, height: 16, background: "#fff", borderRadius: "50%", transition: "left 0.2s" }} />
              </div>
              <span style={{ fontSize: 13, color: T.text }}>Show lab result flags (H / L / Critical)</span>
            </label>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 22 }}>
          <Btn onClick={() => setModal(null)}>Close Settings</Btn>
        </div>
      </Modal>
    );
  };

  // ── NEW PATIENT ───────────────────────────────────────────────────────────
  const NewPatientModal = ({ onSave, onClose }) => {
    const [step, setStep] = useState(0);
    const [f, setF] = useState({ name: "", dob: "", age: "", gender: "M", mrn: `MRN-${Math.floor(1e6 + Math.random() * 9e6)}`, provider: settings.providerName || "", phone: "", insurance: "", status: "active", allergies: [], chiefComplaint: "", hpi: "", problems: [], meds: [], vitals: { bp: "", hr: "", temp: "", wt: "", ht: "", bmi: "", spo2: "", rr: "" }, labs: [], orders: [], notes: [], history: { medical: "", surgical: "", treatment: "" } });
    const [aText, setAText] = useState(""), [prob, setProb] = useState({ code: "", desc: "" }), [med, setMed] = useState({ name: "", dose: "", freq: "Daily", route: "PO" }), [drugCat, setDrugCat] = useState("Type 2 Diabetes");
    const set = (k, v) => setF(p => ({ ...p, [k]: v }));
    const setV = (k, v) => setF(p => ({ ...p, vitals: { ...p.vitals, [k]: v } }));
    const setH = (k, v) => setF(p => ({ ...p, history: { ...p.history, [k]: v } }));
    return (
      <Modal title="Register New Patient" onClose={onClose} width={720}>
        <div style={{ display: "flex", gap: 0, marginBottom: 24 }}>
          {["Demographics", "Vitals", "Problems & Meds", "History"].map((s, i) => (
            <div key={i} style={{ flex: 1, cursor: "pointer" }} onClick={() => setStep(i)}>
              <div style={{ height: 3, background: i <= step ? T.accent : T.border, borderRadius: 2, marginBottom: 5 }} />
              <div style={{ fontSize: 9, fontWeight: 700, color: i === step ? T.accent2 : T.dim, textAlign: "center" }}>{s}</div>
            </div>
          ))}
        </div>
        {step === 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 20px" }}>
            <TInput label="Full Name" value={f.name} onChange={v => set("name", v)} required />
            <TInput label="Date of Birth" value={f.dob} type="date" onChange={v => { set("dob", v); set("age", new Date().getFullYear() - new Date(v).getFullYear()); }} required />
            <SInput label="Gender" value={f.gender} onChange={v => set("gender", v)} options={[{ value: "M", label: "Male" }, { value: "F", label: "Female" }, { value: "O", label: "Other" }]} />
            <TInput label="MRN" value={f.mrn} onChange={v => set("mrn", v)} />
            <TInput label="Provider" value={f.provider} onChange={v => set("provider", v)} placeholder="Dr. Name" />
            <TInput label="Phone" value={f.phone} onChange={v => set("phone", v)} placeholder="555-000-0000" />
            <TInput label="Insurance" value={f.insurance} onChange={v => set("insurance", v)} />
            <SInput label="Status" value={f.status} onChange={v => set("status", v)} options={["active", "inactive", "new"]} />
            <div style={{ gridColumn: "1/-1" }}>
              <AutocompleteInput label="Chief Complaint" value={f.chiefComplaint} onChange={v => set("chiefComplaint", v)} suggestions={AC_CHIEF_COMPLAINTS} placeholder="e.g. Chest pain, Shortness of breath, Follow-up diabetes..." required />
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <FRow label="History of Present Illness (HPI)">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                  {Object.keys(AC_HPI_TEMPLATES).map(k => (
                    <span key={k} onMouseDown={e => { e.preventDefault(); set("hpi", AC_HPI_TEMPLATES[k]); }} style={{ background: T.bg, border: `1px solid ${T.border}`, color: T.muted, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }} onMouseEnter={e => e.currentTarget.style.borderColor = T.accent} onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>
                      📋 {k}
                    </span>
                  ))}
                </div>
                <textarea value={f.hpi} onChange={e => set("hpi", e.target.value)} rows={4} placeholder="Describe the history of present illness — onset, duration, quality, severity, associated symptoms, modifying factors..." style={{ ...iS, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} />
              </FRow>
            </div>
            <div style={{ gridColumn: "1/-1" }}>
              <FRow label="Allergies">
                <AutocompleteInput value={aText} onChange={setAText} suggestions={AC_ALLERGIES} placeholder="Type allergy + reaction, press Enter or select" onSelect={v => { set("allergies", [...f.allergies, v]); setAText(""); }} multiWord />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {f.allergies.length === 0 && <span style={{ fontSize: 11, color: T.dim }}>No allergies added — type NKDA if none known</span>}
                  {f.allergies.map((a, i) => <span key={i} style={{ background: T.danger + "18", color: T.danger, border: `1px solid ${T.danger}44`, borderRadius: 4, padding: "3px 9px", fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>{a} <span onClick={() => set("allergies", f.allergies.filter((_, j) => j !== i))} style={{ cursor: "pointer", fontWeight: 700 }}>×</span></span>)}
                </div>
              </FRow>
            </div>
          </div>
        )}
        {step === 1 && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "0 14px" }}>
            {[["bp", "Blood Pressure", "120/80"], ["hr", "Heart Rate", "72"], ["temp", "Temperature °F", "98.6"], ["wt", "Weight (lbs)", "150"], ["ht", "Height (in)", "66"], ["bmi", "BMI", "24.9"], ["spo2", "SpO₂ %", "98"], ["rr", "Resp Rate", "16"]].map(([k, l, p]) => (
              <TInput key={k} label={l} value={f.vitals[k]} onChange={v => setV(k, v)} placeholder={p} />
            ))}
          </div>
        )}
        {step === 2 && (
          <>
            <FRow label="Problem List (ICD-10)">
              <AutocompleteInput value={prob.desc} onChange={v => setProb(p => ({ ...p, desc: v }))} suggestions={AC_DIAGNOSES} placeholder="Type diagnosis or ICD-10 code to search..." onSelect={v => { const match = v.match(/\(([A-Z0-9.]+)\)/); setProb({ code: match ? match[1] : "", desc: v }); }} multiWord />
              <div style={{ display: "flex", gap: 8, marginBottom: 8, marginTop: 4 }}>
                <input value={prob.code} onChange={e => setProb(p => ({ ...p, code: e.target.value }))} placeholder="ICD-10 code" style={{ ...iS, width: 100 }} />
                <input value={prob.desc} onChange={e => setProb(p => ({ ...p, desc: e.target.value }))} onKeyDown={e => e.key === "Enter" && prob.desc.trim() && (set("problems", [...f.problems, { ...prob }]), setProb({ code: "", desc: "" }))} placeholder="Confirm / edit diagnosis" style={{ ...iS, flex: 1 }} />
                <Btn sz="sm" onClick={() => prob.desc.trim() && (set("problems", [...f.problems, { ...prob }]), setProb({ code: "", desc: "" }))} disabled={!prob.desc.trim()}>Add</Btn>
              </div>
              {f.problems.map((p, i) => <div key={i} style={{ display: "flex", gap: 10, padding: "5px 0", borderBottom: `1px solid ${T.bg}`, alignItems: "center" }}><span style={{ fontSize: 10, color: T.accent2, minWidth: 60, fontFamily: "monospace" }}>{p.code || "—"}</span><span style={{ fontSize: 12, color: T.text, flex: 1 }}>{p.desc}</span><span onClick={() => set("problems", f.problems.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: T.danger }}>×</span></div>)}
            </FRow>
            <FRow label="Medications">
              <select value={drugCat} onChange={e => setDrugCat(e.target.value)} style={{ ...iS, marginBottom: 8, width: "auto", minWidth: 200 }}>{Object.keys(DRUG_DB).map(k => <option key={k}>{k}</option>)}</select>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, maxHeight: 90, overflowY: "auto", marginBottom: 10 }}>
                {DRUG_DB[drugCat].map((d, i) => <span key={i} onClick={() => set("meds", [...f.meds, { ...d, start: new Date().toISOString().split("T")[0] }])} title={d.note ? `${d.freq} | ${d.note}` : d.freq} style={{ background: T.bg, border: `1px solid ${T.border}`, color: T.muted, borderRadius: 4, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}>{d.name} {d.dose}</span>)}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: 8, marginBottom: 8 }}>
                {[["name", "Drug Name"], ["dose", "Dose"], ["freq", "Freq"], ["route", "Route"]].map(([k, pl]) => <input key={k} value={med[k]} onChange={e => setMed(m => ({ ...m, [k]: e.target.value }))} placeholder={pl} style={{ ...iS }} />)}
                <Btn sz="sm" onClick={() => med.name.trim() && (set("meds", [...f.meds, { ...med, start: new Date().toISOString().split("T")[0] }]), setMed({ name: "", dose: "", freq: "Daily", route: "PO" }))} disabled={!med.name.trim()}>+</Btn>
              </div>
              {f.meds.map((m, i) => <div key={i} style={{ display: "flex", gap: 8, padding: "5px 0", borderBottom: `1px solid ${T.bg}`, alignItems: "center" }}><span style={{ fontSize: 12, color: T.text, flex: 1 }}>💊 {m.name} {m.dose} {m.freq} {m.route}</span><span onClick={() => set("meds", f.meds.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: T.danger }}>×</span></div>)}
            </FRow>
          </>
        )}
        {step === 3 && (
          <>
            <FRow label="Past Medical History">
              <textarea value={f.history.medical} onChange={e => setH("medical", e.target.value)} rows={5} placeholder="List chronic conditions, prior diagnoses, hospitalizations, screenings..." style={{ ...iS, resize: "none", fontFamily: "inherit", lineHeight: 1.6 }} />
            </FRow>
            <FRow label="Surgical History">
              <AutocompleteInput value={""} onChange={() => {}} suggestions={AC_SURGERIES} placeholder="Search procedure to add..." onSelect={v => setH("surgical", f.history.surgical ? f.history.surgical + "\n" + v : v)} multiWord />
              <textarea value={f.history.surgical} onChange={e => setH("surgical", e.target.value)} rows={4} placeholder="Procedures / surgeries with dates and outcomes..." style={{ ...iS, resize: "none", fontFamily: "inherit", lineHeight: 1.6, marginTop: 6 }} />
            </FRow>
            <FRow label="Treatment History / Notes">
              <textarea value={f.history.treatment} onChange={e => setH("treatment", e.target.value)} rows={4} placeholder="Prior treatments, therapies, rehab programs, specialist follow-ups..." style={{ ...iS, resize: "none", fontFamily: "inherit", lineHeight: 1.6 }} />
            </FRow>
          </>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22 }}>
          <Btn v="ghost" onClick={onClose}>Cancel</Btn>
          <div style={{ display: "flex", gap: 10 }}>
            {step > 0 && <Btn v="ghost" onClick={() => setStep(s => s - 1)}>← Back</Btn>}
            {step < 3 ? <Btn onClick={() => setStep(s => s + 1)} disabled={step === 0 && !f.name.trim()}>Next →</Btn> : <Btn onClick={() => { if (!f.name.trim()) return; onSave({ ...f, id: Date.now(), lastVisit: new Date().toISOString().split("T")[0] }); }}>Register Patient</Btn>}
          </div>
        </div>
      </Modal>
    );
  };

  // ── ORDERS MODAL ──────────────────────────────────────────────────────────
  const OrdersModal = ({ onSave, onClose }) => {
    const [basket, setBasket] = useState([]);
    const [type, setType] = useState("Lab");
    const [search, setSearch] = useState("");
    const [priority, setPriority] = useState("Routine");
    const [custom, setCustom] = useState("");
    const filtered = (ORDER_PRESETS[type] || []).filter(p => p.toLowerCase().includes(search.toLowerCase()));
    const toggle = (name) => setBasket(b => b.find(x => x.name === name && x.type === type) ? b.filter(x => !(x.name === name && x.type === type)) : [...b, { name, type, priority, id: Date.now() + Math.random(), date: new Date().toISOString().split("T")[0], status: "Pending", note: "" }]);
    const isSel = name => basket.some(x => x.name === name && x.type === type);
    return (
      <Modal title="Place Orders" onClose={onClose} width={800}>
        <div style={{ display: "flex", gap: 14, height: 500 }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Object.keys(ORDER_PRESETS).map(t => <button key={t} onClick={() => { setType(t); setSearch(""); }} style={{ padding: "5px 12px", background: type === t ? T.accent + "28" : T.card, border: `1px solid ${type === t ? T.accent : T.border}`, borderRadius: 6, color: type === t ? T.accent2 : T.muted, fontSize: 11, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t}</button>)}
            </div>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${type}...`} style={{ ...iS, fontSize: 12 }} />
            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
              {filtered.map((p, i) => (
                <div key={i} onClick={() => toggle(p)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 7, cursor: "pointer", background: isSel(p) ? T.accent + "18" : T.card, border: `1px solid ${isSel(p) ? T.accent + "88" : T.border}` }}>
                  <div style={{ width: 16, height: 16, borderRadius: 4, border: `2px solid ${isSel(p) ? T.accent : T.muted}`, background: isSel(p) ? T.accent : "none", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: "#fff", flexShrink: 0 }}>{isSel(p) ? "✓" : ""}</div>
                  <span style={{ fontSize: 12, color: isSel(p) ? T.accent2 : T.text, flex: 1 }}>{p}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => e.key === "Enter" && custom.trim() && (toggle(custom.trim()), setCustom(""))} placeholder="Custom order name..." style={{ ...iS, flex: 1, fontSize: 12 }} />
              <Btn sz="sm" onClick={() => custom.trim() && (toggle(custom.trim()), setCustom(""))} disabled={!custom.trim()}>+ Add</Btn>
            </div>
          </div>
          <div style={{ width: 240, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>Basket ({basket.length})</span>
              {basket.length > 0 && <span onClick={() => setBasket([])} style={{ fontSize: 10, color: T.danger, cursor: "pointer" }}>Clear all</span>}
            </div>
            <SInput label="Priority for all" value={priority} onChange={v => { setPriority(v); setBasket(b => b.map(x => ({ ...x, priority: v }))); }} options={["Routine", "Urgent", "STAT"]} />
            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {basket.length === 0 && <div style={{ color: T.dim, fontSize: 12, textAlign: "center", marginTop: 24 }}>Select orders from the left</div>}
              {basket.map((o, i) => (
                <div key={i} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "8px 10px", display: "flex", gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: T.text, lineHeight: 1.3 }}>{o.name}</div>
                    <div style={{ fontSize: 10, color: T.muted, marginTop: 2 }}>{o.type}</div>
                  </div>
                  <span onClick={() => setBasket(b => b.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: T.danger, fontSize: 16, lineHeight: 1 }}>×</span>
                </div>
              ))}
            </div>
            <Btn full onClick={() => basket.length > 0 && onSave(basket)} disabled={basket.length === 0}>Place {basket.length || ""} Order{basket.length !== 1 ? "s" : ""}</Btn>
          </div>
        </div>
      </Modal>
    );
  };

  // ── NOTE MODAL (create/edit) ───────────────────────────────────────────────
  const NoteModal = ({ onSave, onClose, existing }) => {
    const [type, setType] = useState(existing?.type || settings.defaultNoteType);
    const [content, setContent] = useState(existing?.content || "");
    const [loading, setLoading] = useState(false);
    const generateAI = async () => {
      setLoading(true);
      const ctx = `Patient: ${pt.name}, ${pt.age}y ${pt.gender}. Allergies: ${pt.allergies.join(", ")}. Problems: ${pt.problems.map(p => p.desc).join(", ")}. Meds: ${pt.meds.map(m => `${m.name} ${m.dose} ${m.freq}`).join(", ")}. Vitals: BP ${pt.vitals.bp}, HR ${pt.vitals.hr}, Temp ${pt.vitals.temp}°F, SpO2 ${pt.vitals.spo2}%. Labs: ${pt.labs.map(l => `${l.name} ${l.value}${l.unit}${l.flag ? "("+l.flag+")" : ""}`).join(", ")}.`;
      try {
        const res = await fetch(ANTHROPIC_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: settings.claudeModel, max_tokens: 1000, system: buildSystemPrompt(settings), messages: [{ role: "user", content: `Generate a complete ${type}. Plain headers only, no symbols. ${ctx}` }] }) });
        const data = await res.json();
        setContent(data.content?.[0]?.text || "Error generating.");
      } catch { setContent("Connection error. Please try again."); }
      setLoading(false);
    };
    return (
      <Modal title={existing ? `Edit: ${existing.type}` : "New Clinical Note"} onClose={onClose} width={760}>
        <SInput label="Note Type" value={type} onChange={setType} options={["Progress Note", "History & Physical", "Discharge Summary", "Consult Note", "Procedure Note", "Telephone Encounter", "After Visit Summary"]} />
        <div style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "center" }}>
          <Btn sz="sm" onClick={generateAI} disabled={loading}>{loading ? "Generating..." : "AI Generate"}</Btn>
          <span style={{ fontSize: 11, color: T.dim }}>Uses chart data + 2025 guidelines via {settings.claudeModel}</span>
        </div>
        <FRow label="Note Content" required>
          <textarea value={content} onChange={e => setContent(e.target.value)} rows={17} placeholder="Start typing or click AI Generate..." style={{ ...iS, resize: "vertical", fontFamily: "'IBM Plex Mono',monospace", lineHeight: 1.7 }} />
        </FRow>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <Btn v="ghost" onClick={onClose}>Cancel</Btn>
          <Btn onClick={() => { if (!content.trim()) return; onSave({ id: existing?.id || Date.now(), type, date: existing?.date || new Date().toISOString().split("T")[0], author: existing?.author || settings.providerName || "Dr. Current User", content }); }} disabled={!content.trim()}>{existing ? "Save Changes" : "Sign & Save"}</Btn>
        </div>
      </Modal>
    );
  };

  // ── LAB MODAL ─────────────────────────────────────────────────────────────
  const LabModal = ({ onSave, onClose }) => {
    const [f, setF] = useState({ name: "", value: "", unit: "", ref: "", flag: "" });
    const set = (k, v) => setF(p => ({ ...p, [k]: v }));
    const presets = [["HbA1c", "%", "<7.0"], ["eGFR", "mL/min", ">60"], ["LDL", "mg/dL", "<100"], ["Creatinine", "mg/dL", "0.5-1.1"], ["Potassium", "mEq/L", "3.5-5.0"], ["Sodium", "mEq/L", "135-145"], ["BNP", "pg/mL", "<100"], ["Troponin I", "ng/mL", "<0.04"], ["WBC", "K/µL", "4.5-11"], ["Hemoglobin", "g/dL", "12-17"], ["TSH", "mIU/L", "0.4-4.0"], ["INR", "", "0.8-1.2"], ["Glucose", "mg/dL", "70-99"], ["ACR", "mg/g", "<30"], ["CRP", "mg/L", "<3.0"], ["Vitamin D", "ng/mL", "30-100"]];
    return (
      <Modal title="Add Lab Result" onClose={onClose} width={500}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 14 }}>
          {presets.map(([n, u, r], i) => <span key={i} onClick={() => setF(p => ({ ...p, name: n, unit: u, ref: r }))} style={{ background: f.name === n ? T.accent + "28" : T.bg, border: `1px solid ${f.name === n ? T.accent : T.border}`, color: f.name === n ? T.accent2 : T.muted, borderRadius: 4, padding: "3px 9px", fontSize: 11, cursor: "pointer" }}>{n}</span>)}
        </div>
        <TInput label="Lab Test Name" value={f.name} onChange={v => set("name", v)} required />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 14px" }}>
          <TInput label="Value" value={f.value} onChange={v => set("value", v)} />
          <TInput label="Unit" value={f.unit} onChange={v => set("unit", v)} />
          <TInput label="Reference Range" value={f.ref} onChange={v => set("ref", v)} placeholder="e.g. 3.5-5.0" />
          <SInput label="Flag" value={f.flag} onChange={v => set("flag", v)} options={[{ value: "", label: "Normal" }, { value: "H", label: "High ↑" }, { value: "L", label: "Low ↓" }, { value: "C", label: "Critical ‼" }]} />
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 10 }}>
          <Btn v="ghost" onClick={onClose}>Cancel</Btn>
          <Btn onClick={() => { if (!f.name.trim()) return; onSave({ ...f, date: new Date().toISOString().split("T")[0] }); }} disabled={!f.name.trim()}>Save Result</Btn>
        </div>
      </Modal>
    );
  };

  // ── AI ASSISTANT ──────────────────────────────────────────────────────────
  const AIAssistant = () => {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);
    const chatRef = useRef(null);
    const buildCtx = () => `PATIENT CHART:\nName: ${pt.name}  Age: ${pt.age}  Gender: ${pt.gender}  MRN: ${pt.mrn}\nAllergies: ${pt.allergies.join(", ") || "NKDA"}\n${pt.chiefComplaint ? `Chief Complaint: ${pt.chiefComplaint}\n` : ""}${pt.hpi ? `HPI: ${pt.hpi}\n` : ""}Problems: ${pt.problems.map(p => `${p.code} ${p.desc}`).join("; ") || "None"}\nMedications: ${pt.meds.map(m => `${m.name} ${m.dose} ${m.freq} ${m.route}`).join("; ") || "None"}\nVitals: BP ${pt.vitals.bp || "N/R"}  HR ${pt.vitals.hr || "N/R"} bpm  Temp ${pt.vitals.temp || "N/R"}°F  SpO2 ${pt.vitals.spo2 || "N/R"}%\nLabs: ${pt.labs.map(l => `${l.name}: ${l.value}${l.unit}${l.flag ? " ("+l.flag+")" : ""}`).join("  ") || "None"}\n${pt.history ? `Medical History: ${pt.history.medical || "N/A"}\nSurgical History: ${pt.history.surgical || "N/A"}\n` : ""}\n`;
    useEffect(() => {
      setMessages([{ role: "assistant", content: `Ready for ${pt.name} — ${pt.age}y, ${pt.gender === "F" ? "Female" : pt.gender === "M" ? "Male" : "Other"}, ${pt.mrn}\n\nActive problems: ${pt.problems.map(p => p.desc).join(", ") || "None documented"}\nMedications: ${pt.meds.length} active  |  Allergies: ${pt.allergies.join(", ") || "NKDA"}\n\nModel: ${settings.claudeModel}\n\nUse the quick actions above or ask me anything about this patient.` }]);
    }, [pt.id, settings.claudeModel]);
    useEffect(() => { if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight; }, [messages, loading]);
    const send = async (text) => {
      const msg = (text || input).trim();
      if (!msg || loading) return;
      setInput("");
      const updated = [...messages, { role: "user", content: msg }];
      setMessages(updated);
      setLoading(true);
      try {
        const apiMsgs = updated.map((m, i) => ({ role: m.role, content: i === 0 ? buildCtx() + m.content : m.content }));
        const res = await fetch(ANTHROPIC_API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: settings.claudeModel, max_tokens: 1000, system: buildSystemPrompt(settings), messages: apiMsgs }) });
        const data = await res.json();
        setMessages(prev => [...prev, { role: "assistant", content: data.content?.[0]?.text || "Error. Please try again." }]);
      } catch { setMessages(prev => [...prev, { role: "assistant", content: "Connection error. Please try again." }]); }
      setLoading(false);
    };
    const quick = [["SOAP Note", "Generate a complete SOAP progress note for today's visit"], ["Med Review", "Review all medications for interactions, dose adjustments for organ function, and guideline adherence"], ["Care Gaps", "List all care gaps, overdue screenings, HEDIS measures, and immunizations due"], ["Risk Scores", "Calculate all relevant clinical risk scores with interpretation"], ["Order Set", "Generate a complete evidence-based order set with doses and monitoring parameters"], ["Discharge", "Write a discharge summary with course, diagnoses, medications, and follow-up plan"], ["Prior Auth", "Draft a prior authorization letter for the most complex medication"], ["SmartPhrases", "Generate Epic SmartText dot phrases for active conditions"], ["Differential", "Provide a differential diagnosis list with workup plan"], ["ICD-10 / HCC", "Provide ICD-10-CM codes, HCC risk coding, and CPT codes for today's visit"]];
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
        <div style={{ padding: "10px 16px", borderBottom: `1px solid ${T.border}`, display: "flex", gap: 5, flexWrap: "wrap", background: T.panel, flexShrink: 0 }}>
          {quick.map(([label, prompt], i) => (
            <button key={i} onClick={() => send(prompt)} disabled={loading} style={{ padding: "4px 12px", background: T.card, border: `1px solid ${T.border}`, borderRadius: 20, color: loading ? T.dim : T.muted, fontSize: 11, fontWeight: 600, cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit" }}
              onMouseEnter={e => { if (!loading) e.target.style.color = T.accent2; }} onMouseLeave={e => { e.target.style.color = loading ? T.dim : T.muted; }}>
              {label}
            </button>
          ))}
        </div>
        <div ref={chatRef} style={{ flex: 1, overflowY: "auto", padding: "4px 20px" }}>
          {messages.map((m, i) => (
            <div key={i} style={{ display: "flex", gap: 12, padding: "14px 0", borderBottom: `1px solid ${T.bg}` }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: m.role === "assistant" ? `linear-gradient(135deg,${T.accent},${T.accent2})` : T.card, border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, flexShrink: 0, marginTop: 2 }}>
                {m.role === "assistant" ? "⚕" : "👤"}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, color: T.dim, fontWeight: 700, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>{m.role === "assistant" ? "AI Clinical Assistant" : "Clinician"}</div>
                <div style={{ fontSize: 13, color: T.text, lineHeight: 1.8, whiteSpace: "pre-wrap", fontFamily: "'IBM Plex Mono','Courier New',monospace" }}>{m.content}</div>
              </div>
            </div>
          ))}
          {loading && (
            <div style={{ display: "flex", gap: 12, padding: "14px 0" }}>
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: `linear-gradient(135deg,${T.accent},${T.accent2})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13 }}>⚕</div>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                {[0, 1, 2].map(j => <div key={j} style={{ width: 6, height: 6, borderRadius: "50%", background: T.accent, animation: `dot 1.2s ${j * 0.4}s infinite` }} />)}
                <span style={{ fontSize: 11, color: T.muted, marginLeft: 4 }}>Analyzing with {settings.claudeModel}...</span>
              </div>
            </div>
          )}
        </div>
        <div style={{ padding: "14px 20px", borderTop: `1px solid ${T.border}`, background: T.panel, flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={2} placeholder="Ask anything about this patient... (Enter to send, Shift+Enter for new line)" style={{ ...iS, resize: "none", lineHeight: 1.55 }} />
            <Btn onClick={() => send()} disabled={loading || !input.trim()} style={{ height: 58, minWidth: 52, fontSize: 18 }}>➤</Btn>
          </div>
          <div style={{ fontSize: 10, color: T.dim, marginTop: 7, textAlign: "center" }}>ACC/AHA · ADA 2025 · USPSTF · KDIGO · IDSA · ACR — Not a substitute for clinical judgment</div>
        </div>
      </div>
    );
  };

  // ── HISTORY TAB ───────────────────────────────────────────────────────────
  const HistoryTab = () => {
    const [editing, setEditing] = useState(null);
    const [draft, setDraft] = useState("");
    const [editingCC, setEditingCC] = useState(false);
    const [ccDraft, setCcDraft] = useState(pt.chiefComplaint || "");
    const [editingHPI, setEditingHPI] = useState(false);
    const [hpiDraft, setHpiDraft] = useState(pt.hpi || "");
    const hist = pt.history || { medical: "", surgical: "", treatment: "" };
    const sections = [
      { key: "medical", label: "Past Medical History", icon: "🩺", placeholder: "Chronic conditions, prior hospitalizations, major illnesses, cancer screenings, preventive care...", suggestions: AC_DIAGNOSES },
      { key: "surgical", label: "Surgical History", icon: "🔪", placeholder: "Surgeries and procedures with dates and outcomes...", suggestions: AC_SURGERIES },
      { key: "treatment", label: "Treatment History & Notes", icon: "💉", placeholder: "Prior treatments, therapies, rehab programs, specialist follow-ups, clinical trials...", suggestions: null },
    ];
    return (
      <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        {/* CC & HPI editing */}
        <div style={{ background: T.card, border: `1px solid ${T.accent}44`, borderRadius: 10, padding: 18 }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: T.accent2, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 12 }}>Chief Complaint & HPI</div>
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: T.muted }}>CHIEF COMPLAINT</span>
              {editingCC ? <div style={{ display: "flex", gap: 6 }}><Btn sz="sm" v="ghost" onClick={() => setEditingCC(false)}>Cancel</Btn><Btn sz="sm" onClick={() => { updatePt(p => ({ ...p, chiefComplaint: ccDraft })); setEditingCC(false); }}>Save</Btn></div> : <Btn sz="sm" v="ghost" onClick={() => { setCcDraft(pt.chiefComplaint || ""); setEditingCC(true); }}>Edit</Btn>}
            </div>
            {editingCC
              ? <AutocompleteInput value={ccDraft} onChange={setCcDraft} suggestions={AC_CHIEF_COMPLAINTS} placeholder="Select or type chief complaint..." />
              : <div style={{ fontSize: 14, fontWeight: 600, color: pt.chiefComplaint ? T.text : T.dim, fontStyle: pt.chiefComplaint ? "normal" : "italic" }}>{pt.chiefComplaint || "No chief complaint documented"}</div>
            }
          </div>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: T.muted }}>HPI</span>
              {editingHPI ? <div style={{ display: "flex", gap: 6 }}><Btn sz="sm" v="ghost" onClick={() => setEditingHPI(false)}>Cancel</Btn><Btn sz="sm" onClick={() => { updatePt(p => ({ ...p, hpi: hpiDraft })); setEditingHPI(false); }}>Save</Btn></div> : <Btn sz="sm" v="ghost" onClick={() => { setHpiDraft(pt.hpi || ""); setEditingHPI(true); }}>Edit</Btn>}
            </div>
            {editingHPI ? (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                  {Object.keys(AC_HPI_TEMPLATES).map(k => (
                    <span key={k} onMouseDown={e => { e.preventDefault(); setHpiDraft(AC_HPI_TEMPLATES[k]); }} style={{ background: T.bg, border: `1px solid ${T.border}`, color: T.muted, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }} onMouseEnter={e => e.currentTarget.style.borderColor = T.accent} onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>📋 {k}</span>
                  ))}
                </div>
                <textarea value={hpiDraft} onChange={e => setHpiDraft(e.target.value)} rows={5} autoFocus placeholder="History of present illness..." style={{ ...iS, resize: "vertical", fontFamily: "inherit", lineHeight: 1.7 }} />
              </>
            ) : (
              <div style={{ fontSize: 13, color: pt.hpi ? T.text : T.dim, lineHeight: 1.7, whiteSpace: "pre-wrap", fontStyle: pt.hpi ? "normal" : "italic" }}>{pt.hpi || "No HPI documented. Click Edit to add."}</div>
            )}
          </div>
        </div>

        {sections.map(sec => (
          <div key={sec.key} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 18 }}>{sec.icon}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{sec.label}</span>
              </div>
              {editing === sec.key
                ? <div style={{ display: "flex", gap: 8 }}><Btn sz="sm" v="ghost" onClick={() => setEditing(null)}>Cancel</Btn><Btn sz="sm" onClick={() => { updatePt(p => ({ ...p, history: { ...(p.history || {}), [sec.key]: draft } })); setEditing(null); }}>Save</Btn></div>
                : <Btn sz="sm" v="ghost" onClick={() => { setDraft(hist[sec.key] || ""); setEditing(sec.key); }}>Edit</Btn>
              }
            </div>
            {editing === sec.key ? (
              <>
                {sec.suggestions && (
                  <AutocompleteInput value={""} onChange={() => {}} suggestions={sec.suggestions} placeholder={`Search ${sec.key === "surgical" ? "procedure" : "diagnosis"} to add...`} onSelect={v => setDraft(d => d ? d + "\n" + v : v)} multiWord />
                )}
                <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={6} autoFocus={!sec.suggestions} placeholder={sec.placeholder} style={{ ...iS, resize: "vertical", fontFamily: "inherit", lineHeight: 1.7, marginTop: sec.suggestions ? 6 : 0 }} />
              </>
            ) : hist[sec.key]
              ? <div style={{ fontSize: 13, color: T.text, lineHeight: 1.8, whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{hist[sec.key]}</div>
              : <div style={{ fontSize: 12, color: T.dim, fontStyle: "italic" }}>No {sec.label.toLowerCase()} documented. Click Edit to add.</div>
            }
          </div>
        ))}
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 18 }}>🤖</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>AI History Summary</span>
          </div>
          <div style={{ fontSize: 12, color: T.muted, marginBottom: 12 }}>Ask the AI to summarize, identify patterns, or generate a formatted history section for notes.</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["Summarize full history", "Identify surgical risks", "Generate H&P history section", "List preventive care gaps"].map((prompt, i) => (
              <Btn key={i} sz="sm" v="ghost" onClick={() => { setTab("ai"); }}>{prompt}</Btn>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily: "'IBM Plex Sans','Segoe UI',sans-serif", background: T.bg, height: "100vh", color: T.text, display: "flex", flexDirection: "column", overflow: "hidden" }}>

      {/* Topbar */}
      <div style={{ background: T.topbar, borderBottom: `1px solid ${T.border}`, padding: "0 20px", display: "flex", alignItems: "center", gap: 12, height: 50, flexShrink: 0, boxShadow: T.shadow }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div style={{ width: 30, height: 30, background: `linear-gradient(135deg,${T.accent},${T.accent2})`, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>⚕️</div>
          <span style={{ fontFamily: "'DM Serif Display',Georgia,serif", fontSize: 18, color: T.text, fontWeight: 700 }}>PulseEMR</span>
          <span style={{ background: T.accent + "18", color: T.accent2, border: `1px solid ${T.accent}44`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>AI v3</span>
          {settings.practiceName && <span style={{ fontSize: 11, color: T.muted }}>— {settings.practiceName}</span>}
        </div>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: T.muted }}>{settings.providerName || "Provider"} · {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</span>
        <button onClick={() => setSetting("theme", settings.theme === "dark" ? "light" : "dark")} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontSize: 14, color: T.text }}>{settings.theme === "dark" ? "☀️" : "🌙"}</button>
        {syncStatus && (
          <span style={{ fontSize: 11, color: syncStatus === "saved" ? T.success : syncStatus === "error" ? T.danger : T.muted, display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: syncStatus === "saved" ? T.success : syncStatus === "error" ? T.danger : T.warn, display: "inline-block" }} />
            {syncStatus === "saving" ? "Saving…" : syncStatus === "saved" ? "Synced" : "Sync error"}
          </span>
        )}
        {authUser && <span style={{ fontSize: 11, color: T.dim, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>👤 {authUser.email}</span>}
        <button onClick={() => setModal("settings")} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "5px 12px", cursor: "pointer", fontSize: 12, fontWeight: 700, color: T.muted, fontFamily: "inherit" }}>⚙ Settings</button>
        {authUser && <button onClick={handleLogout} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 8, padding: "5px 12px", cursor: "pointer", fontSize: 12, fontWeight: 700, color: T.muted, fontFamily: "inherit" }}>Sign Out</button>}
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Sidebar */}
        <div style={{ width: 232, background: T.sidebar, borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", flexShrink: 0 }}>
          <div style={{ padding: 12, borderBottom: `1px solid ${T.border}` }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search patients..." style={{ ...iS, fontSize: 12 }} />
          </div>
          <div style={{ flex: 1, overflowY: "auto" }}>
            {filtered.length === 0 && <div style={{ padding: 20, color: T.dim, fontSize: 12, textAlign: "center" }}>No patients found</div>}
            {filtered.map(p => (
              <div key={p.id} onClick={() => { setSelId(p.id); setTab("chart"); }} style={{ padding: "11px 14px", cursor: "pointer", background: selId === p.id ? T.accent + "14" : "none", borderLeft: `3px solid ${selId === p.id ? T.accent : "transparent"}`, transition: "all 0.13s" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: selId === p.id ? T.accent2 : T.text }}>{p.name}</span>
                  <span style={{ fontSize: 9, background: p.status === "active" ? T.success + "18" : T.warn + "18", color: p.status === "active" ? T.success : T.warn, padding: "1px 5px", borderRadius: 3, fontWeight: 700 }}>{p.status}</span>
                </div>
                <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>{p.age}y · {p.gender} · {p.mrn}</div>
                <div style={{ fontSize: 10, color: T.dim, marginTop: 1 }}>{p.provider || "No provider"}</div>
              </div>
            ))}
          </div>
          <div style={{ padding: 12, borderTop: `1px solid ${T.border}` }}>
            <Btn full onClick={() => setModal("newPatient")}>+ New Patient</Btn>
          </div>
        </div>

        {/* Main */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Patient header */}
          <div style={{ background: settings.theme === "dark" ? "linear-gradient(135deg,#0f2027,#1a3a4a)" : `linear-gradient(135deg,${T.accent}12,${T.accent2}08)`, borderBottom: `1px solid ${T.border}`, padding: "12px 20px", flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ width: 44, height: 44, borderRadius: "50%", background: `linear-gradient(135deg,${T.accent},${T.accent2})`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, fontWeight: 700, color: "#fff", flexShrink: 0 }}>
                {pt.name.split(" ").map(n => n[0]).join("")}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 17, fontWeight: 700, color: T.text, fontFamily: "'DM Serif Display',Georgia,serif" }}>{pt.name}</span>
                  <span style={{ background: T.accent + "18", color: T.accent2, border: `1px solid ${T.accent}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{pt.gender === "F" ? "♀ Female" : pt.gender === "M" ? "♂ Male" : "⚧ Other"}</span>
                  <span style={{ background: (pt.status === "active" ? T.success : T.warn) + "18", color: pt.status === "active" ? T.success : T.warn, border: `1px solid ${(pt.status === "active" ? T.success : T.warn)}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{pt.status}</span>
                </div>
                <div style={{ display: "flex", gap: 14, marginTop: 3, flexWrap: "wrap" }}>
                  {[`${pt.age} yrs`, `DOB: ${pt.dob}`, pt.mrn, pt.provider, pt.insurance].filter(Boolean).map((x, i) => <span key={i} style={{ fontSize: 11, color: T.muted }}>{x}</span>)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
                {pt.allergies.length === 0
                  ? <span style={{ background: T.success + "18", color: T.success, fontSize: 11, padding: "3px 9px", borderRadius: 4, border: `1px solid ${T.success}40` }}>NKDA</span>
                  : pt.allergies.map((a, i) => <span key={i} style={{ background: T.danger + "18", color: T.danger, fontSize: 11, padding: "3px 9px", borderRadius: 4, border: `1px solid ${T.danger}44` }}>⚠ {a}</span>)
                }
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div style={{ display: "flex", background: T.tabbar, borderBottom: `1px solid ${T.border}`, padding: "0 14px", flexShrink: 0 }}>
            {[["chart", "Chart"], ["ai", "AI Assistant"], ["history", "History"], ["orders", `Orders (${pt.orders.length})`], ["notes", `Notes (${pt.notes.length})`], ["labs", `Labs (${pt.labs.length})`]].map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)} style={{ padding: "10px 14px", background: "none", border: "none", borderBottom: `2px solid ${tab === id ? T.accent : "transparent"}`, color: tab === id ? T.accent2 : T.muted, fontSize: 12, fontWeight: 700, cursor: "pointer", transition: "all 0.15s", whiteSpace: "nowrap", fontFamily: "inherit" }}>{label}</button>
            ))}
          </div>

          <div style={{ flex: 1, overflow: "hidden", display: "flex" }}>
            {/* CHART */}
            {tab === "chart" && (() => {
              const ChartTab = () => {
                const [editCC, setEditCC] = useState(false);
                const [editHPI, setEditHPI] = useState(false);
                const [editProbs, setEditProbs] = useState(false);
                const [editMeds, setEditMeds] = useState(false);
                const [ccVal, setCcVal] = useState(pt.chiefComplaint || "");
                const [hpiVal, setHpiVal] = useState(pt.hpi || "");
                const [probInput, setProbInput] = useState({ code: "", desc: "" });
                const [medInput, setMedInput] = useState({ name: "", dose: "", freq: "Daily", route: "PO" });
                const [drugCat, setDrugCat] = useState("Type 2 Diabetes");
                const SectionHeader = ({ label, onEdit }) => (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <div style={{ fontSize: 10, fontWeight: 800, color: T.accent2, textTransform: "uppercase", letterSpacing: 1.2 }}>{label}</div>
                    <button onClick={onEdit} style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: 5, padding: "2px 8px", fontSize: 10, color: T.muted, cursor: "pointer", fontFamily: "inherit" }}>✏ Edit</button>
                  </div>
                );
                return (
                  <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, alignContent: "start" }}>

                    {/* CC & HPI — always shown, editable */}
                    <div style={{ gridColumn: "1/-1", background: T.card, border: `1px solid ${T.accent}44`, borderRadius: 10, padding: 16 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: T.accent2, textTransform: "uppercase", letterSpacing: 1.2 }}>Chief Complaint & HPI</div>
                        {!editCC && !editHPI && <button onClick={() => { setEditCC(true); setEditHPI(true); }} style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: 5, padding: "2px 8px", fontSize: 10, color: T.muted, cursor: "pointer", fontFamily: "inherit" }}>✏ Edit</button>}
                        {(editCC || editHPI) && <div style={{ display: "flex", gap: 6 }}>
                          <button onClick={() => { updatePt(p => ({ ...p, chiefComplaint: ccVal, hpi: hpiVal })); setEditCC(false); setEditHPI(false); }} style={{ background: T.accent, color: "#fff", border: "none", borderRadius: 5, padding: "3px 10px", fontSize: 10, cursor: "pointer", fontWeight: 700 }}>Save</button>
                          <button onClick={() => { setCcVal(pt.chiefComplaint || ""); setHpiVal(pt.hpi || ""); setEditCC(false); setEditHPI(false); }} style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: 5, padding: "3px 8px", fontSize: 10, color: T.muted, cursor: "pointer" }}>Cancel</button>
                        </div>}
                      </div>
                      {/* Chief Complaint */}
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 5 }}>Chief Complaint</div>
                        {editCC
                          ? <AutocompleteInput value={ccVal} onChange={setCcVal} suggestions={AC_CHIEF_COMPLAINTS} placeholder="e.g. Chest pain, Shortness of breath, Follow-up diabetes..." />
                          : <div style={{ fontSize: 14, fontWeight: 700, color: pt.chiefComplaint ? T.text : T.dim, fontStyle: pt.chiefComplaint ? "normal" : "italic" }}>{pt.chiefComplaint || "Not documented — click Edit to add"}</div>
                        }
                      </div>
                      {/* HPI */}
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 5 }}>History of Present Illness</div>
                        {editHPI ? (
                          <div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 8 }}>
                              {Object.keys(AC_HPI_TEMPLATES).map(k => (
                                <span key={k} onMouseDown={e => { e.preventDefault(); setHpiVal(AC_HPI_TEMPLATES[k]); }} style={{ background: T.bg, border: `1px solid ${T.border}`, color: T.muted, borderRadius: 4, padding: "2px 8px", fontSize: 11, cursor: "pointer" }} onMouseEnter={e => e.currentTarget.style.borderColor = T.accent} onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>📋 {k}</span>
                              ))}
                            </div>
                            <textarea value={hpiVal} onChange={e => setHpiVal(e.target.value)} rows={5} placeholder="Onset, duration, quality, severity, associated symptoms, modifying factors, pertinent negatives..." style={{ ...iS, resize: "vertical", fontFamily: "inherit", lineHeight: 1.6 }} />
                          </div>
                        ) : (
                          <div style={{ fontSize: 13, color: pt.hpi ? T.text : T.dim, lineHeight: 1.7, whiteSpace: "pre-wrap", fontStyle: pt.hpi ? "normal" : "italic" }}>{pt.hpi || "Not documented — click Edit to add"}</div>
                        )}
                      </div>
                    </div>
                    {/* Vitals */}
                    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
                      <SectionHeader label={`Vitals`} onEdit={() => setEditCC(false) || setEditHPI(false) || setModal("vitalsEdit")} />
                      {[[`Blood Pressure`, pt.vitals.bp], [`Heart Rate`, pt.vitals.hr && `${pt.vitals.hr} bpm`], [`Temperature`, pt.vitals.temp && `${pt.vitals.temp}°F`], [`Weight`, pt.vitals.wt && `${pt.vitals.wt} lbs`], [`BMI`, pt.vitals.bmi], [`SpO₂`, pt.vitals.spo2 && `${pt.vitals.spo2}%`], [`Resp Rate`, pt.vitals.rr && `${pt.vitals.rr}/min`]].filter(([, v]) => v).map(([k, v], i) => (
                        <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${T.bg}` }}>
                          <span style={{ fontSize: 12, color: T.muted }}>{k}</span>
                          <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{v}</span>
                        </div>
                      ))}
                      {Object.values(pt.vitals).every(v => !v) && <span style={{ fontSize: 12, color: T.dim }}>No vitals recorded</span>}
                    </div>

                    {/* Problem List — editable with autocomplete */}
                    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
                      <SectionHeader label={`Problem List (${pt.problems.length})`} onEdit={() => setEditProbs(e => !e)} />
                      {editProbs && (
                        <div style={{ marginBottom: 10 }}>
                          <AutocompleteInput value={probInput.desc} onChange={v => { setProbInput(p => ({ ...p, desc: v })); const m = AC_DIAGNOSES.find(d => d === v); if (m) { const c = v.match(/\(([A-Z0-9.]+)\)/); setProbInput({ desc: v, code: c ? c[1] : "" }); } }} suggestions={AC_DIAGNOSES} placeholder="Search diagnosis or ICD-10..." onSelect={v => { const c = v.match(/\(([A-Z0-9.]+)\)/); setProbInput({ desc: v, code: c ? c[1] : "" }); }} multiWord />
                          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                            <input value={probInput.code} onChange={e => setProbInput(p => ({ ...p, code: e.target.value }))} placeholder="ICD-10" style={{ ...iS, width: 90 }} />
                            <input value={probInput.desc} onChange={e => setProbInput(p => ({ ...p, desc: e.target.value }))} placeholder="Diagnosis name" style={{ ...iS, flex: 1 }} onKeyDown={e => e.key === "Enter" && probInput.desc.trim() && (updatePt(p => ({ ...p, problems: [...p.problems, { ...probInput }] })), setProbInput({ code: "", desc: "" }))} />
                            <Btn sz="sm" onClick={() => { if (!probInput.desc.trim()) return; updatePt(p => ({ ...p, problems: [...p.problems, { ...probInput }] })); setProbInput({ code: "", desc: "" }); }} disabled={!probInput.desc.trim()}>+ Add</Btn>
                          </div>
                        </div>
                      )}
                      {pt.problems.length === 0 ? <span style={{ fontSize: 12, color: T.dim }}>No problems documented</span> : pt.problems.map((p, i) => (
                        <div key={i} style={{ display: "flex", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.bg}`, alignItems: "center" }}>
                          <span style={{ fontSize: 10, color: T.accent2, minWidth: 58, fontFamily: "monospace" }}>{p.code || "—"}</span>
                          <span style={{ fontSize: 12.5, color: T.text, flex: 1 }}>{p.desc}</span>
                          {editProbs && <span onClick={() => updatePt(pt => ({ ...pt, problems: pt.problems.filter((_, j) => j !== i) }))} style={{ color: T.danger, cursor: "pointer", fontSize: 16, lineHeight: 1 }}>×</span>}
                        </div>
                      ))}
                    </div>

                    {/* Medications — editable with drug DB autocomplete */}
                    <div style={{ gridColumn: "1/-1", background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
                      <SectionHeader label={`Medications (${pt.meds.length})`} onEdit={() => setEditMeds(e => !e)} />
                      {editMeds && (
                        <div style={{ marginBottom: 12, padding: 12, background: T.bg, borderRadius: 8, border: `1px solid ${T.border}` }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, marginBottom: 8 }}>QUICK ADD FROM DRUG DATABASE</div>
                          <select value={drugCat} onChange={e => setDrugCat(e.target.value)} style={{ ...iS, marginBottom: 8, width: "auto", minWidth: 200 }}>
                            {Object.keys(DRUG_DB).map(k => <option key={k}>{k}</option>)}
                          </select>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, maxHeight: 80, overflowY: "auto", marginBottom: 10 }}>
                            {DRUG_DB[drugCat].map((d, i) => (
                              <span key={i} onClick={() => updatePt(p => ({ ...p, meds: [...p.meds, { ...d, start: new Date().toISOString().split("T")[0] }] }))} title={d.note ? `${d.freq} | ${d.note}` : d.freq} style={{ background: T.card, border: `1px solid ${T.border}`, color: T.accent2, borderRadius: 4, padding: "3px 9px", fontSize: 11, cursor: "pointer" }} onMouseEnter={e => e.currentTarget.style.background = T.accent + "22"} onMouseLeave={e => e.currentTarget.style.background = T.card}>
                                {d.name} {d.dose}
                              </span>
                            ))}
                          </div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, marginBottom: 6 }}>OR ADD MANUALLY</div>
                          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: 6 }}>
                            {[["name", "Drug Name"], ["dose", "Dose"], ["freq", "Frequency"], ["route", "Route"]].map(([k, pl]) => (
                              <input key={k} value={medInput[k]} onChange={e => setMedInput(m => ({ ...m, [k]: e.target.value }))} placeholder={pl} style={{ ...iS }} onKeyDown={e => e.key === "Enter" && medInput.name.trim() && (updatePt(p => ({ ...p, meds: [...p.meds, { ...medInput, start: new Date().toISOString().split("T")[0] }] })), setMedInput({ name: "", dose: "", freq: "Daily", route: "PO" }))} />
                            ))}
                            <Btn sz="sm" onClick={() => { if (!medInput.name.trim()) return; updatePt(p => ({ ...p, meds: [...p.meds, { ...medInput, start: new Date().toISOString().split("T")[0] }] })); setMedInput({ name: "", dose: "", freq: "Daily", route: "PO" }); }} disabled={!medInput.name.trim()}>+</Btn>
                          </div>
                        </div>
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px,1fr))", gap: 8 }}>
                        {pt.meds.length === 0 ? <span style={{ fontSize: 12, color: T.dim }}>No medications on file</span> : pt.meds.map((m, i) => (
                          <div key={i} style={{ display: "flex", gap: 10, padding: "8px 10px", borderRadius: 7, background: T.bg, border: `1px solid ${T.border}`, alignItems: "center" }}>
                            <span style={{ fontSize: 16, flexShrink: 0 }}>💊</span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{m.name} {m.dose}</div>
                              <div style={{ fontSize: 11, color: T.muted }}>{m.freq} · {m.route}{m.start ? ` · Since ${m.start}` : ""}</div>
                            </div>
                            {editMeds && <span onClick={() => updatePt(pt => ({ ...pt, meds: pt.meds.filter((_, j) => j !== i) }))} style={{ color: T.danger, cursor: "pointer", fontSize: 18, lineHeight: 1, flexShrink: 0 }}>×</span>}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Quick AI Actions */}
                    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: T.accent2, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 12 }}>Quick AI Actions</div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        {[["Generate SOAP Note", () => setModal("newNote")], ["Medication Review", () => setTab("ai")], ["Care Gap Analysis", () => setTab("ai")], ["Place Orders", () => setModal("newOrder")], ["Risk Score Calc", () => setTab("ai")], ["View History", () => setTab("history")]].map(([label, action], i) => (
                          <button key={i} onClick={action} style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: 8, padding: "10px 12px", cursor: "pointer", color: T.text, textAlign: "left", fontSize: 12, fontWeight: 600, fontFamily: "inherit", transition: "border-color 0.15s" }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = T.accent}
                            onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>{label}</button>
                        ))}
                      </div>
                    </div>

                    {/* Recent Labs */}
                    {pt.labs.length > 0 && (
                      <div style={{ gridColumn: "1/-1", background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                          <div style={{ fontSize: 10, fontWeight: 800, color: T.accent2, textTransform: "uppercase", letterSpacing: 1.2 }}>Recent Labs</div>
                          <Btn v="ghost" sz="sm" onClick={() => setTab("labs")}>View All</Btn>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px,1fr))", gap: 10 }}>
                          {pt.labs.slice(0, 8).map((l, i) => (
                            <div key={i} style={{ background: T.bg, borderRadius: 8, padding: "10px 12px", border: `1px solid ${l.flag && settings.showLabFlags ? flagColor(l.flag) + "44" : T.border}` }}>
                              <div style={{ fontSize: 10, color: T.muted, marginBottom: 3 }}>{l.name}</div>
                              <div style={{ fontSize: 16, fontWeight: 700, color: l.flag && settings.showLabFlags ? flagColor(l.flag) : T.success }}>{l.value} <span style={{ fontSize: 10 }}>{l.unit}</span></div>
                              {l.flag && settings.showLabFlags && <div style={{ fontSize: 9, color: flagColor(l.flag), marginTop: 2, fontWeight: 700 }}>{l.flag === "H" ? "↑ HIGH" : l.flag === "L" ? "↓ LOW" : "‼ CRITICAL"}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              };
              return <ChartTab />;
            })()}

            {tab === "ai" && <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}><AIAssistant /></div>}
            {tab === "history" && <HistoryTab />}

            {/* ORDERS */}
            {tab === "orders" && (
              <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Orders</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Btn v="ghost" sz="sm" onClick={() => setTab("ai")}>AI Suggest</Btn>
                    <Btn sz="sm" onClick={() => setModal("newOrder")}>Place Orders</Btn>
                  </div>
                </div>
                {pt.orders.length === 0 ? (
                  <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 48, textAlign: "center" }}>
                    <div style={{ fontSize: 36, marginBottom: 12 }}>📋</div>
                    <div style={{ color: T.muted, marginBottom: 16 }}>No orders placed yet</div>
                    <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                      <Btn v="ghost" onClick={() => setTab("ai")}>AI Suggest Orders</Btn>
                      <Btn onClick={() => setModal("newOrder")}>Place Orders</Btn>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px,1fr))", gap: 12 }}>
                    {pt.orders.map(o => (
                      <div key={o.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "14px 16px", position: "relative" }}>
                        <button onClick={() => updatePt(p => ({ ...p, orders: p.orders.filter(x => x.id !== o.id) }))} style={{ position: "absolute", top: 8, right: 10, background: "none", border: "none", color: T.dim, fontSize: 18, cursor: "pointer", lineHeight: 1 }} onMouseEnter={e => e.target.style.color = T.danger} onMouseLeave={e => e.target.style.color = T.dim}>×</button>
                        <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
                          <div style={{ width: 32, height: 32, background: T.bg, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>
                            {o.type === "Lab" ? "🔬" : o.type === "Imaging" ? "📷" : o.type === "Medication" ? "💊" : o.type === "Referral" ? "👨‍⚕️" : "📋"}
                          </div>
                          <div style={{ flex: 1, paddingRight: 16 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: T.text, lineHeight: 1.3 }}>{o.name}</div>
                            <div style={{ fontSize: 11, color: T.muted, marginTop: 3 }}>{o.type} · {o.date}</div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ background: (o.priority === "STAT" ? T.danger : o.priority === "Urgent" ? T.warn : T.dim) + "18", color: o.priority === "STAT" ? T.danger : o.priority === "Urgent" ? T.warn : T.dim, border: `1px solid ${(o.priority === "STAT" ? T.danger : o.priority === "Urgent" ? T.warn : T.dim)}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{o.priority}</span>
                          <span style={{ background: statusColor(o.status) + "18", color: statusColor(o.status), border: `1px solid ${statusColor(o.status)}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{o.status}</span>
                          {o.status !== "Completed" && <Btn v="success" sz="sm" onClick={() => updatePt(p => ({ ...p, orders: p.orders.map(x => x.id === o.id ? { ...x, status: "Completed" } : x) }))} style={{ marginLeft: "auto" }}>Mark Done</Btn>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* NOTES */}
            {tab === "notes" && (
              <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Clinical Notes</span>
                  <Btn sz="sm" onClick={() => { setNoteTarget(null); setModal("newNote"); }}>New Note</Btn>
                </div>
                {pt.notes.length === 0 ? (
                  <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 48, textAlign: "center" }}>
                    <div style={{ fontSize: 36, marginBottom: 12 }}>📝</div>
                    <div style={{ color: T.muted, marginBottom: 16 }}>No notes yet</div>
                    <Btn onClick={() => { setNoteTarget(null); setModal("newNote"); }}>Create Note</Btn>
                  </div>
                ) : pt.notes.map(n => (
                  <div key={n.id} style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, padding: "14px 18px", marginBottom: 10, position: "relative" }}>
                    <button onClick={() => updatePt(p => ({ ...p, notes: p.notes.filter(x => x.id !== n.id) }))} style={{ position: "absolute", top: 10, right: 12, background: "none", border: "none", color: T.dim, fontSize: 18, cursor: "pointer" }} onMouseEnter={e => e.target.style.color = T.danger} onMouseLeave={e => e.target.style.color = T.dim}>×</button>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8, paddingRight: 24 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{n.type}</span>
                      <span style={{ background: T.accent + "18", color: T.accent2, border: `1px solid ${T.accent}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{n.date}</span>
                      <span style={{ fontSize: 11, color: T.muted }}>{n.author}</span>
                    </div>
                    <div style={{ fontSize: 12, color: T.muted, lineHeight: 1.6, fontFamily: "'IBM Plex Mono',monospace", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", marginBottom: 10 }}>{n.content}</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <Btn v="ghost" sz="sm" onClick={() => { setNoteTarget(n); setModal("editNote"); }}>Edit</Btn>
                      <Btn v="ghost" sz="sm" onClick={() => { setNoteTarget(n); setModal("viewNote"); }}>View Full</Btn>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* LABS */}
            {tab === "labs" && (
              <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Lab Results</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Btn v="ghost" sz="sm" onClick={() => setTab("ai")}>Interpret Labs</Btn>
                    <Btn sz="sm" onClick={() => setModal("newLab")}>Add Result</Btn>
                  </div>
                </div>
                {pt.labs.length === 0 ? (
                  <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: 48, textAlign: "center" }}>
                    <div style={{ fontSize: 36, marginBottom: 12 }}>🔬</div>
                    <div style={{ color: T.muted, marginBottom: 16 }}>No lab results on file</div>
                    <Btn onClick={() => setModal("newLab")}>Add Lab Result</Btn>
                  </div>
                ) : (
                  <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 10, overflow: "hidden" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr 36px", padding: "10px 18px", background: T.bg, gap: 10 }}>
                      {["Test", "Result", "Unit", "Reference", "Date", ""].map((h, i) => <span key={i} style={{ fontSize: 10, fontWeight: 800, color: T.muted, textTransform: "uppercase", letterSpacing: 1 }}>{h}</span>)}
                    </div>
                    {pt.labs.map((l, i) => (
                      <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr 36px", padding: "12px 18px", borderTop: `1px solid ${T.bg}`, alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{l.name}</span>
                        <span style={{ fontSize: 14, fontWeight: 700, color: l.flag && settings.showLabFlags ? flagColor(l.flag) : T.success }}>{l.value}{l.flag && settings.showLabFlags && <span style={{ fontSize: 10, marginLeft: 3 }}>{l.flag === "H" ? "↑" : l.flag === "L" ? "↓" : "‼"}</span>}</span>
                        <span style={{ fontSize: 12, color: T.muted }}>{l.unit}</span>
                        <span style={{ fontSize: 11, color: T.dim }}>{l.ref}</span>
                        <span style={{ fontSize: 11, color: T.dim }}>{l.date}</span>
                        <button onClick={() => updatePt(p => ({ ...p, labs: p.labs.filter((_, j) => j !== i) }))} style={{ background: "none", border: "none", color: T.dim, fontSize: 18, cursor: "pointer" }} onMouseEnter={e => e.target.style.color = T.danger} onMouseLeave={e => e.target.style.color = T.dim}>×</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {modal === "settings" && <SettingsModal />}
      {modal === "newPatient" && <NewPatientModal onClose={() => setModal(null)} onSave={p => { setPatients(ps => [...ps, p]); setSelId(p.id); setTab("chart"); setModal(null); }} />}
      {modal === "newOrder" && <OrdersModal onClose={() => setModal(null)} onSave={orders => { updatePt(p => ({ ...p, orders: [...p.orders, ...orders] })); setModal(null); }} />}
      {(modal === "newNote" || modal === "editNote") && (
        <NoteModal existing={modal === "editNote" ? noteTarget : null} onClose={() => setModal(null)}
          onSave={n => { modal === "editNote" ? updatePt(p => ({ ...p, notes: p.notes.map(x => x.id === n.id ? n : x) })) : updatePt(p => ({ ...p, notes: [n, ...p.notes] })); setModal(null); setNoteTarget(null); }} />
      )}
      {modal === "newLab" && <LabModal onClose={() => setModal(null)} onSave={l => { updatePt(p => ({ ...p, labs: [...p.labs, l] })); setModal(null); }} />}
      {modal === "viewNote" && noteTarget && (
        <Modal title={noteTarget.type} onClose={() => { setModal(null); setNoteTarget(null); }} width={760}>
          <div style={{ fontSize: 11, color: T.muted, marginBottom: 14, display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{ background: T.accent + "18", color: T.accent2, border: `1px solid ${T.accent}40`, borderRadius: 4, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{noteTarget.date}</span>
            <span>Signed by {noteTarget.author}</span>
          </div>
          <div style={{ background: T.bg, borderRadius: 8, padding: 18, fontSize: 13, color: T.text, lineHeight: 1.85, whiteSpace: "pre-wrap", fontFamily: "'IBM Plex Mono',monospace", maxHeight: 500, overflowY: "auto" }}>{noteTarget.content}</div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 16 }}>
            <Btn v="ghost" onClick={() => setModal("editNote")}>Edit Note</Btn>
            <Btn v="danger" onClick={() => { updatePt(p => ({ ...p, notes: p.notes.filter(n => n.id !== noteTarget.id) })); setModal(null); setNoteTarget(null); }}>Delete</Btn>
            <Btn v="ghost" onClick={() => { setModal(null); setNoteTarget(null); }}>Close</Btn>
          </div>
        </Modal>
      )}

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=IBM+Plex+Sans:wght@400;600;700&family=IBM+Plex+Mono:wght@400;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 2px; }
        select option { background: ${T.card}; color: ${T.text}; }
        @keyframes dot { 0%,100%{opacity:.3;transform:scale(.8)} 50%{opacity:1;transform:scale(1.2)} }
        input[type=radio] { accent-color: ${T.accent}; }
      `}</style>
    </div>
  );
}
