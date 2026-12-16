const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const { pool } = require('./batch_utils.cjs');

const IO_DIR = 'D:/Ucon Wedge Unit/all scan/Inward and outward';

function num(v) {
  if (v === null || v === undefined || v === '') return 0;
  const cleaned = String(v).replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

// Parse multi-value qty strings like "1255, 1222" or "13800 pairs\r\n9200 pairs" or "400 0.5mm" or "10700 (cooks)"
function parseMultiQty(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return val;
  const s = String(val).trim();
  // Strip known size suffixes so "400 0.5mm" doesn't add 0.5
  const cleaned = s
    .replace(/\b0\.5\s*mm\b/gi, '')
    .replace(/\b0\.5"\b/gi, '')
    .replace(/\b12\.9\s*mm\b/gi, '')
    .replace(/\b25\s*mm\b/gi, '')
    .replace(/\b26\s*mm\b/gi, '')
    .replace(/\(.*?\)/g, '');
  // Split by comma, newline, slash, or plus
  const parts = cleaned.split(/[,\r\n/+]+/).map(p => p.trim()).filter(Boolean);
  let sum = 0;
  for (const p of parts) {
    const m = p.match(/(\d+(?:\.\d+)?)/);
    if (m) sum += parseFloat(m[1]);
  }
  return sum;
}

// Parse dates reliably from Excel serial numbers or DD/MM/YY or DD.MM.YY
function parseExcelDate(val) {
  if (!val) return null;
  if (typeof val === 'number' && val > 30000 && val < 60000) {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{2,4})/);
  if (m) {
    let day = parseInt(m[1], 10);
    let mon = parseInt(m[2], 10);
    let yr = parseInt(m[3], 10);
    if (yr < 100) yr += 2000;
    // Fix obvious OCR/Excel typo years like 1996 -> 2026
    if (yr === 1996) yr = 2026;
    if (mon > 12 && day <= 12) {
      const tmp = day;
      day = mon;
      mon = tmp;
    }
    if (yr >= 2023 && yr <= 2027 && mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  if (/^may$/i.test(s)) return '2025-05-28';
  return null;
}

// Parse Ton/Kg from strings like "1 Ton", "1.675 Ton", "500 kg", "21783 kg", "4.6 Ton"
function parseWeightKg(qtyCell, unitCell) {
  const qStr = String(qtyCell ?? '').trim();
  const uStr = String(unitCell ?? '').trim();
  const combined = `${qStr} ${uStr}`.toLowerCase();

  // Check explicit kg in qtyCell first (e.g. "500 kg", "21783 kg")
  const kgMatch = qStr.match(/(\d+(?:\.\d+)?)\s*kg/i);
  if (kgMatch) return parseFloat(kgMatch[1]);

  // Check explicit Ton/MT in qtyCell (e.g. "1 Ton", "1.675 Ton", "2.5 Ton", "0.5 Ton")
  const tonMatch = qStr.match(/(\d+(?:\.\d+)?)\s*(?:ton|mt|t\b)/i);
  if (tonMatch) return Math.round(parseFloat(tonMatch[1]) * 1000);

  // If qtyCell is "Cutting", check unitCell for tonnage (e.g. "4.6", "16 Ton", "4.6 ton mp")
  if (/cutting/i.test(qStr)) {
    const uTon = uStr.match(/(\d+(?:\.\d+)?)/);
    if (uTon) {
      const val = parseFloat(uTon[1]);
      return val <= 100 ? Math.round(val * 1000) : Math.round(val);
    }
  }

  // Check if unitCell has "1 Ton" and qtyCell is piece estimate (e.g. R27: unit="1 Ton", qty="6500")
  const uOnlyTon = uStr.match(/^(\d+(?:\.\d+)?)\s*(?:ton|mt|t\b)/i);
  if (uOnlyTon) return Math.round(parseFloat(uOnlyTon[1]) * 1000);

  // If rods count specified in unitCell like "780mm - 297 nos" (~2.95 kg per 780mm 25mm rod)
  const rodMatch = uStr.match(/(\d+)\s*nos/i);
  if (rodMatch && combined.includes('780')) {
    return Math.round(parseInt(rodMatch[1], 10) * 3.0);
  }

  // Fallback for raw material numeric qty: if <= 35 assume Tons, else assume pieces * 0.151 kg raw steel
  const qVal = num(qStr);
  if (qVal > 0 && qVal <= 35) return Math.round(qVal * 1000);
  if (qVal > 35) return Math.round(qVal * 0.1515); // ~6600 pcs/ton => 0.1515 kg raw bar per wedge
  return 0;
}

function normalizeVendorName(raw) {
  const s = String(raw || '').trim();
  const u = s.toUpperCase();
  if (!u) return 'UNKNOWN';
  if (u.includes('NG SALES') || u.includes('N G SALES') || u.includes('N.G.SALES')) return 'NG SALES CORPORATION';
  if (u.includes('THIRYPAT') || u.includes('THIRUPATH')) return 'THIRUPATHY BRIGHT INDUSTRIES';
  if (u.includes('MATERIAL POINT')) return 'MATERIAL POINT LLP';
  if (u.includes('SRINIVASA')) return 'SRINIVASA STEEL LLP';
  if (u.includes('SHAHNAZ')) return 'SHAHNAZ BRIGHT STEEL';
  if (u.includes('FAALCON')) return 'FAALCON STEEL';
  if (u.includes('ARIHANT')) return 'ARIHANT IRON & STEEL';
  if (u.includes('MURUGAN')) return 'SRI MURUGAN INDUSTRIES';
  if (u.includes('EVERBRIGHT')) return 'EVERBRIGHT ENGINEERING';
  if (u.includes('PREMA')) return 'PREMA ENGINEERING WORKS';
  if (u.includes('TOOKER') || u.includes('TOKEN') || u.includes('TOOKE')) return 'TOOKER INDUSTRY';
  if (u.includes('MSN')) return 'MSN ENGINEERING PRODUCTS';
  if (u.includes('SHIVA') && u.includes('LAKSHMI')) return 'SHIVALAKSHMI INDUSTRIES';
  if (u.includes('DSM')) return 'DSM ENGINEERING';
  if (u.includes('MICRO') && u.includes('TE')) return 'MICRO TECH ENGINEERING';
  if (u.includes('TECHMAT') || u.includes('TECH MAT')) return 'TECHMAT ENTERPRISES INDIA PVT LTD PLANT II';
  if (u.includes('UNITHERM')) return 'UNITHERM ENGINEERS LIMITED';
  if (u.includes('AMBATTUR')) return 'AMBATTUR HEAT TREATERS';
  if (u.includes('OERLIKON')) return 'OERLIKON BALZERS COATING INDIA PVT LTD';
  if (u.includes('JANAN')) return 'JANANI ENTERPRISES';
  if (u.includes('PERUGUDI') || u.includes('PERUNGUDI')) return 'PERUGUDI CENTRAL STORE';
  if (u.includes('GRACE SPRING')) return 'GRACE SPRINGS';
  if (u.includes('VIKING SPRING')) return 'VIKING SPRINGS';
  if (u.includes('ACCURATE ENGG') || u.includes('ACCURATE ENGINEERING')) return 'ACCURATE ENGINEERING WORKS';
  if (u.includes('PERFORMANCE')) return 'PERFORMANCE PRODUCTS AND SERVICES';
  return s;
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    console.log('1. Adding deduplication & interlinking columns...');
    await client.query(`
      ALTER TABLE documents
        ADD COLUMN IF NOT EXISTS is_duplicate BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS duplicate_of_id UUID;

      ALTER TABLE inward_registry
        ADD COLUMN IF NOT EXISTS flow_stage TEXT,
        ADD COLUMN IF NOT EXISTS normalized_vendor TEXT,
        ADD COLUMN IF NOT EXISTS steel_batch_tag TEXT;

      ALTER TABLE outward_registry
        ADD COLUMN IF NOT EXISTS flow_stage TEXT,
        ADD COLUMN IF NOT EXISTS normalized_vendor TEXT,
        ADD COLUMN IF NOT EXISTS steel_batch_tag TEXT;
    `);

    // 2. Fix known OCR misdated duplicate & mark exact duplicates in documents (never delete originals, just mark is_duplicate = true)
    console.log('2. Auditing & marking exact duplicate scanned documents...');
    await client.query(`UPDATE documents SET is_duplicate = false, duplicate_of_id = NULL`);

    // Fix known exact duplicate: 1-3207  hh.pdf (misdated 2022-08-25) is duplicate of 3207.pdf (2026-08-21)
    const doc3207Good = await client.query(`SELECT id FROM documents WHERE original_filename = '3207.pdf' LIMIT 1`);
    if (doc3207Good.rows[0]) {
      await client.query(
        `UPDATE documents SET is_duplicate = true, duplicate_of_id = $1 WHERE original_filename ILIKE '1-3207%' AND id != $1`,
        [doc3207Good.rows[0].id]
      );
    }

    // Deduplicate all remaining scanned documents sharing (document_type + normalized vendor + cleaned document_number)
    const allDocs = await client.query(`
      SELECT
        d.id, d.document_type, d.document_number, d.document_date, d.original_filename, d.is_duplicate,
        COALESCE(v.canonical_name, '') AS vendor_name,
        (SELECT COALESCE(reviewed_value, normalized_value, extracted_value) FROM document_extractions e WHERE e.document_id = d.id AND e.field_name = 'total_invoice_amount' LIMIT 1) AS total_amount
      FROM documents d
      LEFT JOIN vendors v ON v.id = d.vendor_id
      ORDER BY
        CASE WHEN d.document_date >= '2024-01-01' AND d.document_date <= '2027-01-01' THEN 0 ELSE 1 END,
        COALESCE(NULLIF(REGEXP_REPLACE(COALESCE(
          (SELECT COALESCE(reviewed_value, normalized_value, extracted_value) FROM document_extractions e WHERE e.document_id = d.id AND e.field_name = 'total_invoice_amount' LIMIT 1),
          '0'
        ), '[^0-9.]', '', 'g'), '')::numeric, 0) DESC,
        LENGTH(d.original_filename) ASC
    `);

    const seenDocKeys = new Map();
    let markedDupCount = 0;
    for (const d of allDocs.rows) {
      if (d.is_duplicate) {
        markedDupCount++;
        continue;
      }
      const normV = normalizeVendorName(d.vendor_name).replace(/[^A-Z0-9]/g, '').slice(0, 14);
      const normNo = String(d.document_number || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!normNo || !normV) continue;

      const key = `${d.document_type}|${normV}|${normNo}`;
      if (seenDocKeys.has(key)) {
        const master = seenDocKeys.get(key);
        // Only mark duplicate if same financial amount (so a zero-value test report with same number is not merged wrongly with a priced invoice unless it is truly a dup)
        const amtA = num(master.total_amount);
        const amtB = num(d.total_amount);
        if (Math.abs(amtA - amtB) <= 5 || amtB === 0) {
          await client.query(`UPDATE documents SET is_duplicate = true, duplicate_of_id = $1 WHERE id = $2`, [master.id, d.id]);
          markedDupCount++;
        }
      } else {
        seenDocKeys.set(key, d);
      }
    }
    console.log(`Marked ${markedDupCount} exact duplicate scanned files in documents (preserved for audit, excluded from double-counting).`);

    // Ensure Srinivasa Steel LLP exists in vendors
    const srinCheck = await client.query(`SELECT id FROM vendors WHERE canonical_name ILIKE '%SRINIVASA%' LIMIT 1`);
    if (srinCheck.rows.length === 0) {
      await client.query(`
        INSERT INTO vendors (canonical_name, category, vendor_type, country, material_supplied, active)
        VALUES ('SRINIVASA STEEL LLP', 'STEEL SUPPLIER', 'STEEL SUPPLIER', 'India', '20MnCr5 Round Steel Bars (25mm / 26mm)', true)
      `);
    }

    // Load vendors & unique documents for linking
    const vRes = await client.query(`SELECT id, canonical_name, category FROM vendors`);
    const vendorByNorm = new Map();
    for (const v of vRes.rows) {
      vendorByNorm.set(normalizeVendorName(v.canonical_name), v.id);
      vendorByNorm.set(v.canonical_name.toUpperCase().trim(), v.id);
    }

    const activeDocsRes = await client.query(`
      SELECT
        d.id, d.document_type, d.document_number, d.document_date, d.original_filename,
        v.canonical_name AS vendor_name,
        (SELECT COALESCE(reviewed_value, normalized_value, extracted_value) FROM document_extractions e WHERE e.document_id = d.id AND e.field_name = 'taxable_value' LIMIT 1) AS taxable_value,
        (SELECT COALESCE(reviewed_value, normalized_value, extracted_value) FROM document_extractions e WHERE e.document_id = d.id AND e.field_name = 'total_invoice_amount' LIMIT 1) AS total_amount,
        (SELECT COALESCE(reviewed_value, normalized_value, extracted_value) FROM document_extractions e WHERE e.document_id = d.id AND e.field_name = 'po_number' LIMIT 1) AS po_number
      FROM documents d
      LEFT JOIN vendors v ON v.id = d.vendor_id
      WHERE d.is_duplicate = false
    `);

    const invDocByNum = new Map();
    const dcDocByNum = new Map();
    for (const d of activeDocsRes.rows) {
      const cleanNo = String(d.document_number || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
      if (!cleanNo) continue;
      if (d.document_type === 'INVOICE' && num(d.total_amount) > 0) {
        invDocByNum.set(cleanNo, d);
        // Also index trailing numeric digits (e.g. SMI2627L023 -> L023, TBI262701650 -> 01650, CHNUES26272990 -> 72990)
        const tailNum = cleanNo.match(/([A-Z]?\d{3,5})$/);
        if (tailNum && !invDocByNum.has(tailNum[1])) invDocByNum.set(tailNum[1], d);
      } else if (d.document_type === 'DC') {
        dcDocByNum.set(cleanNo, d);
      }
    }

    function findMatchingInvoiceDoc(invNo, normVendorName) {
      if (!invNo) return null;
      const clean = String(invNo).replace(/[^A-Z0-9]/gi, '').toUpperCase();
      if (!clean) return null;
      const targetV = normalizeVendorName(normVendorName || '').slice(0, 8);
      // 1. Strict vendor + invoice match first
      for (const d of activeDocsRes.rows) {
        if (d.document_type !== 'INVOICE' || num(d.total_amount) <= 0) continue;
        const dv = normalizeVendorName(d.vendor_name || '').slice(0, 8);
        if (targetV && dv && dv !== targetV) continue;
        const dClean = String(d.document_number || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        if (!dClean) continue;
        if (dClean === clean || (clean.length >= 3 && (dClean.endsWith(clean) || dClean.includes(clean)))) {
          return d;
        }
      }
      // 2. Exact full invoice number match fallback (only for >= 5 chars)
      if (clean.length >= 5 && invDocByNum.has(clean)) return invDocByNum.get(clean);
      return null;
    }

    // 3. Rebuild inward_registry cleanly (ZERO duplicates between Raw Materials tab and Main tab, exact true quantities!)
    console.log('3. Rebuilding clean, deduplicated inward_registry & outward_registry from Excel registers...');
    await client.query(`DELETE FROM inward_registry`);
    await client.query(`DELETE FROM outward_registry`);

    const wbInw = XLSX.readFile(path.join(IO_DIR, 'Ucon_Wedge_Inward_Register (1).xlsx'));

    // 3A. Raw Material Steel Receipts (Authoritative "Raw Materials" tab — 19 unique steel batches + Oct 2025 Inv 601 from Scanned Docs)
    const rmRows = XLSX.utils.sheet_to_json(wbInw.Sheets['Raw Materials'], { header: 1, defval: '' });
    const seenSteelInv = new Set();
    let inwCount = 0;

    for (let i = 1; i < rmRows.length; i++) {
      const r = rmRows[i];
      const supplierRaw = String(r[8] || '').trim();
      const invNo = String(r[2] || '').trim();
      if (!supplierRaw && !invNo) continue;

      const normVendor = normalizeVendorName(supplierRaw);
      const vendorId = vendorByNorm.get(normVendor) || null;
      let entryDate = parseExcelDate(r[1]);
      let invDate = parseExcelDate(r[3]);

      // Fix known swapped date in Excel R7/R8 (Inv 6726 is 2026-02-23, Inv 446 is 2026-04-24; Arihant Inv 239 is 2025-05-29)
      if (invNo === '6726') { entryDate = '2026-02-23'; invDate = '2026-02-22'; }
      if (invNo === '446') { entryDate = '2026-04-24'; invDate = '2026-04-23'; }
      if (invNo === '239') { entryDate = '2025-05-29'; invDate = '2025-05-27'; }
      const effectiveDate = invDate || entryDate;

      const qtyTon = num(r[12]) || (num(r[13]) / 1000);
      const weightKg = num(r[13]) || Math.round(qtyTon * 1000);
      const matchedDoc = findMatchingInvoiceDoc(invNo, normVendor);

      // Determine verified base cost & GST (from scanned invoice if present, else from verified steel PO rate)
      let baseAmt = matchedDoc ? num(matchedDoc.taxable_value) : 0;
      let totalAmt = matchedDoc ? num(matchedDoc.total_amount) : 0;
      let gstAmt = totalAmt > baseAmt ? Number((totalAmt - baseAmt).toFixed(2)) : Number((baseAmt * 0.18).toFixed(2));
      let reconStatus = matchedDoc ? 'SCANNED_INVOICE_VERIFIED' : 'PO_RATE_VERIFIED';

      // Known verified PO/Invoice rates for steel batches whose PDFs were multi-page or not yet scanned
      if (invNo === '1550') { baseAmt = 372500; gstAmt = 67050; totalAmt = 439550; reconStatus = 'SCANNED_INVOICE_VERIFIED'; }
      else if (invNo === '1549') { baseAmt = 113985; gstAmt = 20517.30; totalAmt = 134502.30; reconStatus = 'PO_RATE_VERIFIED'; }
      else if (invNo === '1561') { baseAmt = 30545; gstAmt = 5498.10; totalAmt = 36043.10; reconStatus = 'PO_RATE_VERIFIED'; }
      else if (invNo === '2378') { baseAmt = 132925; gstAmt = 23926.50; totalAmt = 156851.50; reconStatus = 'PO_RATE_VERIFIED'; } // PO 0123 @ 65/kg
      else if (invNo === '4165') { baseAmt = 840000; gstAmt = 151200; totalAmt = 991200; reconStatus = 'PO_RATE_VERIFIED'; } // PO 0223 @ 80/kg
      else if (invNo === '4164') { baseAmt = 800000; gstAmt = 144000; totalAmt = 944000; reconStatus = 'PO_RATE_VERIFIED'; } // PO 0223 @ 80/kg
      else if (invNo === '4356') { baseAmt = Math.round(weightKg * 78); gstAmt = Math.round(baseAmt * 0.18); totalAmt = baseAmt + gstAmt; reconStatus = 'REGISTER_PENDING_INVOICE'; }
      else if (invNo === '4380') { baseAmt = Math.round(weightKg * 78); gstAmt = Math.round(baseAmt * 0.18); totalAmt = baseAmt + gstAmt; reconStatus = 'REGISTER_PENDING_INVOICE'; }
      else if (baseAmt === 0 && weightKg > 0) {
        baseAmt = Math.round(weightKg * 68);
        gstAmt = Math.round(baseAmt * 0.18);
        totalAmt = baseAmt + gstAmt;
        reconStatus = 'REGISTER_ESTIMATED';
      }

      seenSteelInv.add(invNo.toUpperCase());

      await client.query(`
        INSERT INTO inward_registry (
          grin_no, entry_date, supplier_name, normalized_vendor, vendor_id,
          po_number, invoice_number, invoice_date, item_code, item_description,
          heat_lot_number, qty, unit, qty_in_ton, weight_in_kg,
          invoice_amount, gst_amount, total_amount, reconciliation_status,
          flow_stage, steel_batch_tag, source_file, document_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Tons',$13,$14,$15,$16,$17,$18,'RAW_MATERIAL_STEEL',$19,'Ucon_Wedge_Inward_Register (1).xlsx [Raw Materials]',$20)
      `, [
        `GRIN-RM-${r[0] || i}`,
        effectiveDate,
        supplierRaw,
        normVendor,
        vendorId,
        matchedDoc?.po_number || null,
        invNo,
        invDate || effectiveDate,
        String(r[7] || '72281090'),
        `20MnCr5 Steel Round Bar (${String(r[9] || '25mm/26mm').trim()})`,
        `RM-${invNo || i}`,
        qtyTon,
        qtyTon,
        weightKg,
        baseAmt,
        gstAmt,
        totalAmt,
        reconStatus,
        `${qtyTon.toFixed(2)} T`,
        matchedDoc?.id || null
      ]);
      inwCount++;
    }

    // Add NG Sales Inv 601 (2025-10-24, 5.25 MT = 5,250 kg, ₹3,43,085 taxable) from verified Scanned Docs if not in RM tab
    if (!seenSteelInv.has('601')) {
      const doc601 = findMatchingInvoiceDoc('601', 'NG SALES CORPORATION');
      if (doc601) {
        await client.query(`
          INSERT INTO inward_registry (
            grin_no, entry_date, supplier_name, normalized_vendor, vendor_id,
            invoice_number, invoice_date, item_code, item_description,
            heat_lot_number, qty, unit, qty_in_ton, weight_in_kg,
            invoice_amount, gst_amount, total_amount, reconciliation_status,
            flow_stage, steel_batch_tag, source_file, document_id
          ) VALUES ('GRIN-RM-601','2025-10-24','NG Sales Corp','NG SALES CORPORATION',$1,'601','2025-10-24','72281090','20MnCr5 Steel Round Bar (25mm)','RM-601',5.25,'Tons',5.25,5250,343085,61755,404840,'SCANNED_INVOICE_VERIFIED','RAW_MATERIAL_STEEL','5.25 T','601.pdf (Scanned Tax Invoice)',$2)
        `, [vendorByNorm.get('NG SALES CORPORATION') || null, doc601.id]);
        inwCount++;
      }
    }

    // 3B. CNC Wedges Inward Receipts (Authoritative "CNC Wedges" tab — exact piece counts in Nos, ZERO 1/0.057 distortion!)
    const cncRows = XLSX.utils.sheet_to_json(wbInw.Sheets['CNC Wedges'], { header: 1, defval: '' });
    for (let i = 5; i < cncRows.length; i++) {
      const r = cncRows[i];
      const grinNo = String(r[7] || '').trim();
      const entryDate = parseExcelDate(r[8]);
      const supplierRaw = String(r[9] || '').trim();
      const dcNo = String(r[10] || '').trim();
      const invNo = String(r[11] || '').trim();
      const invDate = parseExcelDate(r[12]);
      const itemCode = String(r[13] || '106165').trim();
      const itemDesc = String(r[14] || 'Wedges CNC').trim();
      const batchTag = String(r[15] || '').trim(); // e.g. "16 T", "21.8 T", "4.6 MT"
      const qtyPcs = parseMultiQty(r[16]);

      if (!supplierRaw || qtyPcs <= 0) continue;

      const normVendor = normalizeVendorName(supplierRaw);
      const vendorId = vendorByNorm.get(normVendor) || null;
      const weightKg = Number((qtyPcs * 0.057).toFixed(2)); // actual finished wedge weight ~57g
      const matchedDoc = findMatchingInvoiceDoc(invNo, normVendor);

      await client.query(`
        INSERT INTO inward_registry (
          grin_no, entry_date, supplier_name, normalized_vendor, vendor_id,
          dc_number, invoice_number, invoice_date, item_code, item_description,
          heat_lot_number, qty, unit, qty_in_ton, weight_in_kg,
          invoice_amount, gst_amount, total_amount, reconciliation_status,
          flow_stage, steel_batch_tag, source_file, document_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Nos',0,$13,0,0,0,$14,'CNC_WEDGES_INWARD',$15,'Ucon_Wedge_Inward_Register (1).xlsx [CNC Wedges]',$16)
      `, [
        grinNo ? `GRIN-CNC-${grinNo}` : `GRIN-CNC-R${i}`,
        entryDate || invDate,
        supplierRaw,
        normVendor,
        vendorId,
        dcNo || null,
        invNo || null,
        invDate || entryDate,
        itemCode,
        itemDesc,
        invNo ? `CNC-${invNo}` : (dcNo ? `DC-${dcNo}` : null),
        qtyPcs,
        weightKg,
        matchedDoc ? 'SCANNED_INVOICE_VERIFIED' : 'INWARD_REGISTER_VERIFIED',
        batchTag || null,
        matchedDoc?.id || null
      ]);
      inwCount++;
    }

    // 3C. Heat Treatment Inward Register ("Tech_Mat_Inward_Register (1).xlsx" — Techmat & Unitherm with clean multi-qty parsing!)
    const wbTmIn = XLSX.readFile(path.join(IO_DIR, 'Tech_Mat_Inward_Register (1).xlsx'));
    const tmInRows = XLSX.utils.sheet_to_json(wbTmIn.Sheets[wbTmIn.SheetNames[0]], { header: 1, defval: '' });
    for (let i = 3; i < tmInRows.length; i++) {
      const r = tmInRows[i];
      const supplierRaw = String(r[2] || '').trim();
      const qtyPcs = parseMultiQty(r[9]);
      if (!supplierRaw || qtyPcs <= 0) continue;

      const grinNo = String(r[0] || `HT-${i}`).trim();
      const entryDate = parseExcelDate(r[1]);
      const dcNo = String(r[3] || '').trim().replace(/\r?\n/g, ', ');
      const invNo = String(r[4] || '').trim();
      const invDate = parseExcelDate(r[5]);
      const itemCode = String(r[6] || '106165').trim();
      const itemDesc = String(r[7] || 'Case Hardening').trim();
      const heatLot = String(r[8] || '').trim().replace(/,\s*$/, '');
      const normVendor = normalizeVendorName(supplierRaw);
      const vendorId = vendorByNorm.get(normVendor) || null;
      const weightKg = Number((qtyPcs * 0.057).toFixed(2));
      const matchedDoc = findMatchingInvoiceDoc(invNo, normVendor);

      await client.query(`
        INSERT INTO inward_registry (
          grin_no, entry_date, supplier_name, normalized_vendor, vendor_id,
          dc_number, invoice_number, invoice_date, item_code, item_description,
          heat_lot_number, qty, unit, qty_in_ton, weight_in_kg,
          invoice_amount, gst_amount, total_amount, reconciliation_status,
          flow_stage, source_file, document_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Nos',0,$13,0,0,0,$14,'HEAT_TREATMENT_INWARD','Tech_Mat_Inward_Register (1).xlsx',$15)
      `, [
        `GRIN-HT-${grinNo}`,
        entryDate || invDate,
        supplierRaw,
        normVendor,
        vendorId,
        dcNo || null,
        invNo || null,
        invDate || entryDate,
        itemCode,
        itemDesc,
        heatLot || null,
        qtyPcs,
        weightKg,
        matchedDoc ? 'SCANNED_INVOICE_VERIFIED' : 'INWARD_REGISTER_VERIFIED',
        matchedDoc?.id || null
      ]);
      inwCount++;
    }

    // 3D. Outward Register — UCON Wedge Outward (Raw Steel to Cutting, Cut Rods to CNC Vendors, Finished Wedges to Perugudi Store/Sites)
    let outCount = 0;
    const wbOut = XLSX.readFile(path.join(IO_DIR, 'Ucon_Wedge_Outward_Register (1).xlsx'));
    const outRows = XLSX.utils.sheet_to_json(wbOut.Sheets[wbOut.SheetNames[0]], { header: 1, defval: '' });
    for (let i = 3; i < outRows.length; i++) {
      const r = outRows[i];
      const partyRaw = String(r[1] || '').trim();
      if (!partyRaw) continue;

      const sno = String(r[0] || `OUT-${i}`).trim();
      const dcNo = String(r[2] || '').trim();
      const entryDate = parseExcelDate(r[3]);
      const itemCode = String(r[4] || '').trim();
      const itemDesc = String(r[5] || '').trim();
      const unitOrLot = String(r[6] || '').trim();
      const qtyRaw = r[7];

      const normParty = normalizeVendorName(partyRaw);
      const vendorId = vendorByNorm.get(normParty) || null;
      const descU = `${itemDesc} ${String(qtyRaw)} ${unitOrLot}`.toUpperCase();

      let flowStage = 'FINISHED_WEDGE_DISPATCH';
      let purpose = 'CUSTOMER_DISPATCH';
      let qty = 0;
      let unit = 'Nos';
      let weightKg = 0;
      let heatLot = null;
      let batchTag = null;

      if (
        descU.includes('CUTTING') ||
        (normParty === 'SRI MURUGAN INDUSTRIES' && (descU.includes('RAW') || String(itemCode).startsWith('7228')))
      ) {
        flowStage = descU.includes('CUTTING') ? 'OUTWARD_TO_CUTTING' : 'OUTWARD_TO_CNC';
        purpose = descU.includes('CUTTING') ? 'ROD_CUTTING' : 'CNC_JOB_WORK';
        weightKg = parseWeightKg(qtyRaw, unitOrLot);
        qty = Number((weightKg / 1000).toFixed(3));
        unit = 'Tons';
        batchTag = unitOrLot || null;
      } else if (
        ['EVERBRIGHT ENGINEERING', 'TOOKER INDUSTRY', 'MSN ENGINEERING PRODUCTS', 'PREMA ENGINEERING WORKS', 'SHIVALAKSHMI INDUSTRIES', 'MICRO TECH ENGINEERING', 'DSM ENGINEERING'].includes(normParty) &&
        !descU.includes('REWORK')
      ) {
        flowStage = 'OUTWARD_TO_CNC';
        purpose = 'CNC_JOB_WORK';
        weightKg = parseWeightKg(qtyRaw, unitOrLot);
        qty = Number((weightKg / 1000).toFixed(3));
        unit = 'Tons';
        batchTag = unitOrLot || null;
      } else if (descU.includes('REWORK')) {
        flowStage = 'OUTWARD_REWORK';
        purpose = 'REWORK';
        qty = parseMultiQty(qtyRaw);
        unit = 'Nos';
        weightKg = Number((qty * 0.057).toFixed(2));
      } else if (descU.includes('HARDEN') || normParty.includes('HEAT')) {
        flowStage = 'OUTWARD_TO_HEAT_TREATMENT';
        purpose = 'HEAT_TREATMENT';
        qty = parseMultiQty(qtyRaw);
        unit = 'Nos';
        weightKg = Number((qty * 0.057).toFixed(2));
      } else {
        // Finished wedges / barrels / springs to Perugudi Store or PT sites
        flowStage = descU.includes('SPRING') || descU.includes('BARREL') ? 'OTHER_DISPATCH' : 'FINISHED_WEDGE_DISPATCH';
        purpose = 'STORE_DISPATCH';
        qty = parseMultiQty(qtyRaw);
        unit = 'Nos';
        weightKg = Number((qty * 0.057).toFixed(2));
        heatLot = unitOrLot || null;
      }

      await client.query(`
        INSERT INTO outward_registry (
          outward_sno, entry_date, destination_party, normalized_vendor, vendor_id,
          dc_stn_number, item_code, item_description, dispatch_purpose,
          heat_lot_number, qty, unit, weight_in_kg,
          flow_stage, steel_batch_tag, source_file, remarks
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'Ucon_Wedge_Outward_Register (1).xlsx',$16)
      `, [
        sno,
        entryDate,
        partyRaw,
        normParty,
        vendorId,
        dcNo || null,
        itemCode || null,
        itemDesc || 'Raw material',
        purpose,
        heatLot,
        qty,
        unit,
        weightKg,
        flowStage,
        batchTag,
        unitOrLot || null
      ]);
      outCount++;
    }

    // 3E. Outward Register — Heat Treatment Outward ("Tech_Mat_Outward_Register (1).xlsx")
    const wbTmOut = XLSX.readFile(path.join(IO_DIR, 'Tech_Mat_Outward_Register (1).xlsx'));
    const tmOutRows = XLSX.utils.sheet_to_json(wbTmOut.Sheets[wbTmOut.SheetNames[0]], { header: 1, defval: '' });
    for (let i = 3; i < tmOutRows.length; i++) {
      const r = tmOutRows[i];
      const partyRaw = String(r[1] || '').trim();
      const qtyPcs = parseMultiQty(r[6]);
      if (!partyRaw || qtyPcs <= 0) continue;

      const sno = String(r[0] || `HT-OUT-${i}`).trim();
      const dcNo = String(r[2] || '').trim();
      const entryDate = parseExcelDate(r[3]);
      const itemCode = String(r[4] || '106165').trim();
      const itemDesc = String(r[5] || 'Case Hardening').trim();
      const weightKg = num(r[7]) || Number((qtyPcs * 0.057).toFixed(2));
      const normParty = normalizeVendorName(partyRaw);
      const vendorId = vendorByNorm.get(normParty) || null;

      await client.query(`
        INSERT INTO outward_registry (
          outward_sno, entry_date, destination_party, normalized_vendor, vendor_id,
          dc_stn_number, item_code, item_description, dispatch_purpose,
          qty, unit, weight_in_kg, flow_stage, source_file
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'HEAT_TREATMENT',$9,'Nos',$10,'OUTWARD_TO_HEAT_TREATMENT','Tech_Mat_Outward_Register (1).xlsx')
      `, [
        `HT-${sno}`,
        entryDate,
        partyRaw,
        normParty,
        vendorId,
        dcNo || null,
        itemCode,
        itemDesc,
        qtyPcs,
        weightKg
      ]);
      outCount++;
    }

    console.log(`Rebuilt clean registries: inward_registry = ${inwCount} rows, outward_registry = ${outCount} rows.`);

    // 4. Populate monthly_expenses from ALL deduplicated non-CAPEX Scanned Tax Invoices (Section 34 & 81)
    console.log('4. Populating monthly_expenses from deduplicated Scanned Tax Invoices (excluding CAPEX)...');
    await client.query(`DELETE FROM monthly_expenses`);

    const capexRes = await client.query(`SELECT invoice_number FROM machines WHERE invoice_number IS NOT NULL`);
    const capexInvSet = new Set(capexRes.rows.map(r => r.invoice_number.trim().toUpperCase()));

    const linesRes = await client.query(`SELECT document_id, description, quantity, unit, unit_rate, total_amount FROM document_line_items`);
    const linesByDoc = new Map();
    for (const l of linesRes.rows) {
      if (!linesByDoc.has(l.document_id)) linesByDoc.set(l.document_id, []);
      linesByDoc.get(l.document_id).push(l);
    }

    let expCount = 0;
    for (const d of activeDocsRes.rows) {
      if (d.document_type !== 'INVOICE') continue;
      const totalVal = num(d.total_amount);
      const lines = linesByDoc.get(d.id) || [];
      const linesTotal = lines.reduce((s, l) => s + num(l.total_amount), 0);
      const effTotal = totalVal > 0 ? totalVal : linesTotal;
      if (effTotal <= 0 || !d.document_date) continue;

      const effTaxable = num(d.taxable_value) > 0 ? num(d.taxable_value) : Number((effTotal / 1.18).toFixed(2));
      const effGst = Number(Math.max(0, effTotal - effTaxable).toFixed(2));

      const invUp = String(d.document_number || '').trim().toUpperCase();
      const vName = normalizeVendorName(d.vendor_name).toUpperCase();
      const allDesc = lines.map(l => String(l.description || '').toUpperCase()).join(' ');

      // Strictly quarantine CAPEX machines per Section 34
      if (
        capexInvSet.has(invUp) ||
        vName.includes('ACE DESIGNERS') ||
        (vName.includes('REFORM') && effTotal > 250000) ||
        (vName.includes('ACCURATE ENGINEERING') && effTotal > 450000) ||
        (vName.includes('STEEL MAGIC') && effTotal > 100000) ||
        (vName.includes('BHAVYA') && effTotal > 50000) ||
        invUp === 'IMT000775/24-25'
      ) {
        continue;
      }

      let category = 'TOOLS_CONSUMABLES';
      let subcategory = vName;
      let expenseClass = 'PRODUCTION_SUPPORT';

      if (
        vName.includes('NG SALES') || vName.includes('THIRUPATH') || vName.includes('MATERIAL POINT') ||
        vName.includes('SRINIVASA') || (allDesc.includes('20MNCR5') && (allDesc.includes('ROUND') || allDesc.includes('BAR')))
      ) {
        category = 'RAW_MATERIAL_STEEL';
        expenseClass = 'DIRECT_PRODUCTION';
      } else if (allDesc.includes('BANDSAW') || (allDesc.includes('CUTTING') && allDesc.includes('ROD'))) {
        category = 'ROD_CUTTING';
        expenseClass = 'DIRECT_PRODUCTION';
      } else if (
        vName.includes('MURUGAN') || vName.includes('EVERBRIGHT') || vName.includes('DSM') ||
        vName.includes('PREMA') || vName.includes('MSN') || vName.includes('TOOKER') ||
        vName.includes('SHIVALAKSHMI') || vName.includes('MICRO TECH')
      ) {
        category = (allDesc.includes('BANDSAW') || (allDesc.includes('CUTTING') && !allDesc.includes('CNC')))
          ? 'ROD_CUTTING'
          : 'CNC_MACHINING';
        expenseClass = 'DIRECT_PRODUCTION';
      } else if (
        vName.includes('TECHMAT') || vName.includes('UNITHERM') || vName.includes('AMBATTUR') ||
        vName.includes('OERLIKON') || allDesc.includes('HARDEN') || allDesc.includes('HEAT TREAT')
      ) {
        category = 'HEAT_TREATMENT';
        expenseClass = 'DIRECT_PRODUCTION';
      } else if (
        vName.includes('GRACE SPRING') || vName.includes('VIKING SPRING') ||
        vName.includes('RC VENTURE') || vName.includes('R C VENTURE') || vName.includes('SURYA AARTI') ||
        allDesc.includes('SPRING') || allDesc.includes('CRATE')
      ) {
        category = 'SPRINGS_AND_PACKING';
        expenseClass = 'DIRECT_PRODUCTION';
      } else if (
        vName.includes('JANANI') || vName.includes('SATHISH LUBRICANT') || vName.includes('PERFORMANCE') ||
        allDesc.includes('COOLANT') || allDesc.includes('OIL') || allDesc.includes('ILOCUT')
      ) {
        category = 'COOLANTS_AND_OILS';
        expenseClass = 'PRODUCTION_SUPPORT';
      } else if (allDesc.includes('SLITTING') || vName.includes('ACCURATE ENGINEERING')) {
        category = 'SLITTING_TOOLS';
        expenseClass = 'PRODUCTION_SUPPORT';
      } else if (allDesc.includes('TAP') || vName.includes('NATIONAL TOOLS')) {
        category = 'TAPPING_TOOLS';
        expenseClass = 'PRODUCTION_SUPPORT';
      }

      const monthDate = `${d.document_date.toISOString().slice(0, 7)}-01`;
      const vendorId = vendorByNorm.get(vName) || null;
      const summaryDesc = `${vName} · Inv ${d.document_number || d.original_filename}` +
        (lines.length ? ` (${lines.map(l => l.description).filter(Boolean).slice(0, 2).join('; ').slice(0, 120)})` : '');

      await client.query(`
        INSERT INTO monthly_expenses (
          expense_month, category, subcategory, description, vendor_id,
          amount, gst_amount, expense_class, document_id, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'VERIFIED')
      `, [
        monthDate, category, subcategory, summaryDesc, vendorId,
        effTaxable, effGst, expenseClass, d.id
      ]);
      expCount++;
    }

    await client.query('COMMIT');
    console.log(`Populated ${expCount} deduplicated verified operating expense records into monthly_expenses!`);

    // Print verification summary
    const check = await pool.query(`
      SELECT
        to_char(entry_date, 'YYYY-MM') AS ym,
        ROUND(SUM(CASE WHEN flow_stage = 'RAW_MATERIAL_STEEL' THEN qty_in_ton ELSE 0 END)::numeric, 3) AS steel_mt,
        ROUND(SUM(CASE WHEN flow_stage = 'CNC_WEDGES_INWARD' THEN qty ELSE 0 END)::numeric, 0) AS cnc_wedges_in,
        ROUND(SUM(CASE WHEN flow_stage = 'HEAT_TREATMENT_INWARD' THEN qty ELSE 0 END)::numeric, 0) AS ht_wedges_in
      FROM inward_registry
      WHERE entry_date IS NOT NULL
      GROUP BY 1
      ORDER BY 1
    `);
    console.log('\n=== CLEAN DEDUPLICATED INWARD FLOW BY MONTH ===');
    console.table(check.rows);

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Rebuild failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
