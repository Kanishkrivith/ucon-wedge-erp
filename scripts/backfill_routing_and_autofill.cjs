/**
 * One-time & re-runnable UCON Wedge ERP Migration:
 * 1. Merge OCR-typo duplicate vendors (keeping PREWO-REFORM cleanly as requested)
 * 2. Populate Vendor Master city, state, PAN & default A-V routing rules
 * 3. Backfill missing header extractions (FY, GSTIN, PAN, Address, City, State, UCON Master, GST Total, Vehicle No)
 * 4. Normalize & re-classify all 544+ documents' line items with the 3-Layer A-V Routing Engine + 0% GST DC Gate
 */

const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const INDIAN_GST_STATE_CODES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '25': 'Daman & Diu', '26': 'Dadra & Nagar Haveli', '27': 'Maharashtra', '28': 'Andhra Pradesh',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

const UCON = {
  customerName: 'UCON PT STRUCTURAL SYSTEM PVT. LTD.',
  customerGstin: '33AAACU6685L1ZV',
  billToAddress: 'No. 197, 1st Main Road, Nehru Nagar, Rajiv Gandhi Salai (OMR), Kottivakkam, Chennai - 600041, Tamil Nadu',
  shipToAddress: 'No. 197, 1st Main Road, Nehru Nagar, Rajiv Gandhi Salai (OMR), Kottivakkam, Chennai - 600041, Tamil Nadu',
  placeOfSupply: 'Tamil Nadu (33)',
};

function isBlank(v) {
  if (v === null || v === undefined) return true;
  const s = String(v).trim();
  return !s || ['NOT AVAILABLE', 'NEEDS REVIEW', 'NULL', 'UNDEFINED', 'N/A'].includes(s.toUpperCase());
}

