/**
 * UCON Wedge ERP — 3-Layer Automatic Master Classification (A–V) & Header Auto-Fill Engine
 *
 * Layer 1: Document Type & Tax Gate (e.g. Delivery Challans = 0% GST + WIP/DC destination)
 * Layer 2: Process / Service / Machine-vs-Spare Keyword Priority + Vendor Master Default Rules
 * Layer 3: Header Auto-Derivation (Indian FY, GSTIN -> PAN/State, Address -> City, UCON Company Master, Footer Vehicle/DC/PO)
 */

import { MASTER_CATEGORY_GROUPS, matchCanonicalDocumentType } from './canonical-library';

export const UCON_COMPANY_MASTER = {
  customerName: 'UCON PT STRUCTURAL SYSTEM PVT. LTD.',
  customerGstin: '33AAACU6685L1ZV',
  billToAddress: 'No. 197, 1st Main Road, Nehru Nagar, Rajiv Gandhi Salai (OMR), Kottivakkam, Chennai - 600041, Tamil Nadu',
  shipToAddress: 'No. 197, 1st Main Road, Nehru Nagar, Rajiv Gandhi Salai (OMR), Kottivakkam, Chennai - 600041, Tamil Nadu',
  placeOfSupply: 'Tamil Nadu (33)',
};

export const INDIAN_GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

export interface VendorRoutingProfile {
  canonical_name?: string | null;
  vendor_type?: string | null;
  category?: string | null;
  gstin?: string | null;
  pan?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  default_category_group?: string | null;
  default_sub_category?: string | null;
  default_destination_module?: string | null;
  default_capex_or_opex?: string | null;
  default_costing_head?: string | null;
}

export interface LineRoutingResult {
  categoryCode: string;
  subCategory: string;
  destinationModule: string;
  capexOrOpex: 'CAPEX' | 'OPEX';
  costingHead: string;
  forceZeroTax: boolean;
  ruleMatched: string;
}

/**
 * Computes Indian Financial Year (April 1 – March 31), e.g., "2026-08-06" -> "FY 2026-27".
 */
export function computeIndianFY(dateInput?: string | Date | null): string | null {
  if (!dateInput) return null;
  let year = 0;
  let month = 0;

  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    // Shift UTC midnight timestamps stored by PG in IST (+5:30) cleanly
    const ist = new Date(dateInput.getTime() + 5.5 * 60 * 60 * 1000);
    year = ist.getUTCFullYear();
    month = ist.getUTCMonth() + 1;
  } else {
    const s = String(dateInput).trim();
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (ymd) {
      year = Number(ymd[1]);
      month = Number(ymd[2]);
    } else {
      const dmy = s.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{2,4})/);
      if (dmy) {
        year = Number(dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]);
        month = Number(dmy[2]);
      } else {
        const parsed = new Date(s);
        if (!isNaN(parsed.getTime())) {
          year = parsed.getFullYear();
          month = parsed.getMonth() + 1;
        }
      }
    }
  }

  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endShort}`;
}

export function derivePanFromGstin(gstin?: string | null): string | null {
  const g = String(gstin || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (g.length === 15) return g.slice(2, 12);
  return null;
}

export function deriveStateFromGstin(gstin?: string | null): string | null {
  const g = String(gstin || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (g.length >= 2 && INDIAN_GST_STATE_CODES[g.slice(0, 2)]) {
    return INDIAN_GST_STATE_CODES[g.slice(0, 2)];
  }
  return null;
}

export function extractCityFromAddress(address?: string | null, gstin?: string | null): string | null {
  const addr = String(address || '').toUpperCase();
  const knownCities: Array<[RegExp, string]> = [
    [/\bCH[AE]NNAI\b|\bMADRAS\b|\bPERUNGUDI\b|\bAMBATTUR\b|\bGUINDY\b|\bKOTTIVAKKAM\b|\bORAGADAM\b|\bSRIPERUMBUDUR\b|\bTHIRUMUDIVAKKAM\b|\bPALLAVARAM\b|\bAVADI\b|\bPOONAMALLEE\b|\bPORUR\b|\bEKADUTHANGAL\b|\bTHORAIPAKKAM\b/, 'Chennai'],
    [/\bCOIMBATORE\b|\bPEELAMEDU\b|\bGANAPATHY\b/, 'Coimbatore'],
    [/\bHOSUR\b/, 'Hosur'],
    [/\bTRICHY\b|\bTIRUCHIRAPPALLI\b/, 'Tiruchirappalli'],
    [/\bMADURAI\b/, 'Madurai'],
    [/\bSALEM\b/, 'Salem'],
    [/\bBENGALURU\b|\bBANGALORE\b|\bPEENYA\b/, 'Bengaluru'],
    [/\bLUDHIANA\b/, 'Ludhiana'],
    [/\bRAJKOT\b/, 'Rajkot'],
    [/\bAHMEDABAD\b/, 'Ahmedabad'],
    [/\bVADODARA\b|\bBARODA\b/, 'Vadodara'],
    [/\bSURAT\b/, 'Surat'],
    [/\bPUNE\b|\bPIMPRI\b|\bCHINCHWAD\b/, 'Pune'],
    [/\bMUMBAI\b|\bTHANE\b|\bNAVI MUMBAI\b/, 'Mumbai'],
    [/\bHYDERABAD\b|\bSECUNDERABAD\b/, 'Hyderabad'],
    [/\bNEW DELHI\b|\bDELHI\b/, 'New Delhi'],
    [/\bFARIDABAD\b/, 'Faridabad'],
    [/\bGURUGRAM\b|\bGURGAON\b/, 'Gurugram'],
    [/\bNOIDA\b/, 'Noida'],
    [/\bKOLKATA\b/, 'Kolkata'],
    [/\bPUDUCHERRY\b|\bPONDICHERRY\b/, 'Puducherry'],
  ];

  for (const [rx, city] of knownCities) {
    if (rx.test(addr)) return city;
  }

  // Fallback by GSTIN state if Tamil Nadu Chennai pin (600xxx)
  if (/\b600\s*\d{3}\b/.test(addr)) return 'Chennai';
  if (/\b602\s*\d{3}\b/.test(addr)) return 'Tiruvallur';
  if (/\b603\s*\d{3}\b/.test(addr)) return 'Chengalpattu';
  if (/\b560\s*\d{3}\b/.test(addr)) return 'Bengaluru';
  if (/\b141\s*\d{3}\b/.test(addr)) return 'Ludhiana';
  if (/\b360\s*\d{3}\b/.test(addr)) return 'Rajkot';
  if (deriveStateFromGstin(gstin) === 'Tamil Nadu' && addr.includes('TAMIL')) return 'Chennai';

  return null;
}

/**
 * Extracts Vehicle Number, PO/Work Order Ref, E-Way Bill from raw OCR text when structured fields missed them.
 */
export function extractOcrFooterHints(ocrText?: string | null): {
  vehicleNumber: string | null;
  poNumber: string | null;
  ewayBillNumber: string | null;
} {
  const text = String(ocrText || '');
  if (!text) return { vehicleNumber: null, poNumber: null, ewayBillNumber: null };

  // Indian Vehicle Registration: e.g. TN07 CW 6478, TN 09 AB 1234, KA-01-MG-9999
  const vehMatch =
    text.match(/Vehicle\s*(?:No\.?|Number)\s*[:\-]?\s*([A-Z]{2}[\s\-]?\d{1,2}[\s\-]?[A-Z]{1,3}[\s\-]?\d{3,4})/i) ||
    text.match(/\b((?:TN|KA|AP|TS|KL|MH|GJ|PB|HR|DL|RJ|UP|MP|WB)\s?\d{2}\s?[A-Z]{1,3}\s?\d{4})\b/);
  const vehicleNumber = vehMatch?.[1] ? vehMatch[1].replace(/\s+/g, ' ').trim().toUpperCase() : null;

  const poMatch = text.match(/(?:Your\s*D\.?C\.?\s*No\.?|Work\s*Order\s*No\.?|P\.?O\.?\s*(?:No\.?|Ref))\s*[:\-]?\s*([A-Z0-9\/\-]{3,32})/i);
  const poRaw = poMatch?.[1]?.trim() || null;
  const poNumber = poRaw && !/^(DATE|NO|NUMBER|QTY)$/i.test(poRaw) ? poRaw : null;

  const ewayMatch = text.match(/E[\-\s]?Way\s*Bill\s*(?:No\.?|Number)?\s*[:\-]?\s*(\d{12})/i);
  const ewayBillNumber = ewayMatch?.[1] || null;

  return { vehicleNumber, poNumber, ewayBillNumber };
}

/**
 * Checks whether a document is a Delivery Challan (Sub-Contract DC / Return DC / Dispatch DC).
 */
export function isDeliveryChallanDoc(documentType?: string | null, filename?: string | null, classificationCode?: string | null): boolean {
  const dt = String(documentType || '').toUpperCase();
  const fn = String(filename || '').toUpperCase();
  const cls = String(classificationCode || '').toUpperCase();
  if (dt === 'DC' || dt.includes('DELIVERY') || dt.includes('CHALLAN')) return true;
  if (cls.includes('DELIVERY_CHALLAN') || cls.includes('DELIVERY CHALLAN')) return true;
  if (/\bDC\b|CHALLAN/.test(fn) && !/INVOICE/.test(fn)) return true;
  return false;
}

export function isPoOrWoDoc(documentType?: string | null, filename?: string | null, documentNumber?: string | null): boolean {
  const dt = String(documentType || '').toUpperCase();
  const fn = String(filename || '').toUpperCase();
  const dn = String(documentNumber || '').toUpperCase();
  if (dt === 'PO' || dt === 'WO' || dt.includes('PURCHASE ORDER') || dt.includes('WORK ORDER')) return true;
  if (/\b(PO|WO)\b/.test(fn) || dn.includes('/WO/') || dn.includes('/PO/')) return true;
  return false;
}

/**
 * Default Vendor Routing Matrix by Vendor Name / Vendor Type (Layer 2 baseline for seeding & auto-inference).
 */
export function inferVendorDefaultRouting(vendorName?: string | null, vendorType?: string | null): {
  categoryGroup: string;
  subCategory: string;
  destinationModule: string;
  capexOrOpex: 'CAPEX' | 'OPEX';
  costingHead: string;
} {
  const vn = String(vendorName || '').toUpperCase();
  const vt = String(vendorType || '').toUpperCase();

  // Raw Steel Suppliers
  if (
    vt.includes('STEEL') ||
    /NG\s*SALES|N\.?G\.?\s*SALES|THIRUPATH|MATERIAL\s*POINT|SRINIVASA\s*STEEL/.test(vn)
  ) {
    return {
      categoryGroup: 'A. RAW MATERIAL',
      subCategory: '20MNCR5 RAW MATERIAL',
      destinationModule: 'RAW MATERIAL INVENTORY',
      capexOrOpex: 'OPEX',
      costingHead: 'RAW MATERIAL',
    };
  }

  // Heat Treatment Vendors
  if (vt.includes('HEAT') || /TECH[\-\s]?MAT|UNITHERM|AMBATTUR\s*HEAT/.test(vn)) {
    return {
      categoryGroup: 'J. HEAT TREATMENT',
      subCategory: 'HEAT TREATMENT SERVICE',
      destinationModule: 'PRODUCTION PROCESS COST',
      capexOrOpex: 'OPEX',
      costingHead: 'HEAT TREATMENT',
    };
  }

  // CNC & Rod Cutting Subcontract / In-House
  if (
    vt.includes('CNC MACHINING') ||
    vt.includes('IN-HOUSE') ||
    /SRI\s*MURUGAN|EVERBRIGHT|TOOKER|PREMA\s*ENG|DSM\s*ENG|MSN\s*ENG|MICRO\s*TECH|UCON\s*IN[\-\s]?HOUSE|SHIVALAKSHMI|SHRI\s*OM\s*SHAKTHI/.test(vn)
  ) {
    return {
      categoryGroup: 'K. CHAMFERING AND MACHINING SERVICES',
      subCategory: 'CNC MACHINING SERVICE',
      destinationModule: 'PRODUCTION PROCESS COST',
      capexOrOpex: 'OPEX',
      costingHead: 'CNC',
    };
  }

  // CAPEX Machinery Vendors
  if (/ACE\s*DESIGNERS|ACE\s*MICROMATIC/.test(vn)) {
    return {
      categoryGroup: 'B. CNC MACHINES AND CAPITAL EQUIPMENT',
      subCategory: 'CNC TURNING MACHINE',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }
  if (/PREWO|REFORM/.test(vn)) {
    return {
      categoryGroup: 'C. TAPPING MACHINES AND EQUIPMENT',
      subCategory: 'TAPPING MACHINE',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }
  if (/ACCURATE\s*(?:ENG|AUTO)/.test(vn)) {
    return {
      categoryGroup: 'D. SLITTING MACHINES AND EQUIPMENT',
      subCategory: 'SLITTING MACHINE',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }
  if (/STEEL\s*MAGIC|BHAVYA\s*MACHINE/.test(vn)) {
    return {
      categoryGroup: 'L. GRINDING AND REGRINDING',
      subCategory: 'GRINDING MACHINE',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }
  if (/ASHVEERA|ELGI/.test(vn)) {
    return {
      categoryGroup: 'Q. COOLER AND AIR-CIRCULATION EQUIPMENT',
      subCategory: 'AIR COMPRESSOR',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }
  if (/SYSCON/.test(vn)) {
    return {
      categoryGroup: 'B. CNC MACHINES AND CAPITAL EQUIPMENT',
      subCategory: 'MACHINE ASSET',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
    };
  }

  // Coating / Regrinding
  if (vt.includes('COATING') || /OERLIKON|BALZERS/.test(vn)) {
    return {
      categoryGroup: 'L. GRINDING AND REGRINDING',
      subCategory: 'SLITTING BLADE COATING',
      destinationModule: 'SLITTING TOOLS',
      capexOrOpex: 'OPEX',
      costingHead: 'SLITTING TOOLS',
    };
  }

  // Springs
  if (vt.includes('SPRING') || /GRACE\s*SPRING|VIKING\s*SPRING/.test(vn)) {
    return {
      categoryGroup: 'M. SPRING AND ASSEMBLY',
      subCategory: 'SPRING',
      destinationModule: 'CONSUMABLES',
      capexOrOpex: 'OPEX',
      costingHead: 'SPRING',
    };
  }

  // Coolants / Oils / Lubricants
  if (vt.includes('OIL') || vt.includes('LUBRICAT') || /JANANI|PERFORMANCE\s*PRODUCT|SATHISH\s*LUBRICANT/.test(vn)) {
    return {
      categoryGroup: 'H. COOLANT, OIL, LUBRICATION AND CHEMICALS',
      subCategory: 'CUTTING OIL',
      destinationModule: 'CONSUMABLES',
      capexOrOpex: 'OPEX',
      costingHead: 'CONSUMABLES',
    };
  }

  // Packing / Crates
  if (vt.includes('CRATE') || vt.includes('PACK') || /RC\s*VENTURES|R\s*C\s*VENTURES/.test(vn)) {
    return {
      categoryGroup: 'O. PACKING MATERIALS',
      subCategory: 'PACKING MATERIAL',
      destinationModule: 'PACKING MATERIALS',
      capexOrOpex: 'OPEX',
      costingHead: 'PACKING',
    };
  }

  // Calibration & Testing
  if (/UNIQUE\s*MEASUREMENT|CALIBRAT/.test(vn)) {
    return {
      categoryGroup: 'N. INSPECTION, TESTING AND QUALITY',
      subCategory: 'CALIBRATION SERVICE',
      destinationModule: 'QUALITY & INSPECTION',
      capexOrOpex: 'OPEX',
      costingHead: 'OTHER EXPENSES',
    };
  }

  // Transport & Logistics
  if (/SURYA\s*AARTI|LOGISTIC|TRANSPORT/.test(vn)) {
    return {
      categoryGroup: 'T. TRANSPORTATION AND LOGISTICS',
      subCategory: 'TRANSPORTATION CHARGES',
      destinationModule: 'DISPATCH',
      capexOrOpex: 'OPEX',
      costingHead: 'OTHER EXPENSES',
    };
  }

  // Cutting / Tapping / Slitting Tools Suppliers
  if (
    vt.includes('TOOL') ||
    /A\s*R\s*TRADERS|AR\s*TRADERS|HP\s*TOOLS|INDUSTRIAL\s*MACHINES|NATIONAL\s*TOOLS|NU[\-\s]?TECH|OVS\s*TOOLS|R\.?S\.?\s*TRADERS|ROYAL\s*TOOL|SRINIDHI|TRUTEC|PRECISION\s*MACHINE/.test(vn)
  ) {
    return {
      categoryGroup: 'E. CNC CUTTING TOOLS AND INSERTS',
      subCategory: 'CNC CUTTING INSERT',
      destinationModule: 'CNC TOOLS',
      capexOrOpex: 'OPEX',
      costingHead: 'CNC TOOLS',
    };
  }

  return {
    categoryGroup: 'U. PROFESSIONAL AND OTHER SERVICES',
    subCategory: 'OTHER OPERATING EXPENSE',
    destinationModule: 'OTHER OPERATING EXPENSE',
    capexOrOpex: 'OPEX',
    costingHead: 'OTHER EXPENSES',
  };
}

/**
 * 3-Layer Automatic Line-Item Classifier (A–V Master Library).
 * Priority order guarantees Process/Job-Work words beat Material words (fixing Sri Murugan Bandsaw Cutting DC #5767!),
 * separates CAPEX Machines from OPEX Spares/AMC/Oils on multi-purpose vendors, and forces 0% GST on Delivery Challans.
 */
export function classifyLineWith3LayerEngine(input: {
  description?: string | null;
  currentCategory?: string | null;
  currentSubCategory?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  filename?: string | null;
  classificationCode?: string | null;
  vendor?: VendorRoutingProfile | null;
  unitRate?: number | null;
  totalAmount?: number | null;
}): LineRoutingResult {
  const desc = String(input.description || '').toUpperCase();
  const fn = String(input.filename || '').toUpperCase();
  const vn = String(input.vendor?.canonical_name || '').toUpperCase();
  const vt = String(input.vendor?.vendor_type || input.vendor?.category || '').toUpperCase();
  const dt = String(input.documentType || '').toUpperCase();

  const isDC = isDeliveryChallanDoc(dt, fn, input.classificationCode);
  const isPoWo = isPoOrWoDoc(dt, fn, input.documentNumber);
  const isMtc = dt === 'MTC' || dt === 'TEST_REPORT' || /\bMTC\b|TEST\s*CERTIFICATE|CALIBRATION\s*CERT/i.test(`${desc} ${fn}`);

  const vendorRule =
    input.vendor?.default_category_group
      ? {
          categoryGroup: input.vendor.default_category_group,
          subCategory: input.vendor.default_sub_category || '',
          destinationModule: input.vendor.default_destination_module || 'PURCHASE',
          capexOrOpex: (input.vendor.default_capex_or_opex === 'CAPEX' ? 'CAPEX' : 'OPEX') as 'CAPEX' | 'OPEX',
          costingHead: input.vendor.default_costing_head || 'OTHER EXPENSES',
        }
      : inferVendorDefaultRouting(vn, vt);

  const finalize = (
    categoryCode: string,
    subCategory: string,
    baseDest: string,
    capexOrOpex: 'CAPEX' | 'OPEX',
    costingHead: string,
    ruleMatched: string
  ): LineRoutingResult => {
    let destinationModule = baseDest;

    // Layer 1 Document Type destination overrides (for non-CAPEX operational flows)
    if (isDC && capexOrOpex !== 'CAPEX') {
      if (
        categoryCode.startsWith('K.') ||
        categoryCode.startsWith('J.') ||
        categoryCode.startsWith('I.')
      ) {
        destinationModule = 'WIP INVENTORY';
      } else if (categoryCode.startsWith('A.')) {
        destinationModule = 'RAW MATERIAL INVENTORY';
      } else if (baseDest === 'PURCHASE' || baseDest === 'OTHER OPERATING EXPENSE') {
        destinationModule = 'DELIVERY CHALLAN';
      }
    } else if (isPoWo && capexOrOpex !== 'CAPEX') {
      if (categoryCode.startsWith('K.') || categoryCode.startsWith('J.')) {
        destinationModule = 'WORK ORDER';
      }
    }

    // Ensure subCategory belongs to the chosen A–V group (fallback cleanly if empty)
    const groupObj = MASTER_CATEGORY_GROUPS.find((g) => g.groupName === categoryCode);
    const validSub =
      subCategory && groupObj?.categories.includes(subCategory)
        ? subCategory
        : groupObj?.categories[0] || subCategory || 'GENERAL';

    return {
      categoryCode,
      subCategory: validSub,
      destinationModule,
      capexOrOpex,
      costingHead,
      forceZeroTax: isDC || isMtc,
      ruleMatched,
    };
  };

  // --- LAYER 2 / 3 PRIORITY RULES ---

  // 1. MTC / Quality / Calibration / Testing
  if (isMtc || /CALIBRAT|TEST\s*REPORT|HARDNESS\s*TEST|LOAD\s*TEST|INSPECTION\s*SERVICE|UNIQUE\s*MEASUREMENT/.test(`${desc} ${vn}`)) {
    const sub = /CALIBRAT/.test(`${desc} ${vn}`)
      ? 'CALIBRATION SERVICE'
      : /HARDNESS/.test(desc)
      ? 'HARDNESS TESTING'
      : /MATERIAL\s*TEST|MTC/.test(`${desc} ${fn}`)
      ? 'MATERIAL TESTING'
      : 'QUALITY INSPECTION';
    return finalize('N. INSPECTION, TESTING AND QUALITY', sub, 'QUALITY & INSPECTION', 'OPEX', 'OTHER EXPENSES', 'L2:QUALITY_MTC');
  }

  // 2. Heat Treatment (Process beats Material!)
  if (
    /HEAT\s*TREAT|CASE\s*HARD|CARBURIS|CARBONITRID|TEMPERING|HARDENING|ANNEALING|STRESS\s*RELIEV/.test(desc) ||
    vendorRule.categoryGroup === 'J. HEAT TREATMENT'
  ) {
    const sub = /CASE\s*HARD/.test(desc)
      ? 'CASE HARDENING'
      : /CARBURIS|CARBONITRID/.test(desc)
      ? 'CARBURISING'
      : /TEMPER/.test(desc)
      ? 'TEMPERING'
      : 'HEAT TREATMENT SERVICE';
    return finalize('J. HEAT TREATMENT', sub, 'PRODUCTION PROCESS COST', 'OPEX', 'HEAT TREATMENT', 'L2:HEAT_TREATMENT');
  }

  // 3. Bandsaw Cutting / CNC Subcontract / Chamfering Job-Work (MUST BEAT RAW MATERIAL!)
  const isCuttingOrCncWork =
    /BAND\s*SAW|BANDSAW|CUTTING\s*AND\s*RETURN|ROD\s*CUTTING|END\s*BIT\s*RETURN|CNC\s*MACHIN|CNC\s*TURNING|CHAMFER|JOB\s*WORK|SUB[\-\s]?CONTRACT|WEDGE\s*(?:MACHIN|TURNING|JOB|CUTTING|COMPONENT)|THREADING\s*SERVICE/.test(desc);
  const isCncSubcontractVendor = vendorRule.categoryGroup === 'K. CHAMFERING AND MACHINING SERVICES';

  if (isCuttingOrCncWork || isCncSubcontractVendor) {
    // Exception: if a CNC vendor billed pure scrap sale
    if (/SCRAP\s*SALE|TURNING\s*SCRAP/.test(desc)) {
      return finalize('V. SCRAP AND RECOVERY', 'TURNING SCRAP', 'SCRAP & RECOVERY', 'OPEX', 'SCRAP RECOVERY', 'L3:SCRAP');
    }
    const isRodCutting = /BAND\s*SAW|BANDSAW|CUTTING\s*AND\s*RETURN|ROD\s*CUTTING|END\s*BIT/.test(desc);
    if (isRodCutting) {
      return finalize(
        'K. CHAMFERING AND MACHINING SERVICES',
        '20MNCR5 ROD CUTTING FOR CNC VENDOR',
        'PRODUCTION PROCESS COST',
        'OPEX',
        '20MNCR5 ROD CUTTING FOR CNC VENDOR',
        'L2:ROD_CUTTING_FOR_CNC_VENDOR'
      );
    }
    const sub = /CHAMFER/.test(desc)
      ? 'CHAMFERING SERVICE'
      : /TURNING/.test(desc)
      ? 'CNC TURNING SERVICE'
      : 'CNC MACHINING SERVICE';
    return finalize('K. CHAMFERING AND MACHINING SERVICES', sub, 'PRODUCTION PROCESS COST', 'OPEX', 'CNC', 'L2:CNC_JOBWORK');
  }

  // 4. Coolants, Oils, Lubrication & Chemicals (Check BEFORE multi-purpose machine vendors like Prewo-Reform!)
  if (
    /COOLANT|TAPPING\s*OIL|CUTTING\s*OIL|HYDRAULIC\s*OIL|LUBRICAT|SPINDLE\s*OIL|WAY\s*OIL|GREASE|RUST\s*PREVENT|ANTI[\-\s]?RUST|1305\s*OIL/.test(desc) ||
    vendorRule.categoryGroup === 'H. COOLANT, OIL, LUBRICATION AND CHEMICALS'
  ) {
    const sub = /TAPPING\s*OIL/.test(desc)
      ? 'TAPPING OIL'
      : /COOLANT/.test(desc)
      ? 'CNC COOLANT'
      : /HYDRAULIC/.test(desc)
      ? 'HYDRAULIC OIL'
      : /GREASE/.test(desc)
      ? 'GREASE'
      : /RUST/.test(desc)
      ? 'ANTI-RUST OIL'
      : 'CUTTING OIL';
    return finalize('H. COOLANT, OIL, LUBRICATION AND CHEMICALS', sub, 'CONSUMABLES', 'OPEX', 'CONSUMABLES', 'L2:COOLANT_OIL');
  }

  // 5. Machine AMC / Maintenance / Spares (OPEX — NEVER pollute CAPEX!)
  if (/AMC\b|ANNUAL\s*MAINT|PREVENTIVE\s*MAINT|REPAIR\s*CHARGE|SERVICE\s*CHARGE|SERVICING/.test(`${desc} ${fn}`)) {
    if (/CNC|ACE\s*DESIGNER|LATHE/.test(`${desc} ${vn}`)) {
      return finalize('B. CNC MACHINES AND CAPITAL EQUIPMENT', 'CNC MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L3:MACHINE_AMC_OPEX');
    }
    if (/TAPPING|PREWO|REFORM/.test(`${desc} ${vn}`)) {
      return finalize('C. TAPPING MACHINES AND EQUIPMENT', 'TAPPING MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L3:TAPPING_AMC_OPEX');
    }
    if (/SLIT|SLOT|ACCURATE/.test(`${desc} ${vn}`)) {
      return finalize('D. SLITTING MACHINES AND EQUIPMENT', 'SLITTING MACHINE AMC', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L3:SLITTING_AMC_OPEX');
    }
    return finalize('S. FACTORY MAINTENANCE AND GENERAL CONSUMABLES', 'MAINTENANCE MATERIAL', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L3:MAINTENANCE_OPEX');
  }

  // 6. CAPEX Machinery Detection (Strict CAPEX segregation per Section 34!)
  const amount = Number(input.totalAmount || input.unitRate || 0);
  const looksLikeSpareOrTool =
    /SPARE|SEAL|O[\-\s]?RING|BELT|FILTER|NOZZLE|COLLET|HOLDER|ARBOR|INSERT|BLADE|SAW\b|TAP\b|GAUGE|CUTTER\s*(?:4|3|2|M35|M42|HSS|CARBIDE)/.test(desc) &&
    !/MACHINE|LATHE|CENTRE|CENTER|COMPRESSOR/.test(desc);

  if (!looksLikeSpareOrTool) {
    if (/THREE\s*WAY\s*SLOT|SLOT\s*CUTT(?:ER|ING)\s*MACHINE|SLITTING\s*MACHINE/.test(`${desc} ${fn}`)) {
      return finalize('D. SLITTING MACHINES AND EQUIPMENT', 'THREE WAY SLOT CUTTER MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_SLITTING_MACHINE');
    }
    if (/TAPPING\s*MACHINE|TAP\s*MACHINE|TAPPING\s*AUTO/.test(`${desc} ${fn}`) || (vendorRule.categoryGroup === 'C. TAPPING MACHINES AND EQUIPMENT' && amount >= 25000)) {
      return finalize('C. TAPPING MACHINES AND EQUIPMENT', 'TAPPING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_TAPPING_MACHINE');
    }
    if (/CNC\s*(?:LATHE|TURNING|MACHINE|MACHINING)|TURNING\s*CENTRE|JOBBER|J\s*300|LM\s*20/.test(`${desc} ${fn}`) || (vendorRule.categoryGroup === 'B. CNC MACHINES AND CAPITAL EQUIPMENT' && amount >= 50000)) {
      return finalize('B. CNC MACHINES AND CAPITAL EQUIPMENT', 'CNC TURNING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_CNC_MACHINE');
    }
    if (/(?:RE[\-\s]?GRINDING|GRINDING|CUTTER\s*GRIND|TOOL\s*GRIND|DRILLING)\s*MACHINE/.test(`${desc} ${fn}`) || (/STEEL\s*MAGIC|BHAVYA/.test(vn) && amount >= 25000)) {
      return finalize('L. GRINDING AND REGRINDING', 'GRINDING MACHINE', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_GRINDING_MACHINE');
    }
    if (/COMPRESSOR|ELGI|AIR\s*DRYER|RECEIVER\s*TANK/.test(`${desc} ${fn}`) || /ASHVEERA/.test(vn)) {
      return finalize('Q. COOLER AND AIR-CIRCULATION EQUIPMENT', 'AIR COMPRESSOR', 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_COMPRESSOR');
    }
    if (dt === 'MACHINE_INVOICE' || dt === 'CAPEX' || (vendorRule.capexOrOpex === 'CAPEX' && amount >= 25000)) {
      return finalize(vendorRule.categoryGroup, vendorRule.subCategory, 'MACHINES & CAPEX', 'CAPEX', 'MACHINES & CAPEX', 'L2:CAPEX_VENDOR_MACHINE');
    }
  }

  // 7. Tool Regrinding & PVD Coating (`L` — Strictly Separated: Saw Blade Regrinding vs. Tapping Regrinding!)
  if (/RE[\-\s]?GRIND|SHARPEN|COATING|PVD|TIN\s*COAT|BALINIT|OERLIKON|BALZERS|GRINDING\s*WHEEL|DIAMOND\s*WHEEL/.test(`${desc} ${vn}`)) {
    const isTapRegrind = /\bTAP\b|TAPPING/.test(desc) && !/SLIT|SAW|BLADE|CUTTER/.test(desc);
    const sub = isTapRegrind
      ? 'TAP REGRINDING'
      : /COAT|BALINIT|OERLIKON|BALZERS/.test(`${desc} ${vn}`)
      ? 'SLITTING BLADE COATING'
      : /WHEEL/.test(desc)
      ? 'GRINDING WHEEL'
      : 'SLITTING BLADE REGRINDING';
    const dest = isTapRegrind ? 'TAPPING TOOLS' : 'SLITTING TOOLS';
    const head = isTapRegrind ? 'TAPPING REGRINDING' : 'SAW BLADE REGRINDING';
    return finalize('L. GRINDING AND REGRINDING', sub, dest, 'OPEX', head, isTapRegrind ? 'L2:TAPPING_REGRINDING' : 'L2:SAW_BLADE_REGRINDING');
  }

  // 8. Slitting Saws & Cutters (`G`)
  if (/SLITTING\s*(?:SAW|BLADE|CUTTER)|HSS\s*(?:SAW|CUTTER)|M35|M42|SAW\s*BLADE|SLOTTING\s*CUTTER/.test(desc)) {
    const sub = /M42/.test(desc)
      ? 'M42 SLITTING SAW'
      : /M35/.test(desc)
      ? 'M35 SLITTING SAW'
      : /CARBIDE/.test(desc)
      ? 'CARBIDE SLITTING SAW'
      : /CUTTER/.test(desc)
      ? 'SLITTING CUTTER'
      : 'SLITTING SAW BLADE';
    return finalize('G. SLITTING TOOLS', sub, 'SLITTING TOOLS', 'OPEX', 'SLITTING TOOLS', 'L2:SLITTING_TOOLS');
  }

  // 9. Tapping Tools & Thread Gauges (`F`)
  if (/\bTAP\b|\bTAPS\b|SPIRAL\s*(?:FLUTE|POINT)|FORMING\s*TAP|MACHINE\s*TAP|THREAD\s*(?:PLUG|RING|GAUGE)|GO[\s\/\-]*NO[\s\/\-]*GO|\bGAUGE\b|TAPPING\s*(?:COLLET|CHUCK|HOLDER)/.test(desc)) {
    const sub = /GAUGE|GO[\s\/\-]*NO/.test(desc)
      ? 'THREAD PLUG GAUGE'
      : /COLLET/.test(desc)
      ? 'TAPPING COLLET'
      : /SPIRAL\s*FLUTE/.test(desc)
      ? 'SPIRAL FLUTE TAP'
      : /CARBIDE/.test(desc)
      ? 'CARBIDE TAP'
      : 'MACHINE TAP';
    return finalize('F. TAPPING TOOLS AND GAUGES', sub, 'TAPPING TOOLS', 'OPEX', 'TAPPING TOOLS', 'L2:TAPPING_TOOLS');
  }

  // 10. CNC Cutting Tools & Inserts (`E`)
  if (/INSERT|CARBIDE|CNMG|DNMG|TNMG|VNMG|WNMG|CCMT|DCMT|VBMT|SPMG|BORING\s*BAR|TOOL\s*HOLDER|DRILL|END\s*MILL|REAMER|GROOVING|PARTING|THREADING\s*TOOL/.test(desc)) {
    const sub = /HOLDER/.test(desc)
      ? 'TOOL HOLDER'
      : /BORING/.test(desc)
      ? 'BORING BAR'
      : /DRILL/.test(desc)
      ? 'CARBIDE DRILL'
      : /END\s*MILL/.test(desc)
      ? 'END MILL'
      : /CARBIDE/.test(desc)
      ? 'CARBIDE INSERT'
      : 'CNC CUTTING INSERT';
    return finalize('E. CNC CUTTING TOOLS AND INSERTS', sub, 'CNC TOOLS', 'OPEX', 'CNC TOOLS', 'L2:CNC_TOOLS');
  }

  // 11. Wedge Springs (`M`)
  if (/SPRING|CIRCLIP|WIRE\s*RING|LOCK\s*RING/.test(desc) || vendorRule.categoryGroup === 'M. SPRING AND ASSEMBLY') {
    const sub = /CIRCLIP/.test(desc) ? 'CIRCLIP' : 'SPRING';
    return finalize('M. SPRING AND ASSEMBLY', sub, 'CONSUMABLES', 'OPEX', 'SPRING', 'L2:SPRINGS');
  }

  // 12. Packing Materials & Crates (`O`)
  if (/CRATE|CARTON|CORRUGATED|PALLET|POLY\s*BAG|PLASTIC\s*BAG|SHRINK\s*FILM|PACKING|STRAPPING|LABEL|STICKER/.test(desc) || vendorRule.categoryGroup === 'O. PACKING MATERIALS') {
    const sub = /CARTON/.test(desc)
      ? 'CARTON BOX'
      : /POLY|PLASTIC/.test(desc)
      ? 'POLY BAG'
      : /PACKING\s*CHARGE/.test(desc)
      ? 'PACKING CHARGES'
      : 'PACKING MATERIAL';
    return finalize('O. PACKING MATERIALS', sub, 'PACKING MATERIALS', 'OPEX', 'PACKING', 'L2:PACKING');
  }

  // 13. Transport & Freight (`T`)
  if (/FREIGHT|TRANSPORT|LOGISTIC|COURIER|LOADING\s*CHARGE|UNLOADING\s*CHARGE|DELIVERY\s*CHARGE/.test(desc) || vendorRule.categoryGroup === 'T. TRANSPORTATION AND LOGISTICS') {
    const sub = /FREIGHT/.test(desc) ? 'FREIGHT CHARGES' : /COURIER/.test(desc) ? 'COURIER CHARGES' : 'TRANSPORTATION CHARGES';
    return finalize('T. TRANSPORTATION AND LOGISTICS', sub, 'DISPATCH', 'OPEX', 'OTHER EXPENSES', 'L2:TRANSPORT');
  }

  // 14. Raw Steel (`A`) — Only reached after Cutting/CNC/Heat Treatment/Tools/Machines are ruled out!
  if (
    vendorRule.categoryGroup === 'A. RAW MATERIAL' ||
    /20\s*MN\s*CR\s*5|20MNCR5|ROUND\s*BAR|BLACK\s*BAR|BRIGHT\s*BAR|ALLOY\s*STEEL|EN19|EN24|BILLET|STEEL\s*(?:ROD|BAR|PLATE|SHEET)/.test(desc)
  ) {
    const sub = /20\s*MN\s*CR\s*5|20MNCR5/.test(desc)
      ? '20MNCR5 RAW MATERIAL'
      : /ROUND\s*BAR|BLACK\s*BAR|BRIGHT\s*BAR/.test(desc)
      ? 'ROUND BAR'
      : 'ALLOY STEEL';
    return finalize('A. RAW MATERIAL', sub, 'RAW MATERIAL INVENTORY', 'OPEX', 'RAW MATERIAL', 'L2:RAW_MATERIAL');
  }

  // 15. Electrical / Safety / Factory Maintenance
  if (/CABLE|SWITCH|SENSOR|MCB|MCCB|CONTACTOR|RELAY|LED\s*LIGHT|UPS|BATTERY|ELECTRICAL/.test(desc)) {
    return finalize('P. ELECTRICAL AND UTILITY ITEMS', 'ELECTRICAL ACCESSORY', 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L2:ELECTRICAL');
  }
  if (/SAFETY\s*(?:SHOE|HELMET|GOGGLE|GLOVE)|HAND\s*GLOVE|FIRE\s*EXTINGUISHER|PPE/.test(desc)) {
    return finalize('R. SAFETY AND PERSONAL PROTECTIVE EQUIPMENT', 'PPE CONSUMABLE', 'CONSUMABLES', 'OPEX', 'OTHER EXPENSES', 'L2:SAFETY_PPE');
  }
  if (/BEARING|BOLT|NUT|WASHER|SCREW|V[\-\s]?BELT|HOSE|PIPE|VALVE|HARDWARE|WASTE\s*CLOTH|FASTENER/.test(desc)) {
    const sub = /BEARING/.test(desc) ? 'BEARING' : /BELT/.test(desc) ? 'BELT' : 'HARDWARE MATERIAL';
    return finalize('S. FACTORY MAINTENANCE AND GENERAL CONSUMABLES', sub, 'MACHINE MAINTENANCE', 'OPEX', 'OTHER EXPENSES', 'L2:MAINTENANCE_HARDWARE');
  }

  // 16. Vendor Master Default Rule Fallback (honors explicit user-configured routing!)
  if (vendorRule.categoryGroup && vendorRule.categoryGroup !== 'U. PROFESSIONAL AND OTHER SERVICES') {
    const effCapex: 'CAPEX' | 'OPEX' = looksLikeSpareOrTool ? 'OPEX' : vendorRule.capexOrOpex;
    const effDest = looksLikeSpareOrTool && vendorRule.destinationModule === 'MACHINES & CAPEX'
      ? 'MACHINE MAINTENANCE'
      : vendorRule.destinationModule;
    return finalize(vendorRule.categoryGroup, vendorRule.subCategory, effDest, effCapex, vendorRule.costingHead, 'L2:VENDOR_MASTER_DEFAULT');
  }

  // 17. Clean Canonical Fallback
  return finalize('U. PROFESSIONAL AND OTHER SERVICES', 'OTHER OPERATING EXPENSE', 'OTHER OPERATING EXPENSE', 'OPEX', 'OTHER EXPENSES', 'L3:DEFAULT');
}

/**
 * Computes auto-filled header field map for any document using DB header + Vendor Master + UCON Master + OCR footer hints.
 */
export function buildAutoFilledHeaderMap(params: {
  document: any;
  vendor?: VendorRoutingProfile | null;
  existingFields?: Array<{ field_name: string; extracted_value?: string | null; normalized_value?: string | null; reviewed_value?: string | null; confidence?: number; confidence_status?: string; id?: string }>;
  ocrText?: string | null;
  lines?: Array<{ taxable_amount?: any; cgst_amount?: any; sgst_amount?: any; igst_amount?: any; tax_amount?: any; total_amount?: any }>;
}): Record<string, { value: string; source: 'OCR' | 'AUTO_VENDOR' | 'AUTO_CALC' | 'AUTO_UCON'; confidence: number }> {
  const { document: doc, vendor, existingFields = [], ocrText, lines = [] } = params;

  const isBlank = (v: any) => {
    if (v === null || v === undefined) return true;
    const s = String(v).trim();
    if (!s) return true;
    return ['NOT AVAILABLE', 'NEEDS REVIEW', 'NULL', 'UNDEFINED', 'N/A'].includes(s.toUpperCase());
  };

  const map: Record<string, { value: string; source: 'OCR' | 'AUTO_VENDOR' | 'AUTO_CALC' | 'AUTO_UCON'; confidence: number }> = {};

  // 1. Seed with existing non-blank extracted/reviewed fields
  for (const f of existingFields) {
    const key = String(f.field_name || '').toUpperCase();
    const raw = !isBlank(f.reviewed_value)
      ? f.reviewed_value
      : !isBlank(f.normalized_value)
      ? f.normalized_value
      : !isBlank(f.extracted_value)
      ? f.extracted_value
      : null;
    if (raw !== null && raw !== undefined) {
      map[key] = { value: String(raw).trim(), source: 'OCR', confidence: Number(f.confidence || 0.92) };
    }
  }

  const setIfMissing = (key: string, val: string | null | undefined, source: 'AUTO_VENDOR' | 'AUTO_CALC' | 'AUTO_UCON', confidence = 0.99) => {
    if (!map[key] && val !== null && val !== undefined && !isBlank(val)) {
      map[key] = { value: String(val).trim(), source, confidence };
    }
  };

  // 2. Core Document Identification
  const docTypeResolved = matchCanonicalDocumentType(map['DOCUMENT_TYPE']?.value || doc?.document_type || doc?.classification_code);
  map['DOCUMENT_TYPE'] = { value: docTypeResolved, source: map['DOCUMENT_TYPE']?.source || 'AUTO_CALC', confidence: 0.98 };

  setIfMissing('DOCUMENT_NUMBER', doc?.document_number || map['INVOICE_NUMBER']?.value || map['DC_NUMBER']?.value, 'AUTO_CALC', 0.96);

  let docDateStr = map['DOCUMENT_DATE']?.value || null;
  if (!docDateStr && doc?.document_date) {
    const dt = new Date(doc.document_date);
    if (!isNaN(dt.getTime())) {
      const ist = new Date(dt.getTime() + 5.5 * 60 * 60 * 1000);
      docDateStr = ist.toISOString().slice(0, 10);
      map['DOCUMENT_DATE'] = { value: docDateStr, source: 'AUTO_CALC', confidence: 0.98 };
    }
  }

  // Auto-calculate Indian Financial Year from Document Date
  const fy = computeIndianFY(docDateStr || doc?.document_date);
  setIfMissing('FINANCIAL_YEAR', fy, 'AUTO_CALC', 1.0);

  // 3. Vendor Master Auto-Pull
  const vName = vendor?.canonical_name || doc?.vendor_name || map['VENDOR_NAME']?.value;
  setIfMissing('VENDOR_NAME', vName, 'AUTO_VENDOR', 0.99);

  const gstin = map['GSTIN']?.value || map['VENDOR_GSTIN']?.value || vendor?.gstin;
  if (gstin && !isBlank(gstin)) {
    const cleanGstin = String(gstin).trim().toUpperCase();
    setIfMissing('GSTIN', cleanGstin, 'AUTO_VENDOR', 0.99);
  }
  const effectiveGstin = map['GSTIN']?.value || vendor?.gstin || null;

  const pan = vendor?.pan || derivePanFromGstin(effectiveGstin);
  setIfMissing('PAN', pan, 'AUTO_VENDOR', 0.99);

  const address = vendor?.address || null;
  setIfMissing('VENDOR_ADDRESS', address, 'AUTO_VENDOR', 0.98);

  const effectiveAddress = map['VENDOR_ADDRESS']?.value || address;
  const city = vendor?.city || extractCityFromAddress(effectiveAddress, effectiveGstin);
  setIfMissing('VENDOR_CITY', city, 'AUTO_VENDOR', 0.95);

  const state = vendor?.state || deriveStateFromGstin(effectiveGstin);
  setIfMissing('VENDOR_STATE', state, 'AUTO_VENDOR', 0.99);

  // 4. UCON Fixed Company Master (Customer / Bill-To / Ship-To / Place of Supply)
  setIfMissing('CUSTOMER_NAME', UCON_COMPANY_MASTER.customerName, 'AUTO_UCON', 1.0);
  setIfMissing('CUSTOMER_GSTIN', UCON_COMPANY_MASTER.customerGstin, 'AUTO_UCON', 1.0);
  setIfMissing('BILL_TO_ADDRESS', UCON_COMPANY_MASTER.billToAddress, 'AUTO_UCON', 1.0);
  setIfMissing('SHIP_TO_ADDRESS', UCON_COMPANY_MASTER.shipToAddress, 'AUTO_UCON', 1.0);
  setIfMissing('PLACE_OF_SUPPLY', UCON_COMPANY_MASTER.placeOfSupply, 'AUTO_UCON', 1.0);

  // 5. Raw OCR Footer Hints (Vehicle No, PO / Work Order Ref, E-Way Bill)
  const hints = extractOcrFooterHints(ocrText);
  setIfMissing('VEHICLE_NUMBER', hints.vehicleNumber, 'AUTO_CALC', 0.9);
  setIfMissing('PO_NUMBER', hints.poNumber, 'AUTO_CALC', 0.88);
  setIfMissing('E_WAY_BILL_NUMBER', hints.ewayBillNumber, 'AUTO_CALC', 0.92);

  // 6. Financial Auto-Calculations (Sum lines & compute GST Total cleanly!)
  const isDC = isDeliveryChallanDoc(docTypeResolved, doc?.original_filename, doc?.classification_code);
  const lineTaxableSum = lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0);
  const lineCgstSum = lines.reduce((s, l) => s + (Number(l.cgst_amount) || 0), 0);
  const lineSgstSum = lines.reduce((s, l) => s + (Number(l.sgst_amount) || 0), 0);
  const lineIgstSum = lines.reduce((s, l) => s + (Number(l.igst_amount) || 0), 0);
  const lineTotalSum = lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0);

  if (lineTaxableSum > 0) setIfMissing('TAXABLE_VALUE', lineTaxableSum.toFixed(2), 'AUTO_CALC', 0.96);

  const cgstNum = map['CGST_AMOUNT'] ? Number(map['CGST_AMOUNT'].value) || 0 : isDC ? 0 : lineCgstSum;
  const sgstNum = map['SGST_AMOUNT'] ? Number(map['SGST_AMOUNT'].value) || 0 : isDC ? 0 : lineSgstSum;
  const igstNum = map['IGST_AMOUNT'] ? Number(map['IGST_AMOUNT'].value) || 0 : isDC ? 0 : lineIgstSum;

  setIfMissing('CGST_AMOUNT', String(Number(cgstNum.toFixed(2))), 'AUTO_CALC', 0.98);
  setIfMissing('SGST_AMOUNT', String(Number(sgstNum.toFixed(2))), 'AUTO_CALC', 0.98);
  setIfMissing('IGST_AMOUNT', String(Number(igstNum.toFixed(2))), 'AUTO_CALC', 0.98);

  const gstTotal = Number((cgstNum + sgstNum + igstNum).toFixed(2));
  setIfMissing('TOTAL_TAX_AMOUNT', String(gstTotal), 'AUTO_CALC', 0.99);

  if (!map['TOTAL_INVOICE_AMOUNT']) {
    const taxableNum = Number(map['TAXABLE_VALUE']?.value || lineTaxableSum || 0);
    const computedTotal = lineTotalSum > 0 ? lineTotalSum : taxableNum + gstTotal;
    if (computedTotal > 0) {
      setIfMissing('TOTAL_INVOICE_AMOUNT', String(Number(computedTotal.toFixed(2))), 'AUTO_CALC', 0.96);
    }
  }

  return map;
}