function derivePan(gstin) {
  const g = String(gstin || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return g.length === 15 ? g.slice(2, 12) : null;
}

function deriveState(gstin) {
  const g = String(gstin || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return g.length >= 2 && INDIAN_GST_STATE_CODES[g.slice(0, 2)] ? INDIAN_GST_STATE_CODES[g.slice(0, 2)] : null;
}

function extractCity(address, gstin) {
  const addr = String(address || '').toUpperCase();
  const cities = [
    [/\bCH[AE]NNAI\b|\bMADRAS\b|\bPERUNGUDI\b|\bAMBATTUR\b|\bGUINDY\b|\bKOTTIVAKKAM\b|\bORAGADAM\b|\bSRIPERUMBUDUR\b|\bTHIRUMUDIVAKKAM\b|\bPALLAVARAM\b|\bAVADI\b|\bPOONAMALLEE\b|\bPORUR\b|\bEKADUTHANGAL\b|\bTHORAIPAKKAM\b/, 'Chennai'],
    [/\bCOIMBATORE\b|\bPEELAMEDU\b/, 'Coimbatore'],
    [/\bHOSUR\b/, 'Hosur'],
    [/\bBENGALURU\b|\bBANGALORE\b|\bPEENYA\b/, 'Bengaluru'],
    [/\bLUDHIANA\b/, 'Ludhiana'],
    [/\bRAJKOT\b/, 'Rajkot'],
    [/\bAHMEDABAD\b/, 'Ahmedabad'],
    [/\bPUNE\b|\bPIMPRI\b/, 'Pune'],
    [/\bMUMBAI\b|\bTHANE\b/, 'Mumbai'],
    [/\bHYDERABAD\b/, 'Hyderabad'],
    [/\bNEW DELHI\b|\bDELHI\b/, 'New Delhi'],
    [/\b600\s*\d{3}\b/, 'Chennai'],
    [/\b602\s*\d{3}\b/, 'Tiruvallur'],
    [/\b603\s*\d{3}\b/, 'Chengalpattu'],
    [/\b560\s*\d{3}\b/, 'Bengaluru'],
    [/\b141\s*\d{3}\b/, 'Ludhiana'],
    [/\b360\s*\d{3}\b/, 'Rajkot'],
  ];
  for (const [rx, city] of cities) if (rx.test(addr)) return city;
  if (deriveState(gstin) === 'Tamil Nadu' && addr.includes('TAMIL')) return 'Chennai';
  return null;
}

function computeFY(dateVal) {
  if (!dateVal) return null;
  let y = 0, m = 0;
  if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
    const ist = new Date(dateVal.getTime() + 5.5 * 60 * 60 * 1000);
    y = ist.getUTCFullYear();
    m = ist.getUTCMonth() + 1;
  } else {
    const s = String(dateVal).trim();
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (ymd) { y = Number(ymd[1]); m = Number(ymd[2]); }
    else {
      const dmy = s.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{2,4})/);
      if (dmy) { y = Number(dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]); m = Number(dmy[2]); }
    }
  }
  if (y < 2000 || y > 2100 || m < 1 || m > 12) return null;
  const start = m >= 4 ? y : y - 1;
  return `FY ${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

function inferVendorRouting(name, vType) {
  const vn = String(name || '').toUpperCase();
  const vt = String(vType || '').toUpperCase();
  if (vt.includes('STEEL') || /NG\s*SALES|N\.?G\.?\s*SALES|THIRUPATH|MATERIAL\s*POINT|SRINIVASA\s*STEEL/.test(vn)) {
    return { g: 'A. RAW MATERIAL', s: '20MNCR5 RAW MATERIAL', d: 'RAW MATERIAL INVENTORY', c: 'OPEX', h: 'RAW MATERIAL' };
  }
  if (vt.includes('HEAT') || /TECH[\-\s]?MAT|UNITHERM|AMBATTUR\s*HEAT/.test(vn)) {
    return { g: 'J. HEAT TREATMENT', s: 'HEAT TREATMENT SERVICE', d: 'PRODUCTION PROCESS COST', c: 'OPEX', h: 'HEAT TREATMENT' };
  }
  if (vt.includes('CNC MACHINING') || vt.includes('IN-HOUSE') || /SRI\s*MURUGAN|EVERBRIGHT|TOOKER|PREMA\s*ENG|DSM\s*ENG|MSN\s*ENG|MICRO\s*TECH|UCON\s*IN[\-\s]?HOUSE|SHIVALAKSHMI|SHRI\s*OM\s*SHAKTHI/.test(vn)) {
    return { g: 'K. CHAMFERING AND MACHINING SERVICES', s: 'CNC MACHINING SERVICE', d: 'PRODUCTION PROCESS COST', c: 'OPEX', h: 'CNC' };
  }
  if (/ACE\s*DESIGNERS|ACE\s*MICROMATIC/.test(vn)) {
    return { g: 'B. CNC MACHINES AND CAPITAL EQUIPMENT', s: 'CNC TURNING MACHINE', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (/PREWO|REFORM/.test(vn)) {
    return { g: 'C. TAPPING MACHINES AND EQUIPMENT', s: 'TAPPING MACHINE', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (/ACCURATE\s*(?:ENG|AUTO)/.test(vn)) {
    return { g: 'D. SLITTING MACHINES AND EQUIPMENT', s: 'SLITTING MACHINE', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (/STEEL\s*MAGIC|BHAVYA\s*MACHINE/.test(vn)) {
    return { g: 'L. GRINDING AND REGRINDING', s: 'GRINDING MACHINE', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (/ASHVEERA|ELGI/.test(vn)) {
    return { g: 'Q. COOLER AND AIR-CIRCULATION EQUIPMENT', s: 'AIR COMPRESSOR', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (/SYSCON/.test(vn)) {
    return { g: 'B. CNC MACHINES AND CAPITAL EQUIPMENT', s: 'MACHINE ASSET', d: 'MACHINES & CAPEX', c: 'CAPEX', h: 'MACHINES & CAPEX' };
  }
  if (vt.includes('COATING') || /OERLIKON|BALZERS/.test(vn)) {
    return { g: 'L. GRINDING AND REGRINDING', s: 'SLITTING BLADE COATING', d: 'SLITTING TOOLS', c: 'OPEX', h: 'SLITTING TOOLS' };
  }
  if (vt.includes('SPRING') || /GRACE\s*SPRING|VIKING\s*SPRING/.test(vn)) {
    return { g: 'M. SPRING AND ASSEMBLY', s: 'SPRING', d: 'CONSUMABLES', c: 'OPEX', h: 'SPRING' };
  }
  if (vt.includes('OIL') || vt.includes('LUBRICAT') || /JANANI|PERFORMANCE\s*PRODUCT|SATHISH\s*LUBRICANT/.test(vn)) {
    return { g: 'H. COOLANT, OIL, LUBRICATION AND CHEMICALS', s: 'CUTTING OIL', d: 'CONSUMABLES', c: 'OPEX', h: 'CONSUMABLES' };
  }
  if (vt.includes('CRATE') || vt.includes('PACK') || /RC\s*VENTURES|R\s*C\s*VENTURES/.test(vn)) {
    return { g: 'O. PACKING MATERIALS', s: 'PACKING MATERIAL', d: 'PACKING MATERIALS', c: 'OPEX', h: 'PACKING' };
  }
  if (/UNIQUE\s*MEASUREMENT|CALIBRAT/.test(vn)) {
    return { g: 'N. INSPECTION, TESTING AND QUALITY', s: 'CALIBRATION SERVICE', d: 'QUALITY & INSPECTION', c: 'OPEX', h: 'OTHER EXPENSES' };
  }
  if (/SURYA\s*AARTI|LOGISTIC|TRANSPORT/.test(vn)) {
    return { g: 'T. TRANSPORTATION AND LOGISTICS', s: 'TRANSPORTATION CHARGES', d: 'DISPATCH', c: 'OPEX', h: 'OTHER EXPENSES' };
  }
  if (vt.includes('TOOL') || /A\s*R\s*TRADERS|AR\s*TRADERS|HP\s*TOOLS|INDUSTRIAL\s*MACHINES|NATIONAL\s*TOOLS|NU[\-\s]?TECH|OVS\s*TOOLS|R\.?S\.?\s*TRADERS|ROYAL\s*TOOL|SRINIDHI|TRUTEC|PRECISION\s*MACHINE/.test(vn)) {
    return { g: 'E. CNC CUTTING TOOLS AND INSERTS', s: 'CNC CUTTING INSERT', d: 'CNC TOOLS', c: 'OPEX', h: 'CNC TOOLS' };
  }
  return { g: 'U. PROFESSIONAL AND OTHER SERVICES', s: 'OTHER OPERATING EXPENSE', d: 'OTHER OPERATING EXPENSE', c: 'OPEX', h: 'OTHER EXPENSES' };
}

function classifyLine3Layer({ desc, docType, docNum, filename, clsCode, vendor, unitRate, totalAmount }) {
  const d = String(desc || '').toUpperCase();
  const fn = String(filename || '').toUpperCase();
  const vn = String(vendor?.canonical_name || '').toUpperCase();
  const dt = String(docType || '').toUpperCase();
  const dn = String(docNum || '').toUpperCase();
  const cls = String(clsCode || '').toUpperCase();

  const isDC = dt === 'DC' || dt.includes('DELIVERY') || dt.includes('CHALLAN') || cls.includes('DELIVERY_CHALLAN') || (/\bDC\b|CHALLAN/.test(fn) && !/INVOICE/.test(fn));
  const isPoWo = dt === 'PO' || dt === 'WO' || dt.includes('PURCHASE ORDER') || dt.includes('WORK ORDER') || /\b(PO|WO)\b/.test(fn) || dn.includes('/WO/') || dn.includes('/PO/');
  const isMtc = dt === 'MTC' || dt === 'TEST_REPORT' || /\bMTC\b|TEST\s*CERTIFICATE|CALIBRATION\s*CERT/.test(`${d} ${fn}`);

  const vRule = vendor?.default_category_group
    ? { g: vendor.default_category_group, s: vendor.default_sub_category || '', d: vendor.default_destination_module || 'PURCHASE', c: vendor.default_capex_or_opex === 'CAPEX' ? 'CAPEX' : 'OPEX', h: vendor.default_costing_head || 'OTHER EXPENSES' }
    : inferVendorRouting(vn, vendor?.vendor_type || vendor?.category);

  const fin = (g, s, baseDest, c, h) => {
    let dest = baseDest;
    if (isDC && c !== 'CAPEX') {
      if (g.startsWith('K.') || g.startsWith('J.') || g.startsWith('I.')) dest = 'WIP INVENTORY';
      else if (g.startsWith('A.')) dest = 'RAW MATERIAL INVENTORY';
      else if (baseDest === 'PURCHASE' || baseDest === 'OTHER OPERATING EXPENSE') dest = 'DELIVERY CHALLAN';
    } else if (isPoWo && c !== 'CAPEX') {
      if (g.startsWith('K.') || g.startsWith('J.')) dest = 'WORK ORDER';
    }
    return { g, s, d: dest, c, h, forceZeroTax: isDC || isMtc };
  };

  if (isMtc || /CALIBRAT|TEST\s*REPORT|HARDNESS\s*TEST|LOAD\s*TEST|INSPECTION\s*SERVICE|UNIQUE\s*MEASUREMENT/.test(`${d} ${vn}`)) {
    const s = /CALIBRAT/.test(`${d} ${vn}`) ? 'CALIBRATION SERVICE' : /HARDNESS/.test(d) ? 'HARDNESS TESTING' : /MATERIAL\s*TEST|MTC/.test(`${d} ${fn}`) ? 'MATERIAL TESTING' : 'QUALITY INSPECTION';
    return fin('N. INSPECTION, TESTING AND QUALITY', s, 'QUALITY & INSPECTION', 'OPEX', 'OTHER EXPENSES');
  }
  if (/HEAT\s*TREAT|CASE\s*HARD|CARBURIS|CARBONITRID|TEMPERING|HARDENING|ANNEALING|STRESS\s*RELIEV/.test(d) || vRule.g === 'J. HEAT TREATMENT') {
    const s = /CASE\s*HARD/.test(d) ? 'CASE HARDENING' : /CARBURIS|CARBONITRID/.test(d) ? 'CARBURISING' : /TEMPER/.test(d) ? 'TEMPERING' : 'HEAT TREATMENT SERVICE';
    return fin('J. HEAT TREATMENT', s, 'PRODUCTION PROCESS COST', 'OPEX', 'HEAT TREATMENT');
  }
  const isCuttingOrCnc = /BAND\s*SAW|BANDSAW|CUTTING\s*AND\s*RETURN|ROD\s*CUTTING|END\s*BIT\s*RETURN|CNC\s*MACHIN|CNC\s*TURNING|CHAMFER|JOB\s*WORK|SUB[\-\s]?CONTRACT|WEDGE\s*(?:MACHIN|TURNING|JOB|CUTTING|COMPONENT)|THREADING\s*SERVICE/.test(d);
  if (isCuttingOrCnc || vRule.g === 'K. CHAMFERING AND MACHINING SERVICES') {
    if (/SCRAP\s*SALE|TURNING\s*SCRAP/.test(d)) return fin('V. SCRAP AND RECOVERY', 'TURNING SCRAP', 'SCRAP & RECOVERY', 'OPEX', 'SCRAP RECOVERY');
    const s = /BAND\s*SAW|BANDSAW|CUTTING\s*AND\s*RETURN|ROD\s*CUTTING|END\s*BIT/.test(d) ? 'BANDSAW CUTTING' : /CHAMFER/.test(d) ? 'CHAMFERING SERVICE' : /TURNING/.test(d) ? 'CNC TURNING SERVICE' : 'CNC MACHINING SERVICE';
    return fin('K. CHAMFERING AND MACHINING SERVICES', s, 'PRODUCTION PROCESS COST', 'OPEX', 'CNC');
  }
  if (/COOLANT|TAPPING\s*OIL|CUTTING\s*OIL|HYDRAULIC\s*OIL|LUBRICAT|SPINDLE\s*OIL|WAY\s*OIL|GREASE|RUST\s*PREVENT|ANTI[\-\s]?RUST|1305\s*OIL/.test(d) || vRule.g === 'H. COOLANT, OIL, LUBRICATION AND CHEMICALS') {
    const s = /TAPPING\s*OIL/.test(d) ? 'TAPPING OIL' : /COOLANT/.test(d) ? 'CNC COOLANT' : /HYDRAULIC/.test(d) ? 'HYDRAULIC OIL' : /GREASE/.test(d) ? 'GREASE' : /RUST/.test(d) ? 'ANTI-RUST OIL' : 'CUTTING OIL';
    return fin('H. COOLANT, OIL, LUBRICATION AND CHEMICALS', s, 'CONSUMABLES', 'OPEX', 'CONSUMABLES');
  }
  if (/AMC\b|ANNUAL\s*MAINT|PREVENTIVE\s*MAINT|REPAIR\s*CHARGE|SERVICE\s*CHARGE|SERVICING/.test(`${d} ${fn}`)) {
    if (/CNC|ACE\s*DESIGNER|LATHE/.test(`${d} ${vn}`)) return fin('B. CNC MACHINES AND CAPITAL EQUIPMENT', 'CNC MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
    if (/TAPPING|PREWO|REFORM/.test(`${d} ${vn}`)) return fin('C. TAPPING MACHINES AND EQUIPMENT', 'TAPPING MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
    if (/SLIT|SLOT|ACCURATE/.test(`${d} ${vn}`)) return fin('D. SLITTING MACHINES AND EQUIPMENT', 'SLITTING MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
    return fin('S. FACTORY MAINTENANCE AND GENERAL CONSUMABLES', 'MAINTENANCE MATERIAL', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
  }
  const amount = Number(totalAmount || unitRate || 0);
  const looksSpareOrTool = /SPARE|SEAL|O[\-\s]?RING|BELT|FILTER|NOZZLE|COLLET|HOLDER|ARBOR|INSERT|BLADE|SAW\b|TAP\b|GAUGE|CUTTER\s*(?:4|3|2|M35|M42|HSS|CARBIDE)/.test(d) && !/MACHINE|LATHE|CENTRE|CENTER|COMPRESSOR/.test(d);
  if (!looksSpareOrTool) {
    if (/THREE\s*WAY\s*SLOT|SLOT\s*CUTT(?:ER|ING)\s*MACHINE|SLITTING\s*MACHINE/.test(`${d} ${fn}`)) return fin('D. SLITTING MACHINES AND EQUIPMENT', 'THREE WAY SLOT CUTTER MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
    if (/TAPPING\s*MACHINE|TAP\s*MACHINE|TAPPING\s*AUTO/.test(`${d} ${fn}`) || (vRule.g === 'C. TAPPING MACHINES AND EQUIPMENT' && amount >= 25000)) return fin('C. TAPPING MACHINES AND EQUIPMENT', 'TAPPING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
    if (/CNC\s*(?:LATHE|TURNING|MACHINE|MACHINING)|TURNING\s*CENTRE|JOBBER|J\s*300|LM\s*20/.test(`${d} ${fn}`) || (vRule.g === 'B. CNC MACHINES AND CAPITAL EQUIPMENT' && amount >= 50000)) return fin('B. CNC MACHINES AND CAPITAL EQUIPMENT', 'CNC TURNING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
    if (/(?:RE[\-\s]?GRINDING|GRINDING|CUTTER\s*GRIND|TOOL\s*GRIND|DRILLING)\s*MACHINE/.test(`${d} ${fn}`) || (/STEEL\s*MAGIC|BHAVYA/.test(vn) && amount >= 25000)) return fin('L. GRINDING AND REGRINDING', 'GRINDING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
    if (/COMPRESSOR|ELGI|AIR\s*DRYER|RECEIVER\s*TANK/.test(`${d} ${fn}`) || /ASHVEERA/.test(vn)) return fin('Q. COOLER AND AIR-CIRCULATION EQUIPMENT', 'AIR COMPRESSOR', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
    if (dt === 'MACHINE_INVOICE' || dt === 'CAPEX' || (vRule.c === 'CAPEX' && amount >= 25000)) return fin(vRule.g, vRule.s, 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX');
  }
  if (/RE[\-\s]?GRIND|SHARPEN|COATING|PVD|TIN\s*COAT|BALINIT|OERLIKON|BALZERS|GRINDING\s*WHEEL|DIAMOND\s*WHEEL/.test(`${d} ${vn}`)) {
    const s = /TAP.*RE[\-\s]?GRIND/.test(d) ? 'TAP REGRINDING' : /COAT|BALINIT|OERLIKON|BALZERS/.test(`${d} ${vn}`) ? 'SLITTING BLADE COATING' : /WHEEL/.test(d) ? 'GRINDING WHEEL' : /SLIT|SAW|BLADE/.test(d) ? 'SLITTING BLADE REGRINDING' : 'TOOL REGRINDING';
    const dest = /TAP/.test(d) ? 'TAPPING TOOLS' : 'SLITTING TOOLS';
    return fin('L. GRINDING AND REGRINDING', s, dest, 'OPEX', dest);
  }
  if (/SLITTING\s*(?:SAW|BLADE|CUTTER)|HSS\s*(?:SAW|CUTTER)|M35|M42|SAW\s*BLADE|SLOTTING\s*CUTTER/.test(d)) {
    const s = /M42/.test(d) ? 'M42 SLITTING SAW' : /M35/.test(d) ? 'M35 SLITTING SAW' : /CARBIDE/.test(d) ? 'CARBIDE SLITTING SAW' : /CUTTER/.test(d) ? 'SLITTING CUTTER' : 'SLITTING SAW BLADE';
    return fin('G. SLITTING TOOLS', s, 'SLITTING TOOLS', 'OPEX', 'SLITTING TOOLS');
  }
  if (/\bTAP\b|\bTAPS\b|SPIRAL\s*(?:FLUTE|POINT)|FORMING\s*TAP|MACHINE\s*TAP|THREAD\s*(?:PLUG|RING|GAUGE)|GO[\s\/\-]*NO[\s\/\-]*GO|\bGAUGE\b|TAPPING\s*(?:COLLET|CHUCK|HOLDER)/.test(d)) {
    const s = /GAUGE|GO[\s\/\-]*NO/.test(d) ? 'THREAD PLUG GAUGE' : /COLLET/.test(d) ? 'TAPPING COLLET' : /SPIRAL\s*FLUTE/.test(d) ? 'SPIRAL FLUTE TAP' : /CARBIDE/.test(d) ? 'CARBIDE TAP' : 'MACHINE TAP';
    return fin('F. TAPPING TOOLS AND GAUGES', s, 'TAPPING TOOLS', 'OPEX', 'TAPPING TOOLS');
  }
  if (/INSERT|CARBIDE|CNMG|DNMG|TNMG|VNMG|WNMG|CCMT|DCMT|VBMT|SPMG|BORING\s*BAR|TOOL\s*HOLDER|DRILL|END\s*MILL|REAMER|GROOVING|PARTING|THREADING\s*TOOL/.test(d)) {
    const s = /HOLDER/.test(d) ? 'TOOL HOLDER' : /BORING/.test(d) ? 'BORING BAR' : /DRILL/.test(d) ? 'CARBIDE DRILL' : /END\s*MILL/.test(d) ? 'END MILL' : /CARBIDE/.test(d) ? 'CARBIDE INSERT' : 'CNC CUTTING INSERT';
    return fin('E. CNC CUTTING TOOLS AND INSERTS', s, 'CNC TOOLS', 'OPEX', 'CNC TOOLS');
  }
  if (/SPRING|CIRCLIP|WIRE\s*RING|LOCK\s*RING/.test(d) || vRule.g === 'M. SPRING AND ASSEMBLY') {
    return fin('M. SPRING AND ASSEMBLY', /CIRCLIP/.test(d) ? 'CIRCLIP' : 'SPRING', 'CONSUMABLES', 'OPEX', 'SPRING');
  }
  if (/CRATE|CARTON|CORRUGATED|PALLET|POLY\s*BAG|PLASTIC\s*BAG|SHRINK\s*FILM|PACKING|STRAPPING|LABEL|STICKER/.test(d) || vRule.g === 'O. PACKING MATERIALS') {
    const s = /CARTON/.test(d) ? 'CARTON BOX' : /POLY|PLASTIC/.test(d) ? 'POLY BAG' : /PACKING\s*CHARGE/.test(d) ? 'PACKING CHARGES' : 'PACKING MATERIAL';
    return fin('O. PACKING MATERIALS', s, 'PACKING MATERIALS', 'OPEX', 'PACKING');
  }
  if (/FREIGHT|TRANSPORT|LOGISTIC|COURIER|LOADING\s*CHARGE|UNLOADING\s*CHARGE|DELIVERY\s*CHARGE/.test(d) || vRule.g === 'T. TRANSPORTATION AND LOGISTICS') {
    return fin('T. TRANSPORTATION AND LOGISTICS', /FREIGHT/.test(d) ? 'FREIGHT CHARGES' : /COURIER/.test(d) ? 'COURIER CHARGES' : 'TRANSPORTATION CHARGES', 'DISPATCH', 'OPEX', 'OTHER EXPENSES');
  }
  if (vRule.g === 'A. RAW MATERIAL' || /20\s*MN\s*CR\s*5|20MNCR5|ROUND\s*BAR|BLACK\s*BAR|BRIGHT\s*BAR|ALLOY\s*STEEL|EN19|EN24|BILLET|STEEL\s*(?:ROD|BAR|PLATE|SHEET)/.test(d)) {
    const s = /20\s*MN\s*CR\s*5|20MNCR5/.test(d) ? '20MNCR5 RAW MATERIAL' : /ROUND\s*BAR|BLACK\s*BAR|BRIGHT\s*BAR/.test(d) ? 'ROUND BAR' : 'ALLOY STEEL';
    return fin('A. RAW MATERIAL', s, 'RAW MATERIAL INVENTORY', 'OPEX', 'RAW MATERIAL');
  }
  if (/CABLE|SWITCH|SENSOR|MCB|MCCB|CONTACTOR|RELAY|LED\s*LIGHT|UPS|BATTERY|ELECTRICAL/.test(d)) {
    return fin('P. ELECTRICAL AND UTILITY ITEMS', 'ELECTRICAL ACCESSORY', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
  }
  if (/SAFETY\s*(?:SHOE|HELMET|GOGGLE|GLOVE)|HAND\s*GLOVE|FIRE\s*EXTINGUISHER|PPE/.test(d)) {
    return fin('R. SAFETY AND PERSONAL PROTECTIVE EQUIPMENT', 'PPE CONSUMABLE', 'CONSUMABLES', 'OPEX', 'OTHER EXPENSES');
  }
  if (/BEARING|BOLT|NUT|WASHER|SCREW|V[\-\s]?BELT|HOSE|PIPE|VALVE|HARDWARE|WASTE\s*CLOTH|FASTENER/.test(d)) {
    return fin('S. FACTORY MAINTENANCE AND GENERAL CONSUMABLES', /BEARING/.test(d) ? 'BEARING' : /BELT/.test(d) ? 'BELT' : 'HARDWARE MATERIAL', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES');
  }
  if (vRule.g && vRule.g !== 'U. PROFESSIONAL AND OTHER SERVICES') {
    const effC = looksSpareOrTool ? 'OPEX' : vRule.c;
    const effD = looksSpareOrTool && vRule.d === 'MACHINES & CAPEX' ? 'MACHINE MAINTENANCE' : vRule.d;
    return fin(vRule.g, vRule.s, effD, effC, vRule.h);
  }
  return fin('U. PROFESSIONAL AND OTHER SERVICES', 'OTHER OPERATING EXPENSE', 'OTHER OPERATING EXPENSE', 'OPEX', 'OTHER EXPENSES');
}

(async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Find every table referencing vendors(id) dynamically so merges never hit FK violations
    const fkCols = await client.query(`
      SELECT tc.table_name, kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'vendors' AND tc.table_schema = 'public'
    `);
    console.log('Tables referencing vendors:', fkCols.rows.map((r) => `${r.table_name}.${r.column_name}`).join(', '));

    // Step 1A: Rename "PREWO REFORM" -> "PREWO-REFORM" per user instruction ("It Prewo-reform keep it like that")
    await client.query(`UPDATE vendors SET canonical_name = 'PREWO-REFORM' WHERE UPPER(canonical_name) = 'PREWO REFORM'`);

    // Step 1B: Safe Duplicate Vendor Merges
    const merges = [
      { dup: 'REFORM', target: 'PREWO-REFORM' },
      { dup: 'N G SALES CORPORAION', target: 'NG SALES CORPORATION' },
      { dup: 'N G SALES CORPORATION', target: 'NG SALES CORPORATION' },
      { dup: 'N.G.SALES CORPORATION', target: 'NG SALES CORPORATION' },
      { dup: 'R C Ventures', target: 'RC VENTURES' },
      { dup: 'A R Traders', target: 'A R TRADERS' },
      { dup: 'JANAN! ENTERPRISES', target: 'JANANI ENTERPRISES' },
      { dup: 'NU-TECH BEARINGS', target: 'NU TECH BEARINGS' },
      { dup: 'OERLIKON BLAZERS COATING INDIA PVT LTD', target: 'OERLIKON BALZERS COATING INDIA PVT LTD' },
      { dup: 'ROYAL TOOLS AGENCIES', target: 'ROYAL TOOL AGENCIES' },
      { dup: 'M/S UCON PT STRUCTURAL SYSTEM PRIVATE LIMITED', target: 'UCON IN-HOUSE CNC UNIT' },
    ];

    let mergedCount = 0;
    for (const m of merges) {
      const dupRes = await client.query('SELECT id, canonical_name FROM vendors WHERE canonical_name = $1 LIMIT 1', [m.dup]);
      const tgtRes = await client.query('SELECT id, canonical_name FROM vendors WHERE canonical_name = $1 LIMIT 1', [m.target]);
      if (!dupRes.rows[0] || !tgtRes.rows[0] || dupRes.rows[0].id === tgtRes.rows[0].id) continue;

      const dupId = dupRes.rows[0].id;
      const tgtId = tgtRes.rows[0].id;

      for (const fk of fkCols.rows) {
        if (fk.table_name === 'vendor_aliases') {
          await client.query(`UPDATE vendor_aliases SET vendor_id = $1 WHERE vendor_id = $2`, [tgtId, dupId]);
        } else {
          await client.query(`UPDATE "${fk.table_name}" SET "${fk.column_name}" = $1 WHERE "${fk.column_name}" = $2`, [tgtId, dupId]);
        }
      }
      // Record alias so future OCR scans automatically map the typo to the canonical vendor
      await client.query(
        `INSERT INTO vendor_aliases (vendor_id, alias_name)
         SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM vendor_aliases WHERE UPPER(alias_name) = UPPER($2))`,
        [tgtId, m.dup]
      );
      await client.query('DELETE FROM vendors WHERE id = $1', [dupId]);
      mergedCount += 1;
      console.log(`Merged "${m.dup}" -> "${m.target}"`);
    }

    // Remove empty garbage rows (0 linked documents)
    for (const junk of ['NOT AVAILABLE', 'TYPE OF WORK']) {
      const jr = await client.query('SELECT id FROM vendors WHERE UPPER(canonical_name) = $1', [junk]);
      if (jr.rows[0]) {
        const cnt = await client.query('SELECT count(*)::int AS c FROM documents WHERE vendor_id = $1', [jr.rows[0].id]);
        if (cnt.rows[0].c === 0) {
          for (const fk of fkCols.rows) {
            await client.query(`DELETE FROM "${fk.table_name}" WHERE "${fk.column_name}" = $1`, [jr.rows[0].id]);
          }
          await client.query('DELETE FROM vendors WHERE id = $1', [jr.rows[0].id]);
          console.log(`Removed garbage vendor row: "${junk}"`);
        }
      }
    }

    // Step 2: Populate city, state, PAN & default A-V Routing Rules on ALL vendors
    const allVendors = await client.query('SELECT * FROM vendors ORDER BY canonical_name');
    const vendorById = new Map();
    for (const v of allVendors.rows) {
      const pan = v.pan || derivePan(v.gstin);
      const state = v.state || deriveState(v.gstin);
      const city = v.city || extractCity(v.address, v.gstin);
      const rule = inferVendorRouting(v.canonical_name, v.vendor_type || v.category);
      const upd = await client.query(
        `UPDATE vendors SET
           pan = COALESCE(pan, $1),
           state = COALESCE(state, $2),
           city = COALESCE(city, $3),
           default_category_group = COALESCE(default_category_group, $4),
           default_sub_category = COALESCE(default_sub_category, $5),
           default_destination_module = COALESCE(default_destination_module, $6),
           default_capex_or_opex = COALESCE(default_capex_or_opex, $7),
           default_costing_head = COALESCE(default_costing_head, $8)
         WHERE id = $9 RETURNING *`,
        [pan, state, city, rule.g, rule.s, rule.d, rule.c, rule.h, v.id]
      );
      vendorById.set(v.id, upd.rows[0]);
    }
    console.log(`Updated routing rules & geo metadata on ${allVendors.rows.length} vendors (merged ${mergedCount} duplicates).`);

    // Step 3: Backfill ALL 544+ Documents (Line-Item A-V Re-Classification + 0% GST DC Fix + Header Auto-Fill)
    const docsRes = await client.query('SELECT id, original_filename, document_type, document_number, document_date, classification_code, destination_module, vendor_id FROM documents');
    const linesRes = await client.query('SELECT * FROM document_line_items ORDER BY document_id, line_no');
    const extsRes = await client.query('SELECT * FROM document_extractions');
    const pagesRes = await client.query('SELECT document_id, string_agg(ocr_text, E\'\\n\' ORDER BY page_no) AS full_text FROM document_pages GROUP BY document_id');

    const linesByDoc = new Map();
    for (const l of linesRes.rows) {
      if (!linesByDoc.has(l.document_id)) linesByDoc.set(l.document_id, []);
      linesByDoc.get(l.document_id).push(l);
    }
    const extsByDoc = new Map();
    for (const e of extsRes.rows) {
      if (!extsByDoc.has(e.document_id)) extsByDoc.set(e.document_id, new Map());
      extsByDoc.get(e.document_id).set(String(e.field_name || '').toLowerCase(), e);
    }
    const ocrByDoc = new Map();
    for (const p of pagesRes.rows) ocrByDoc.set(p.document_id, p.full_text || '');

    let linesUpdated = 0;
    let dcTaxFixed = 0;
    let headerFieldsInsertedOrFilled = 0;

    // Collect batched arrays so all 544+ docs execute in ~5 bulk PostgreSQL roundtrips (~2 seconds!)
    const lineBatch = { ids: [], g: [], s: [], d: [], c: [], h: [], tr: [], ta: [], tot: [] };
    const docBatch = { ids: [], cls: [], dest: [] };
    const extUpdateBatch = { ids: [], vals: [] };
    const extInsertBatch = { docIds: [], names: [], vals: [] };

    for (const doc of docsRes.rows) {
      const v = doc.vendor_id ? vendorById.get(doc.vendor_id) : null;
      const docLines = linesByDoc.get(doc.id) || [];
      const docExts = extsByDoc.get(doc.id) || new Map();
      const ocrText = ocrByDoc.get(doc.id) || '';

      let primaryCategory = null;
      let primaryDest = null;
      let sumCgst = 0, sumSgst = 0, sumIgst = 0, sumTax = 0;

      for (const l of docLines) {
        const desc = l.reviewed_description || l.description || '';
        const taxable = Number(l.reviewed_taxable_amount ?? l.taxable_amount ?? 0);
        const unitRate = Number(l.reviewed_unit_rate ?? l.unit_rate ?? 0);
        const totalAmt = Number(l.reviewed_total_amount ?? l.total_amount ?? taxable);

        const routed = classifyLine3Layer({
          desc,
          docType: doc.document_type,
          docNum: doc.document_number,
          filename: doc.original_filename,
          clsCode: doc.classification_code,
          vendor: v,
          unitRate,
          totalAmount: totalAmt,
        });

        if (!primaryCategory) {
          primaryCategory = routed.g;
          primaryDest = routed.d;
        }

        let taxRate = Number(l.reviewed_tax_rate ?? l.tax_rate ?? 0);
        let cgst = Number(l.reviewed_cgst_amount ?? l.cgst_amount ?? 0);
        let sgst = Number(l.reviewed_sgst_amount ?? l.sgst_amount ?? 0);
        let igst = Number(l.reviewed_igst_amount ?? l.igst_amount ?? 0);
        let taxAmt = Number(l.reviewed_tax_amount ?? l.tax_amount ?? (cgst + sgst + igst));
        let finalTotal = totalAmt;

        if (routed.forceZeroTax && (taxRate > 0 || taxAmt > 0) && cgst === 0 && sgst === 0 && igst === 0) {
          taxRate = 0;
          taxAmt = 0;
          finalTotal = taxable > 0 ? taxable : totalAmt;
          dcTaxFixed += 1;
        }

        sumCgst += cgst;
        sumSgst += sgst;
        sumIgst += igst;
        sumTax += taxAmt;

        lineBatch.ids.push(l.id);
        lineBatch.g.push(routed.g);
        lineBatch.s.push(routed.s);
        lineBatch.d.push(routed.d);
        lineBatch.c.push(routed.c);
        lineBatch.h.push(routed.h);
        lineBatch.tr.push(taxRate);
        lineBatch.ta.push(taxAmt);
        lineBatch.tot.push(finalTotal);
        linesUpdated += 1;
      }

      if (primaryCategory) {
        docBatch.ids.push(doc.id);
        docBatch.cls.push(primaryCategory);
        docBatch.dest.push(primaryDest);
      }

      // Compute auto-fill header values for missing extraction slots
      const vehMatch = ocrText.match(/Vehicle\s*(?:No\.?|Number)\s*[:\-]?\s*([A-Z]{2}[\s\-]?\d{1,2}[\s\-]?[A-Z]{1,3}[\s\-]?\d{3,4})/i) ||
        ocrText.match(/\b((?:TN|KA|AP|TS|KL|MH|GJ|PB|HR|DL)\s?\d{2}\s?[A-Z]{1,3}\s?\d{4})\b/);
      const vehNo = vehMatch?.[1] ? vehMatch[1].replace(/\s+/g, ' ').trim().toUpperCase() : null;

      const dateExt = docExts.get('document_date');
      const docDateEffective = (!isBlank(dateExt?.reviewed_value) ? dateExt.reviewed_value : null) || doc.document_date;
      const fy = computeFY(docDateEffective);

      const autoPairs = {
        financial_year: fy,
        vendor_name: v?.canonical_name || null,
        gstin: v?.gstin || null,
        pan: v?.pan || derivePan(v?.gstin),
        vendor_address: v?.address || null,
        vendor_city: v?.city || extractCity(v?.address, v?.gstin),
        vendor_state: v?.state || deriveState(v?.gstin),
        customer_name: UCON.customerName,
        customer_gstin: UCON.customerGstin,
        bill_to_address: UCON.billToAddress,
        ship_to_address: UCON.shipToAddress,
        place_of_supply: UCON.placeOfSupply,
        vehicle_number: vehNo,
        total_tax_amount: String(Number((sumCgst + sumSgst + sumIgst || sumTax || 0).toFixed(2))),
      };

      for (const [fname, val] of Object.entries(autoPairs)) {
        if (isBlank(val)) continue;
        const existing = docExts.get(fname);
        if (existing) {
          const curVal = existing.reviewed_value || existing.normalized_value || existing.extracted_value;
          if (isBlank(curVal)) {
            extUpdateBatch.ids.push(existing.id);
            extUpdateBatch.vals.push(String(val));
            headerFieldsInsertedOrFilled += 1;
          }
        } else {
          extInsertBatch.docIds.push(doc.id);
          extInsertBatch.names.push(fname);
          extInsertBatch.vals.push(String(val));
          headerFieldsInsertedOrFilled += 1;
        }
      }
    }

    // Execute all 4 bulk UNNEST SQL operations in one transaction (~2 seconds total!)
    if (lineBatch.ids.length > 0) {
      await client.query(
        `UPDATE document_line_items AS dli SET
           category_code = b.g,
           sub_category = b.s,
           destination_module = b.d,
           capex_or_opex = b.c,
           costing_head = b.h,
           process_stage_code = b.h,
           reviewed_category_code = b.g,
           reviewed_sub_category = b.s,
           reviewed_destination_module = b.d,
           reviewed_capex_or_opex = b.c,
           reviewed_costing_head = b.h,
           tax_rate = b.tr,
           reviewed_tax_rate = b.tr,
           tax_amount = b.ta,
           reviewed_tax_amount = b.ta,
           total_amount = b.tot,
           reviewed_total_amount = b.tot
         FROM UNNEST(
           $1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::numeric[], $9::numeric[]
         ) AS b(id, g, s, d, c, h, tr, ta, tot)
         WHERE dli.id = b.id`,
        [lineBatch.ids, lineBatch.g, lineBatch.s, lineBatch.d, lineBatch.c, lineBatch.h, lineBatch.tr, lineBatch.ta, lineBatch.tot]
      );
    }

    if (docBatch.ids.length > 0) {
      await client.query(
        `UPDATE documents AS doc SET
           classification_code = b.cls,
           destination_module = b.dest
         FROM UNNEST($1::uuid[], $2::text[], $3::text[]) AS b(id, cls, dest)
         WHERE doc.id = b.id`,
        [docBatch.ids, docBatch.cls, docBatch.dest]
      );
    }

    if (extUpdateBatch.ids.length > 0) {
      await client.query(
        `UPDATE document_extractions AS de SET
           normalized_value = b.val,
           reviewed_value = b.val,
           confidence = 0.99,
           confidence_status = 'HIGH'
         FROM UNNEST($1::uuid[], $2::text[]) AS b(id, val)
         WHERE de.id = b.id`,
        [extUpdateBatch.ids, extUpdateBatch.vals]
      );
    }

    if (extInsertBatch.docIds.length > 0) {
      await client.query(
        `INSERT INTO document_extractions (document_id, page_no, field_name, extracted_value, normalized_value, reviewed_value, confidence, confidence_status)
         SELECT b.doc_id, 1, b.fname, b.val, b.val, b.val, 0.99, 'HIGH'
         FROM UNNEST($1::uuid[], $2::text[], $3::text[]) AS b(doc_id, fname, val)`,
        [extInsertBatch.docIds, extInsertBatch.names, extInsertBatch.vals]
      );
    }

    await client.query('COMMIT');
    console.log('\n=== BACKFILL COMPLETE ===');
    console.log(`Documents processed: ${docsRes.rows.length}`);
    console.log(`Line items normalized via 3-Layer A-V Engine: ${linesUpdated}`);
    console.log(`Delivery Challans fixed from phantom 18% GST -> 0%: ${dcTaxFixed}`);
    console.log(`Missing header fields auto-filled (FY, GSTIN, PAN, Address, City, State, UCON, GST Total, Vehicle No): ${headerFieldsInsertedOrFilled}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed and rolled back:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
})();
