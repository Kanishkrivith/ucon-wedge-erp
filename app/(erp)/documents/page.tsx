'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import {
  MASTER_CATEGORY_GROUPS,
  ERP_DESTINATION_MODULES,
  MASTER_COSTING_HEADS,
  CANONICAL_HEADER_FIELDS,
  CanonicalHeaderFieldDef,
  CANONICAL_DOCUMENT_TYPES,
  matchCanonicalDocumentType,
} from '@/lib/ai/canonical-library';
import {
  classifyLineWith3LayerEngine,
  computeIndianFY,
  isDeliveryChallanDoc,
} from '@/lib/ai/routing-engine';

interface EditableLineItem {
  id: string;
  lineNo: number;
  description: string;
  partNumber: string;
  hsnCode: string;
  quantity: number | string;
  unit: string;
  unitRate: number | string;
  discount: number | string;
  taxableAmount: number | string;
  taxRate: number | string;
  cgstAmount: number | string;
  sgstAmount: number | string;
  igstAmount: number | string;
  taxAmount: number | string;
  totalAmount: number | string;
  categoryCode: string;
  subCategory: string;
  processStageCode: string;
  destinationModule: string;
  capexOrOpex: 'CAPEX' | 'OPEX';
  costingHead: string;
  confidence: number;
  confidenceStatus: string;
  reviewStatus: 'PENDING REVIEW' | 'VERIFIED';
}

interface EditableHeaderField {
  fieldCode: string;
  fieldName: string;
  displayLabel: string;
  section: string;
  required: boolean;
  optional?: boolean;
  autoSource?: 'OCR' | 'AUTO_VENDOR' | 'AUTO_CALC' | 'AUTO_UCON';
  value: string;
  reviewedValue: string;
  confidence: number;
  confidenceStatus: string;
  id?: string;
}

export default function DocumentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [editableFields, setEditableFields] = useState<EditableHeaderField[]>([]);
  const [editableLines, setEditableLines] = useState<EditableLineItem[]>([]);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'LINES' | 'HEADER' | 'OCR_TEXT' | 'ALL'>('LINES');
  const [linesViewMode, setLinesViewMode] = useState<'CARDS' | 'TABLE'>('CARDS');
  const [viewLayout, setViewLayout] = useState<'SPLIT' | 'FULL'>('SPLIT');
  const [previewDocType, setPreviewDocType] = useState<'ORIGINAL' | 'OCR_TEXT'>('ORIGINAL');
  const [splitRatio, setSplitRatio] = useState<'35_65' | '45_55' | '50_50' | '60_40'>('45_55');
  const [imageZoom, setImageZoom] = useState<number>(100);
  const [imageRotation, setImageRotation] = useState<number>(0);
  const [lineFilter, setLineFilter] = useState('');
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [activeHeaderTab, setActiveHeaderTab] = useState<'ALL' | 'VENDOR' | 'DOCUMENT' | 'FINANCIAL'>('ALL');
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [q, setQ] = useState('');
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [activePage, setActivePage] = useState(1);
  const [message, setMessage] = useState('');

  // Folder & Multi-PDF Bulk Upload state
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [queuedFolderName, setQueuedFolderName] = useState<string>('');
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    total: number;
    done: number;
    uploaded: number;
    skipped: number;
    failed: number;
    currentFile: string;
    logs: { name: string; status: 'OK' | 'DUP' | 'ERR'; detail: string }[];
  }>({ active: false, total: 0, done: 0, uploaded: 0, skipped: 0, failed: 0, currentFile: '', logs: [] });

  // Explorer layout state (Left Entity Icons + Right Nested List-Within-List / Card Grid)
  const [activeEntity, setActiveEntity] = useState<string>('ALL');
  const [explorerLayout, setExplorerLayout] = useState<'NESTED' | 'CARDS'>('NESTED');
  const [expandedVendors, setExpandedVendors] = useState<Record<string, boolean>>({});

  const folderInputRef = useRef<HTMLInputElement>(null);
  const multiFileInputRef = useRef<HTMLInputElement>(null);
  const rightPaneScrollRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLElement>(null);

  const cleanDocName = (name?: string | null): string => {
    const raw = String(name || '').trim();
    if (!raw) return 'Document';
    const parts = raw.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || raw;
  };

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/documents');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load documents');
      setRows(data.rows || []);
      setStats(data.stats || {});
    } catch (err: any) {
      setMessage(err.message || 'Unable to load documents');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // Zero-latency in-memory Blob URL created whenever detail.document.file_data changes
  useEffect(() => {
    if (!detail?.document?.file_data) {
      setBlobUrl(null);
      return;
    }
    try {
      const filename = detail.document.original_filename || '';
      const ext = filename.toLowerCase().split('.').pop();
      let mime = detail.document.mime_type || 'application/pdf';
      if (ext === 'pdf') mime = 'application/pdf';
      else if (ext === 'jpg' || ext === 'jpeg') mime = 'image/jpeg';
      else if (ext === 'png') mime = 'image/png';
      else if (ext === 'webp') mime = 'image/webp';

      const byteChars = atob(detail.document.file_data);
      const byteNumbers = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteNumbers], { type: mime });
      const url = URL.createObjectURL(blob);
      setBlobUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    } catch (e) {
      console.warn('Could not create Blob URL:', e);
      setBlobUrl(null);
    }
  }, [detail]);

  const isPdf = useMemo(() => {
    const fn = (detail?.document?.original_filename || '').toLowerCase();
    const mime = (detail?.document?.mime_type || '').toLowerCase();
    return fn.endsWith('.pdf') || mime.includes('pdf');
  }, [detail]);

  const fileSourceUrl = blobUrl || (selected?.id ? `/api/documents/file?id=${selected.id}` : '');

  async function openDoc(d: any) {
    setSelected(d);
    setMessage('');
    setActiveWorkspaceTab('LINES'); // Default active tab is Line-Level Routing Table
    setLinesViewMode('CARDS');
    setPreviewDocType('ORIGINAL');
    setImageZoom(100);
    setImageRotation(0);
    setLineFilter('');
    setSelectedLineId(null);
    setTimeout(() => {
      viewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    try {
      const res = await fetch(`/api/documents?id=${d.id}`);
      const data = await res.json();
      setDetail(data);

      // Map extractions against Streamlined Canonical Library + Server Auto-Fill (FY, Vendor Master, UCON Master, GST Total)
      const fieldMap = new Map<string, any>();
      (data.fields || []).forEach((f: any) => {
        fieldMap.set(f.field_name?.toLowerCase(), f);
      });
      const autoHeaders: Record<string, { value: string; source: 'OCR' | 'AUTO_VENDOR' | 'AUTO_CALC' | 'AUTO_UCON'; confidence: number }> =
        data.autoFilledHeaders || {};

      const fields: EditableHeaderField[] = CANONICAL_HEADER_FIELDS.map((def: CanonicalHeaderFieldDef) => {
        const found = fieldMap.get(def.fieldCode.toLowerCase());
        const rawVal = found?.reviewed_value || found?.normalized_value || found?.extracted_value;
        const hasDbVal = rawVal && !['NOT AVAILABLE', 'NEEDS REVIEW', 'NULL', 'N/A'].includes(String(rawVal).trim().toUpperCase()) && String(rawVal).trim() !== '';
        const autoHit = autoHeaders[def.fieldCode];

        let valStr = hasDbVal ? String(rawVal).trim() : (autoHit?.value ? String(autoHit.value).trim() : '');
        const autoSource = hasDbVal ? 'OCR' : autoHit?.source;

        // If field is DOCUMENT_TYPE, auto-resolve to official canonical type
        if (def.fieldCode === 'DOCUMENT_TYPE') {
          const rawDocType = valStr || data.document?.classification_code || data.document?.document_type;
          valStr = matchCanonicalDocumentType(rawDocType);
        }

        const effectiveConf = hasDbVal
          ? Number(found?.confidence || 0.92)
          : autoHit
          ? Number(autoHit.confidence || 0.98)
          : def.fieldCode === 'DOCUMENT_TYPE' && valStr
          ? 0.98
          : 0.5;

        return {
          fieldCode: def.fieldCode,
          fieldName: def.fieldCode.toLowerCase(),
          displayLabel: def.displayLabel,
          section: def.section,
          required: def.required || false,
          optional: def.optional || false,
          autoSource,
          value: valStr,
          reviewedValue: valStr,
          confidence: effectiveConf,
          confidenceStatus: valStr ? (effectiveConf >= 0.85 ? 'HIGH' : 'MEDIUM') : 'LOW',
          id: found?.id,
        };
      });
      setEditableFields(fields);

      const isDC = isDeliveryChallanDoc(
        data.document?.document_type,
        data.document?.original_filename,
        data.document?.classification_code
      );

      // Map line items with full canonical schema (respecting 0% GST on Delivery Challans!)
      const lines: EditableLineItem[] = (data.lines || []).map((l: any, idx: number) => {
        const desc = l.reviewed_description || l.description || '';
        const rawCat = l.reviewed_category_code || l.category_code || 'U. PROFESSIONAL AND OTHER SERVICES';
        const subCat = l.reviewed_sub_category || l.sub_category || '';
        const qty = l.reviewed_quantity ?? l.quantity ?? 1;
        const rate = l.reviewed_unit_rate ?? l.unit_rate ?? 0;
        const discount = l.reviewed_discount ?? l.discount ?? 0;
        const taxable = l.reviewed_taxable_amount ?? l.taxable_amount ?? (Number(qty) * Number(rate) - Number(discount));
        const cgst = isDC ? 0 : Number(l.reviewed_cgst_amount ?? l.cgst_amount ?? 0);
        const sgst = isDC ? 0 : Number(l.reviewed_sgst_amount ?? l.sgst_amount ?? 0);
        const igst = isDC ? 0 : Number(l.reviewed_igst_amount ?? l.igst_amount ?? 0);
        const rawTaxRate = l.reviewed_tax_rate ?? l.tax_rate;
        const taxRate = isDC ? 0 : (rawTaxRate !== null && rawTaxRate !== undefined ? Number(rawTaxRate) : (cgst + sgst + igst > 0 ? 18 : 0));
        const tax = isDC ? 0 : Number(l.reviewed_tax_amount ?? l.tax_amount ?? (cgst + sgst + igst));
        const total = isDC ? Number(taxable) : Number(l.reviewed_total_amount ?? l.total_amount ?? (Number(taxable) + tax));

        return {
          id: l.id || `line-${idx + 1}`,
          lineNo: l.line_no || (idx + 1),
          description: desc,
          partNumber: l.reviewed_part_number || l.part_number || '',
          hsnCode: l.reviewed_hsn_code || l.hsn_code || '',
          quantity: Number(qty),
          unit: l.reviewed_unit || l.unit || 'NOS',
          unitRate: Number(rate),
          discount: Number(discount),
          taxableAmount: Number(taxable),
          taxRate: Number(taxRate),
          cgstAmount: Number(cgst),
          sgstAmount: Number(sgst),
          igstAmount: Number(igst),
          taxAmount: Number(tax),
          totalAmount: Number(total),
          categoryCode: rawCat,
          subCategory: subCat,
          processStageCode: l.process_stage_code || l.costing_head || 'GENERAL',
          destinationModule: l.reviewed_destination_module || l.destination_module || 'PURCHASE',
          capexOrOpex: (l.reviewed_capex_or_opex || l.capex_or_opex || (rawCat.includes('MACHINE') ? 'CAPEX' : 'OPEX')) as 'CAPEX' | 'OPEX',
          costingHead: l.reviewed_costing_head || l.costing_head || 'OTHER EXPENSES',
          confidence: Number(l.confidence || 0.95),
          confidenceStatus: l.confidence_status || 'HIGH',
          reviewStatus: (l.review_status || 'PENDING REVIEW') as 'PENDING REVIEW' | 'VERIFIED',
        };
      });
      setEditableLines(lines);
    } catch (err: any) {
      setMessage('Failed to load document details.');
    }
  }

  // Recalculate line amounts automatically on value edits
  function updateLineCalculation(index: number, patch: Partial<EditableLineItem>) {
    const next = [...editableLines];
    const current = { ...next[index], ...patch };

    const qty = Math.max(0, Number(current.quantity) || 0);
    const rate = Math.max(0, Number(current.unitRate) || 0);
    const discount = Math.max(0, Number(current.discount) || 0);
    const taxable = Math.max(0, qty * rate - discount);
    current.taxableAmount = Number(taxable.toFixed(2));

    const taxRate = Math.max(0, Number(current.taxRate) || 0);
    const isInterstate = Number(current.igstAmount) > 0 || (Number(current.cgstAmount) === 0 && Number(current.sgstAmount) === 0);

    if (isInterstate) {
      const igst = (taxable * taxRate) / 100;
      current.igstAmount = Number(igst.toFixed(2));
      current.cgstAmount = 0;
      current.sgstAmount = 0;
      current.taxAmount = Number(igst.toFixed(2));
    } else {
      const halfTax = (taxable * (taxRate / 2)) / 100;
      current.cgstAmount = Number(halfTax.toFixed(2));
      current.sgstAmount = Number(halfTax.toFixed(2));
      current.igstAmount = 0;
      current.taxAmount = Number((halfTax * 2).toFixed(2));
    }

    current.totalAmount = Number((taxable + Number(current.taxAmount)).toFixed(2));
    next[index] = current;
    setEditableLines(next);
  }

  // Sync Category Group change with default destination, accounting head, and sub-category
  function handleCategoryGroupChange(index: number, groupName: string) {
    const group = MASTER_CATEGORY_GROUPS.find((g) => g.groupName === groupName);
    const next = [...editableLines];
    next[index] = {
      ...next[index],
      categoryCode: groupName,
      subCategory: group?.categories[0] || '',
      destinationModule: group?.defaultDestination || 'PURCHASE',
      costingHead: group?.defaultCostingHead || 'OTHER EXPENSES',
      capexOrOpex: group?.defaultAccounting || 'OPEX',
    };
    setEditableLines(next);
  }

  function handleAutoApplyRoutingRules() {
    if (!detail?.document || editableLines.length === 0) return;
    const docTypeVal = editableFields.find((f) => f.fieldCode === 'DOCUMENT_TYPE')?.reviewedValue || detail.document.document_type;
    const docNumVal = editableFields.find((f) => f.fieldCode === 'DOCUMENT_NUMBER')?.reviewedValue || detail.document.document_number;
    const next = editableLines.map((line) => {
      const routed = classifyLineWith3LayerEngine({
        description: line.description,
        currentCategory: line.categoryCode,
        currentSubCategory: line.subCategory,
        documentType: docTypeVal,
        documentNumber: docNumVal,
        filename: detail.document.original_filename,
        classificationCode: detail.document.classification_code,
        vendor: detail.vendorProfile,
        unitRate: Number(line.unitRate || 0),
        totalAmount: Number(line.totalAmount || 0),
      });
      const taxable = Number(line.taxableAmount || 0);
      return {
        ...line,
        categoryCode: routed.categoryCode,
        subCategory: routed.subCategory,
        destinationModule: routed.destinationModule,
        capexOrOpex: routed.capexOrOpex,
        costingHead: routed.costingHead,
        processStageCode: routed.costingHead,
        ...(routed.forceZeroTax
          ? { taxRate: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, taxAmount: 0, totalAmount: taxable }
          : {}),
      };
    });
    setEditableLines(next);
    setMessage('✓ Applied 3-Layer A–V Master Routing & Tax rules to all line items. Click "Save Changes" to persist.');
  }

  function handleAddLine() {
    const newLine: EditableLineItem = {
      id: `new-${Date.now()}`,
      lineNo: editableLines.length + 1,
      description: 'NEW LINE ITEM',
      partNumber: '',
      hsnCode: '',
      quantity: 1,
      unit: 'NOS',
      unitRate: 0,
      discount: 0,
      taxableAmount: 0,
      taxRate: 18,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxAmount: 0,
      totalAmount: 0,
      categoryCode: 'B. CNC MACHINES AND CAPITAL EQUIPMENT',
      subCategory: 'CNC LATHE MACHINE',
      processStageCode: 'MACHINES & CAPEX',
      destinationModule: 'MACHINES & CAPEX',
      capexOrOpex: 'CAPEX',
      costingHead: 'MACHINES & CAPEX',
      confidence: 1.0,
      confidenceStatus: 'HIGH',
      reviewStatus: 'VERIFIED',
    };
    setEditableLines([...editableLines, newLine]);
    setSelectedLineId(newLine.id);
  }

  function handleCopyOcr() {
    const activePageText = detail?.pages?.find((p: any) => p.page_no === activePage)?.ocr_text || '';
    if (activePageText) {
      navigator.clipboard.writeText(activePageText);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 2000);
    }
  }

  // Calculate totals across all lines
  const linesSummary = useMemo(() => {
    return editableLines.reduce(
      (acc, l) => ({
        taxable: acc.taxable + (Number(l.taxableAmount) || 0),
        cgst: acc.cgst + (Number(l.cgstAmount) || 0),
        sgst: acc.sgst + (Number(l.sgstAmount) || 0),
        igst: acc.igst + (Number(l.igstAmount) || 0),
        tax: acc.tax + (Number(l.taxAmount) || 0),
        total: acc.total + (Number(l.totalAmount) || 0),
      }),
      { taxable: 0, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 0 }
    );
  }, [editableLines]);

  async function handleDeleteDocument(docToDelete?: any) {
    const target = docToDelete || selected;
    if (!target) return;

    const confirmed = window.confirm(
      `Are you sure you want to permanently delete document "${target.original_filename}"?\n\nThis will remove the vault file, OCR lines, and all draft records.`
    );
    if (!confirmed) return;

    setDeleting(true);
    setMessage('');
    try {
      const res = await fetch(`/api/documents?id=${target.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete document');
      setMessage(`Document "${target.original_filename}" deleted successfully.`);
      if (selected?.id === target.id) {
        setSelected(null);
        setDetail(null);
      }
      await load();
    } catch (err: any) {
      setMessage(`Delete error: ${err.message}`);
    } finally {
      setDeleting(false);
    }
  }

  function isSupportedDocFile(f: File): boolean {
    const name = (f.name || '').toLowerCase();
    if (!name || name.startsWith('~$') || name.startsWith('.')) return false;
    return /\.(pdf|png|jpe?g|webp|bmp|xlsx|xls)$/i.test(name);
  }

  function handleSelectFiles(fileList: FileList | File[] | null, fromFolder = false) {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList).filter(isSupportedDocFile);
    if (arr.length === 0) {
      setMessage('Upload error: No supported PDF, Image, or Excel files found in selection.');
      return;
    }
    let folderLabel = fromFolder ? 'Uploaded Folder' : 'Direct Upload';
    const firstRel = (arr[0] as any).webkitRelativePath as string | undefined;
    if (firstRel && firstRel.includes('/')) {
      folderLabel = firstRel.split('/')[0];
    }
    setQueuedFiles(arr);
    setQueuedFolderName(folderLabel);
    setBatchProgress({ active: false, total: arr.length, done: 0, uploaded: 0, skipped: 0, failed: 0, currentFile: '', logs: [] });
    setMessage('');
  }

  async function handleBatchUpload() {
    if (queuedFiles.length === 0 || uploading) return;
    setUploading(true);
    setMessage('');

    const total = queuedFiles.length;
    let done = 0;
    let uploaded = 0;
    let skipped = 0;
    let failed = 0;
    const logs: { name: string; status: 'OK' | 'DUP' | 'ERR'; detail: string }[] = [];

    setBatchProgress({ active: true, total, done: 0, uploaded: 0, skipped: 0, failed: 0, currentFile: queuedFiles[0].name, logs: [] });

    const uploadSingle = async (file: File) => {
      const displayFileName = cleanDocName(file.name);
      const rel = ((file as any).webkitRelativePath as string) || '';
      const subFolder = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : queuedFolderName || 'Direct Upload';
      try {
        const fd = new FormData();
        fd.append('file', file, displayFileName);
        fd.append('sourceFolder', subFolder);
        fd.append('batchCode', queuedFolderName || '');

        const res = await fetch('/api/documents', { method: 'POST', body: fd });
        let data: any = {};
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) data = await res.json();
        else data = { error: (await res.text()) || `HTTP ${res.status}` };

        if (res.status === 409) {
          skipped += 1;
          logs.unshift({ name: displayFileName, status: 'DUP', detail: 'Already in vault (skipped duplicate)' });
        } else if (!res.ok) {
          failed += 1;
          logs.unshift({ name: displayFileName, status: 'ERR', detail: data.error || `HTTP ${res.status}` });
        } else {
          uploaded += 1;
          logs.unshift({ name: displayFileName, status: 'OK', detail: data.needsScan ? 'Stored · Running AI OCR' : 'Ingested & OCR Extracted' });
          if (data.needsScan && data.documentId) {
            fetch('/api/documents', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: data.documentId, action: 'reprocess' }),
            }).catch(() => {});
          }
        }
      } catch (err: any) {
        failed += 1;
        logs.unshift({ name: displayFileName, status: 'ERR', detail: err?.message || 'Network error' });
      } finally {
        done += 1;
        setBatchProgress({
          active: done < total,
          total,
          done,
          uploaded,
          skipped,
          failed,
          currentFile: done < total ? cleanDocName(queuedFiles[Math.min(done, total - 1)].name) : 'Completed',
          logs: logs.slice(0, 40),
        });
      }
    };

    // Process 2 files concurrently for fast, reliable ingestion on serverless
    const queue = [...queuedFiles];
    const workers = [0, 1].map(async () => {
      while (queue.length > 0) {
        const nextFile = queue.shift();
        if (nextFile) await uploadSingle(nextFile);
      }
    });
    await Promise.all(workers);

    setUploading(false);
    setQueuedFiles([]);
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (multiFileInputRef.current) multiFileInputRef.current.value = '';
    setMessage(
      `Folder upload complete (${queuedFolderName}): ${uploaded} uploaded, ${skipped} duplicates skipped${failed > 0 ? `, ${failed} failed` : ''}.`
    );
    await load();
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await handleBatchUpload();
  }

  async function handleControlledERPPost() {
    if (!selected) return;
    setPosting(true);
    setMessage('');

    try {
      const totalField = editableFields.find((f) => f.fieldName === 'total_invoice_amount');
      const subtotalField = editableFields.find((f) => f.fieldName === 'taxable_value');
      const vendorField = editableFields.find((f) => f.fieldName === 'vendor_name');
      const docNumField = editableFields.find((f) => f.fieldName === 'invoice_number' || f.fieldName === 'document_number');
      const docDateField = editableFields.find((f) => f.fieldName === 'document_date');

      const totalAmount = totalField?.reviewedValue && totalField.reviewedValue !== 'NOT AVAILABLE'
        ? Number(totalField.reviewedValue)
        : linesSummary.total;
      const subtotal = subtotalField?.reviewedValue && subtotalField.reviewedValue !== 'NOT AVAILABLE'
        ? Number(subtotalField.reviewedValue)
        : linesSummary.taxable;
      const vendorName = vendorField?.reviewedValue && vendorField.reviewedValue !== 'NOT AVAILABLE'
        ? vendorField.reviewedValue
        : '';
      const documentNumber = docNumField?.reviewedValue && docNumField.reviewedValue !== 'NOT AVAILABLE'
        ? docNumField.reviewedValue
        : '';
      const documentDate = docDateField?.reviewedValue && docDateField.reviewedValue !== 'NOT AVAILABLE'
        ? docDateField.reviewedValue
        : '';

      const res = await fetch('/api/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          action: 'post_to_erp',
          totalAmount,
          subtotal,
          vendorName,
          documentNumber,
          documentDate,
          verifiedFields: editableFields,
          verifiedLines: editableLines,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage(`Posting error: ${data.error || 'Failed to post'}`);
      } else {
        setMessage(`✓ Success: ${data.message || 'Document verified and posted to ERP!'}`);
        await openDoc(selected);
        await load();
      }
    } catch (err: any) {
      setMessage(`Error posting to ERP: ${err.message}`);
    } finally {
      setPosting(false);
    }
  }

  async function handleSaveDraft() {
    if (!selected) return;
    setSavingDraft(true);
    setMessage('');

    try {
      const vendorField = editableFields.find((f) => f.fieldName === 'vendor_name');
      const docNumField = editableFields.find((f) => f.fieldName === 'invoice_number' || f.fieldName === 'document_number');
      const docDateField = editableFields.find((f) => f.fieldName === 'document_date');

      const vendorName = vendorField?.reviewedValue && vendorField.reviewedValue !== 'NOT AVAILABLE'
        ? vendorField.reviewedValue
        : '';
      const documentNumber = docNumField?.reviewedValue && docNumField.reviewedValue !== 'NOT AVAILABLE'
        ? docNumField.reviewedValue
        : '';
      const documentDate = docDateField?.reviewedValue && docDateField.reviewedValue !== 'NOT AVAILABLE'
        ? docDateField.reviewedValue
        : '';

      const res = await fetch('/api/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          action: 'save_draft',
          vendorName,
          documentNumber,
          documentDate,
          verifiedFields: editableFields,
          verifiedLines: editableLines,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage(`Save error: ${data.error || 'Failed to save changes'}`);
      } else {
        setMessage(`✓ Success: ${data.message || 'Line items and canonical fields saved successfully!'}`);
        await openDoc(selected);
        await load();
      }
    } catch (err: any) {
      setMessage(`Save error: ${err.message}`);
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleReprocess() {
    if (!selected) return;
    setReprocessing(true);
    setMessage('');

    try {
      const res = await fetch('/api/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selected.id,
          action: 'reprocess',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage(`Re-scan error: ${data.error || 'Failed to re-process'}`);
      } else {
        setMessage(`✓ Success: ${data.message || 'Document re-scanned and classified with AI!'}`);
        await openDoc(selected);
        await load();
      }
    } catch (err: any) {
      setMessage(`Re-scan error: ${err.message}`);
    } finally {
      setReprocessing(false);
    }
  }

  // Classify every document strictly into business Document Entity categories (never uploaded folders)
  const getDocEntityKeys = (r: any): string[] => {
    const keys: string[] = ['ALL'];
    const dt = String(r.document_type || '').toUpperCase();
    const cls = String(r.classification_code || '').toUpperCase();
    const dest = String(r.destination_module || '').toUpperCase();
    const fn = cleanDocName(r.original_filename).toUpperCase();
    const docNum = String(r.document_number || '').toUpperCase();
    const vend = String(r.vendor_name || '').toUpperCase();
    const combined = `${dt} ${cls} ${dest} ${fn} ${docNum} ${vend}`;

    const isPoOrWo =
      dt === 'PO' ||
      dt === 'WO' ||
      cls.includes('PURCHASE ORDER') ||
      cls.includes('WORK ORDER') ||
      /\b(PO|WO)\b/.test(fn) ||
      docNum.includes('/WO/') ||
      docNum.includes('/PO/');
    const isDc = dt === 'DC' || cls.includes('CHALLAN') || /\bDC\b/.test(cls) || /\bDC\b/.test(fn);

    if (r.status === 'PENDING_REVIEW' || r.status === 'DRAFT') keys.push('PENDING');
    if (isPoOrWo) keys.push('PO');
    if (isDc) keys.push('DC');
    if ((dt === 'INVOICE' && !isPoOrWo && !isDc) || cls.includes('INVOICE')) keys.push('TAX_INVOICE');
    if (
      dt === 'MACHINE_INVOICE' ||
      dt === 'CAPEX' ||
      dest.includes('CAPEX') ||
      dest.includes('MACHINE') ||
      cls.includes('MACHINE') ||
      fn.includes('MACHINE') ||
      fn.includes('COMPRESSOR') ||
      fn.includes('GRINDER')
    ) {
      keys.push('MACHINES_CAPEX');
    }
    if (combined.includes('HEAT') || combined.includes('TECH-MAT') || combined.includes('TECHMAT') || combined.includes('UNITHERM')) {
      keys.push('HEAT_TREATMENT');
    }
    if (
      combined.includes('STEEL') ||
      combined.includes('20MNCR5') ||
      combined.includes('NG SALES') ||
      combined.includes('SRINIVASA') ||
      combined.includes('THIRUPATH') ||
      combined.includes('MATERIAL POINT') ||
      combined.includes('RAW MATERIAL')
    ) {
      keys.push('RAW_STEEL');
    }
    if (
      combined.includes('MURUGAN') ||
      combined.includes('EVERBRIGHT') ||
      combined.includes('TOOKER') ||
      combined.includes('MSN') ||
      combined.includes('PREMA') ||
      combined.includes('DSM') ||
      combined.includes('CNC') ||
      combined.includes('CUTTING')
    ) {
      keys.push('CNC_CUTTING');
    }
    if (
      dt === 'TOOL_INVOICE' ||
      combined.includes('TOOL') ||
      combined.includes('TAP') ||
      combined.includes('SLIT') ||
      combined.includes('CUTTER') ||
      combined.includes('SPRING') ||
      combined.includes('COOLANT') ||
      combined.includes('INSERT')
    ) {
      keys.push('TOOLS_SPRINGS');
    }
    if (dt === 'MTC' || dt === 'TEST_REPORT' || combined.includes('MTC') || combined.includes('TEST') || combined.includes('CALIBRATION')) {
      keys.push('QUALITY_MTC');
    }
    return keys;
  };

  const entityDefs = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rows) {
      for (const k of getDocEntityKeys(r)) {
        counts[k] = (counts[k] || 0) + 1;
      }
    }
    return [
      { key: 'ALL', icon: '🗂️', label: 'All Documents', color: '#0b2345', bg: '#eff6ff', count: counts['ALL'] || 0 },
      { key: 'PENDING', icon: '⏳', label: 'Pending Review', color: '#b45309', bg: '#fffbeb', count: counts['PENDING'] || 0 },
      { key: 'TAX_INVOICE', icon: '🧾', label: 'Tax Invoices', color: '#1d4ed8', bg: '#eff6ff', count: counts['TAX_INVOICE'] || 0 },
      { key: 'PO', icon: '📋', label: 'Purchase Orders (PO)', color: '#0f766e', bg: '#f0fdfa', count: counts['PO'] || 0 },
      { key: 'DC', icon: '🚚', label: 'Delivery Challans (DC)', color: '#0369a1', bg: '#f0f9ff', count: counts['DC'] || 0 },
      { key: 'MACHINES_CAPEX', icon: '🏭', label: 'Machines & CAPEX', color: '#15803d', bg: '#f0fdf4', count: counts['MACHINES_CAPEX'] || 0 },
      { key: 'RAW_STEEL', icon: '🧱', label: 'Raw Steel (20MnCr5)', color: '#334155', bg: '#f1f5f9', count: counts['RAW_STEEL'] || 0 },
      { key: 'CNC_CUTTING', icon: '⚙️', label: 'CNC & Rod Cutting', color: '#4338ca', bg: '#eef2ff', count: counts['CNC_CUTTING'] || 0 },
      { key: 'HEAT_TREATMENT', icon: '🔥', label: 'Heat Treatment', color: '#c2410c', bg: '#fff7ed', count: counts['HEAT_TREATMENT'] || 0 },
      { key: 'TOOLS_SPRINGS', icon: '🔧', label: 'Tools, Taps & Springs', color: '#7c3aed', bg: '#f5f3ff', count: counts['TOOLS_SPRINGS'] || 0 },
      { key: 'QUALITY_MTC', icon: '🧪', label: 'MTC & Test Reports', color: '#be185d', bg: '#fdf2f8', count: counts['QUALITY_MTC'] || 0 },
    ];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (activeEntity !== 'ALL') {
        const keys = getDocEntityKeys(r);
        if (!keys.includes(activeEntity)) return false;
      }
      if (!query) return true;
      return (
        cleanDocName(r.original_filename).toLowerCase().includes(query) ||
        (r.vendor_name || '').toLowerCase().includes(query) ||
        (r.document_number || '').toLowerCase().includes(query) ||
        (r.classification_code || '').toLowerCase().includes(query)
      );
    });
  }, [rows, activeEntity, q]);

  // Nested List-Within-a-List grouping by Vendor / Party
  const groupedByVendor = useMemo(() => {
    const map = new Map<string, { vendor: string; docs: any[]; verifiedCount: number; pendingCount: number }>();
    for (const r of filteredRows) {
      const vName = (r.vendor_name || 'Unassigned / General Documents').trim();
      if (!map.has(vName)) {
        map.set(vName, { vendor: vName, docs: [], verifiedCount: 0, pendingCount: 0 });
      }
      const g = map.get(vName)!;
      g.docs.push(r);
      if (r.status === 'VERIFIED') g.verifiedCount += 1;
      else g.pendingCount += 1;
    }
    return Array.from(map.values()).sort((a, b) => b.docs.length - a.docs.length);
  }, [filteredRows]);

  const toggleVendorGroup = (vendorName: string) => {
    setExpandedVendors((prev) => ({ ...prev, [vendorName]: !prev[vendorName] }));
  };

  const expandOrCollapseAll = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    for (const g of groupedByVendor) next[g.vendor] = expand;
    setExpandedVendors(next);
  };

  // Filtered fields based on active tab + clean core vs. collapsible optional toggle
  const displayedFields = useMemo(() => {
    const byTab = editableFields.filter((f) => {
      if (activeHeaderTab === 'VENDOR') return f.section === 'VENDOR';
      if (activeHeaderTab === 'DOCUMENT') {
        return (
          f.section === 'DOCUMENT_IDENTIFICATION' ||
          f.section === 'PURCHASE_ORDER' ||
          f.section === 'DELIVERY_CHALLAN' ||
          f.section === 'CUSTOMER'
        );
      }
      if (activeHeaderTab === 'FINANCIAL') return f.section === 'TAX_FINANCIAL';
      return true;
    });
    if (showOptionalFields) return byTab;
    return byTab.filter((f) => !f.optional);
  }, [editableFields, activeHeaderTab, showOptionalFields]);

  const optionalFieldsCount = useMemo(
    () => editableFields.filter((f) => f.optional).length,
    [editableFields]
  );

  const filteredLines = useMemo(() => {
    if (!lineFilter) return editableLines;
    const lf = lineFilter.toLowerCase();
    return editableLines.filter(
      (l) =>
        (l.description || '').toLowerCase().includes(lf) ||
        (l.partNumber || '').toLowerCase().includes(lf) ||
        (l.hsnCode || '').toLowerCase().includes(lf) ||
        (l.categoryCode || '').toLowerCase().includes(lf) ||
        (l.subCategory || '').toLowerCase().includes(lf) ||
        (l.destinationModule || '').toLowerCase().includes(lf)
    );
  }, [editableLines, lineFilter]);

  return (
    <div className="page" style={{ maxWidth: viewLayout === 'SPLIT' && selected ? '100%' : 1680, margin: '0 auto', transition: 'max-width 0.2s ease' }}>
      {/* Header Bar */}
      <div className="section-intro" style={{ marginBottom: 18 }}>
        <div>
          <div className="eyebrow">UCON DOCUMENTS &amp; OCR — MASTER FIELD &amp; CATEGORY LIBRARY</div>
          <h1 style={{ fontSize: 24, fontWeight: 850, color: 'var(--navy)', margin: '4px 0 6px' }}>
            DOCUMENT INTELLIGENCE &amp; REVIEW QUEUE
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
            Canonical extractions strictly conform to Master Library Groups A–V. Missing data is flagged <b>NOT AVAILABLE / NEEDS REVIEW</b> without synthetic hallucination. Final ERP posting requires human verification.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <a
            href="/documents/compare"
            style={{
              fontSize: 12,
              padding: '7px 16px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontWeight: 800,
              backgroundColor: '#16a34a',
              color: '#ffffff',
              borderRadius: 6,
              boxShadow: '0 2px 6px rgba(22, 163, 74, 0.3)',
            }}
            title="Open Individual PO vs Scanned Document Comparison Window"
          >
            ⚖ PO vs Scanned Comparison Window (464 Approved)
          </a>
          <a
            href="/templates/UCON_WEDGE_MASTER_CANONICAL_AND_ROUTING_LIBRARY.xlsx"
            download="UCON_WEDGE_MASTER_CANONICAL_AND_ROUTING_LIBRARY.xlsx"
            style={{
              fontSize: 12,
              padding: '7px 14px',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontWeight: 700,
              backgroundColor: '#0f766e',
              color: '#ffffff',
              borderRadius: 6,
              boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
            }}
            title="Download Master Canonical Fields, Line Classification & Routing Library Excel"
          >
            📊 Download Canonical &amp; Routing Library (.xlsx)
          </a>
          <button className="ghost" onClick={load} style={{ fontSize: 12, padding: '6px 14px' }}>
            ↻ Refresh Queue
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div className="stat-label">TOTAL INGESTED</div>
          <div className="stat-value">{stats.total || 0}</div>
          <div className="stat-sub">Immutable files in vault</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">REVIEW QUEUE</div>
          <div className="stat-value" style={{ color: 'var(--amber)' }}>
            {stats.pending || 0}
          </div>
          <div className="stat-sub">Awaiting human verification</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">VERIFIED &amp; POSTED</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>
            {stats.verified || 0}
          </div>
          <div className="stat-sub">Posted to official ERP ledger</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">DECLINED / DISPUTED</div>
          <div className="stat-value" style={{ color: 'var(--red)' }}>
            {stats.rejected || 0}
          </div>
          <div className="stat-sub">Flagged documents</div>
        </div>
      </div>

      {/* Compact Folder & Multi-PDF Upload Studio (Zero Vertical Stretching!) */}
      <section
        className="panel"
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleSelectFiles(e.dataTransfer.files, false);
        }}
        style={{
          marginBottom: 18,
          border: dragActive ? '2px dashed #1d4ed8' : '1.5px solid #bfdbfe',
          background: dragActive ? '#eff6ff' : 'linear-gradient(180deg, #ffffff 0%, #f8fbff 100%)',
          padding: '16px 18px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div className="eyebrow" style={{ color: '#1d4ed8' }}>BULK FOLDER &amp; MULTI-PDF DOCUMENT INGESTION</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 16, color: 'var(--navy)' }}>
              Upload Entire Folder or Multiple PDFs / Images / Excel Sheets
            </h2>
            <small className="muted">
              Select a local folder to automatically queue every PDF &amp; image inside it. SHA-256 deduplication skips duplicates automatically &amp; Gemini 3 extracts canonical fields.
            </small>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Hidden Folder Input */}
            <input
              ref={folderInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '', directory: '' } as any)}
              onChange={(e) => handleSelectFiles(e.target.files, true)}
              style={{ display: 'none' }}
            />
            {/* Hidden Multi-File Input */}
            <input
              ref={multiFileInputRef}
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,application/pdf,image/*"
              onChange={(e) => handleSelectFiles(e.target.files, false)}
              style={{ display: 'none' }}
            />

            <button
              type="button"
              className="primary"
              disabled={uploading}
              onClick={() => folderInputRef.current?.click()}
              style={{ padding: '9px 16px', borderRadius: 8, background: '#0b2345' }}
            >
              📁 Select Entire Folder
            </button>

            <button
              type="button"
              className="ghost"
              disabled={uploading}
              onClick={() => multiFileInputRef.current?.click()}
              style={{ padding: '9px 14px', borderRadius: 8, fontWeight: 750, borderColor: '#93c5fd', color: '#1d4ed8', background: '#ffffff' }}
            >
              📄 Select PDFs / Files
            </button>
          </div>
        </div>

        {/* Queued Folder Preview & 1-Click Upload Trigger */}
        {queuedFiles.length > 0 && (
          <div style={{ marginTop: 12, padding: 12, background: '#ffffff', borderRadius: 10, border: '1.5px solid #3b82f6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <b style={{ fontSize: 13, color: '#0b2345' }}>
                  📁 {queuedFolderName} — {queuedFiles.length} {queuedFiles.length === 1 ? 'Document' : 'Documents'} Ready
                </b>
                <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                  PDFs: <b>{queuedFiles.filter((f) => f.name.toLowerCase().endsWith('.pdf')).length}</b> ·
                  Images: <b>{queuedFiles.filter((f) => /\.(png|jpe?g|webp|bmp)$/i.test(f.name)).length}</b> ·
                  Excel: <b>{queuedFiles.filter((f) => /\.xlsx?$/i.test(f.name)).length}</b>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="primary"
                  disabled={uploading}
                  onClick={handleBatchUpload}
                  style={{ background: '#16a34a', borderColor: '#16a34a', padding: '9px 18px', borderRadius: 8 }}
                >
                  {uploading
                    ? `Uploading ${batchProgress.done}/${batchProgress.total}…`
                    : `⬆ Upload All ${queuedFiles.length} Files & Run AI OCR`}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={uploading}
                  onClick={() => {
                    setQueuedFiles([]);
                    if (folderInputRef.current) folderInputRef.current.value = '';
                    if (multiFileInputRef.current) multiFileInputRef.current.value = '';
                  }}
                >
                  Clear
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, maxHeight: 82, overflowY: 'auto' }}>
              {queuedFiles.slice(0, 30).map((f, i) => (
                <span
                  key={`${f.name}-${i}`}
                  style={{ fontSize: 10.5, padding: '3px 8px', background: '#f1f5f9', borderRadius: 6, color: '#334155', fontWeight: 600 }}
                >
                  {f.name.toLowerCase().endsWith('.pdf') ? '📄' : '🖼️'} {f.name}
                </span>
              ))}
              {queuedFiles.length > 30 && (
                <span style={{ fontSize: 10.5, padding: '3px 8px', background: '#dbeafe', borderRadius: 6, color: '#1e40af', fontWeight: 750 }}>
                  +{queuedFiles.length - 30} more files
                </span>
              )}
            </div>
          </div>
        )}

        {/* Live Folder Upload Progress Bar & Per-File Status */}
        {(batchProgress.active || batchProgress.logs.length > 0) && (
          <div style={{ marginTop: 12, padding: 12, background: '#f8fafc', borderRadius: 10, border: '1px solid #cbd5e1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 750, marginBottom: 6 }}>
              <span>
                {batchProgress.active
                  ? `⚡ Uploading ${batchProgress.done} / ${batchProgress.total}: ${batchProgress.currentFile}`
                  : `✅ Batch Complete (${batchProgress.done} / ${batchProgress.total})`}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <span className="badge green">Uploaded: {batchProgress.uploaded}</span>
                <span className="badge amber">Duplicates Skipped: {batchProgress.skipped}</span>
                {batchProgress.failed > 0 && <span className="badge red">Failed: {batchProgress.failed}</span>}
              </div>
            </div>
            <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginBottom: 8 }}>
              <div
                style={{
                  width: `${batchProgress.total > 0 ? Math.round((batchProgress.done / batchProgress.total) * 100) : 0}%`,
                  height: '100%',
                  background: '#16a34a',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
            <div style={{ maxHeight: 96, overflowY: 'auto', display: 'grid', gap: 4, fontSize: 11 }}>
              {batchProgress.logs.slice(0, 15).map((lg, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', color: lg.status === 'ERR' ? '#b91c1c' : lg.status === 'DUP' ? '#b45309' : '#166534' }}>
                  <span>
                    {lg.status === 'OK' ? '✅' : lg.status === 'DUP' ? '⏭' : '❌'} <b>{lg.name}</b>
                  </span>
                  <span>{lg.detail}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {message && (
        <div className={message.startsWith('Error') || message.startsWith('Upload error') ? 'error-box' : 'notice'} style={{ marginBottom: 16 }}>
          {message}
        </div>
      )}

      {/* NEW 2-PANE MODERN DOCUMENT EXPLORER: Left Entity Icons + Right Nested List-Within-List / Card Layout */}
      <section
        className="panel"
        style={{
          padding: 0,
          overflow: 'hidden',
          border: '1.5px solid #cbd5e1',
          display: 'grid',
          gridTemplateColumns: 'minmax(230px, 275px) minmax(0, 1fr)',
          gridTemplateRows: 'minmax(0, 1fr)',
          height: 'min(76vh, 760px)',
          minHeight: 560,
          maxHeight: 760,
        }}
      >
        {/* LEFT PANE: Visual Entity Icon Directory (Business Document Entities Only) */}
        <aside
          style={{
            background: '#f8fafc',
            borderRight: '1.5px solid #e2e8f0',
            padding: 12,
            height: '100%',
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 850, letterSpacing: '1px', color: '#64748b', padding: '4px 8px 6px', textTransform: 'uppercase' }}>
            DOCUMENT ENTITIES
          </div>

          {entityDefs.map((ent) => {
            const isActive = activeEntity === ent.key;
            return (
              <button
                key={ent.key}
                type="button"
                onClick={() => {
                  setActiveEntity(ent.key);
                  if (rightPaneScrollRef.current) rightPaneScrollRef.current.scrollTop = 0;
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '9px 10px',
                  borderRadius: 9,
                  border: isActive ? '1.5px solid #0b2345' : '1px solid transparent',
                  background: isActive ? '#0b2345' : 'transparent',
                  color: isActive ? '#ffffff' : '#0f172a',
                  textAlign: 'left',
                  fontWeight: isActive ? 800 : 650,
                  fontSize: 12.5,
                  flexShrink: 0,
                  transition: 'all 0.12s ease',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 7,
                      background: isActive ? 'rgba(255,255,255,0.16)' : ent.bg,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 14,
                      flexShrink: 0,
                    }}
                  >
                    {ent.icon}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ent.label}</span>
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: 99,
                    background: isActive ? 'rgba(255,255,255,0.2)' : '#e2e8f0',
                    color: isActive ? '#ffffff' : '#334155',
                    flexShrink: 0,
                  }}
                >
                  {ent.count}
                </span>
              </button>
            );
          })}
        </aside>

        {/* RIGHT PANE: Nested List-Within-a-List (Vendor Groups -> Documents) OR Card Pattern */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
            background: '#ffffff',
          }}
        >
          {/* Right Pane Toolbar */}
          <div
            style={{
              padding: '12px 16px',
              borderBottom: '1px solid #e2e8f0',
              background: '#ffffff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <div style={{ flex: 1, minWidth: 210 }}>
              <input
                placeholder={`Search within ${filteredRows.length} documents (filename, vendor, invoice #)...`}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: 12.5,
                  background: '#f8fafc',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {explorerLayout === 'NESTED' && (
                <>
                  <button
                    type="button"
                    className="ghost"
                    style={{ fontSize: 11, padding: '6px 10px' }}
                    onClick={() => expandOrCollapseAll(true)}
                  >
                    Expand All
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    style={{ fontSize: 11, padding: '6px 10px' }}
                    onClick={() => expandOrCollapseAll(false)}
                  >
                    Collapse All
                  </button>
                </>
              )}
              <div style={{ display: 'inline-flex', border: '1px solid #cbd5e1', borderRadius: 8, overflow: 'hidden' }}>
                <button
                  type="button"
                  onClick={() => setExplorerLayout('NESTED')}
                  style={{
                    border: 'none',
                    padding: '6px 11px',
                    fontSize: 11.5,
                    fontWeight: 750,
                    background: explorerLayout === 'NESTED' ? '#0b2345' : '#ffffff',
                    color: explorerLayout === 'NESTED' ? '#ffffff' : '#334155',
                  }}
                >
                  ☰ Nested List
                </button>
                <button
                  type="button"
                  onClick={() => setExplorerLayout('CARDS')}
                  style={{
                    border: 'none',
                    borderLeft: '1px solid #cbd5e1',
                    padding: '6px 11px',
                    fontSize: 11.5,
                    fontWeight: 750,
                    background: explorerLayout === 'CARDS' ? '#0b2345' : '#ffffff',
                    color: explorerLayout === 'CARDS' ? '#ffffff' : '#334155',
                  }}
                >
                  ⊞ Cards
                </button>
              </div>
            </div>
          </div>

          {/* Right Pane Scrollable Content */}
          <div
            ref={rightPaneScrollRef}
            style={{
              flex: '1 1 0%',
              minHeight: 0,
              overflowY: 'auto',
              overflowX: 'hidden',
              overscrollBehavior: 'contain',
              padding: '14px 14px 28px',
            }}
          >
            {loading ? (
              <div className="empty">Loading document explorer…</div>
            ) : filteredRows.length === 0 ? (
              <div className="empty">No documents match this entity or search filter.</div>
            ) : explorerLayout === 'NESTED' ? (
              /* NESTED LIST-WITHIN-A-LIST: Vendor / Party Outer List -> Click to Expand Inner Document List */
              <div style={{ display: 'grid', gap: 8 }}>
                {groupedByVendor.map((group) => {
                  const isExpanded = Boolean(expandedVendors[group.vendor]) || groupedByVendor.length <= 2 || Boolean(q.trim());
                  return (
                    <div
                      key={group.vendor}
                      style={{
                        border: isExpanded ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: '#ffffff',
                      }}
                    >
                      {/* Level 1: Vendor / Party Folder Header */}
                      <button
                        type="button"
                        onClick={() => toggleVendorGroup(group.vendor)}
                        style={{
                          width: '100%',
                          border: 'none',
                          background: isExpanded ? '#eff6ff' : '#f8fafc',
                          padding: '11px 14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <span style={{ fontSize: 12, fontWeight: 900, color: '#1d4ed8', width: 14 }}>
                            {isExpanded ? '▾' : '▸'}
                          </span>
                          <span style={{ fontSize: 16 }}>🏢</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#0b2345', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {group.vendor}
                            </div>
                            <div style={{ fontSize: 10.5, color: '#64748b' }}>
                              Click to {isExpanded ? 'collapse' : 'expand'} {group.docs.length} {group.docs.length === 1 ? 'document' : 'documents'}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                          <span className="badge green" style={{ fontSize: 10.5 }}>{group.verifiedCount} Verified</span>
                          {group.pendingCount > 0 && (
                            <span className="badge amber" style={{ fontSize: 10.5 }}>{group.pendingCount} Pending</span>
                          )}
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 850,
                              background: '#0b2345',
                              color: '#ffffff',
                              padding: '3px 9px',
                              borderRadius: 99,
                            }}
                          >
                            {group.docs.length}
                          </span>
                        </div>
                      </button>

                      {/* Level 2: Inner Nested Document List */}
                      {isExpanded && (
                        <div style={{ borderTop: '1px solid #dbeafe' }}>
                          {group.docs.map((d, idx) => {
                            const isSel = selected?.id === d.id;
                            const isImg = /\.(png|jpe?g|webp|bmp)$/i.test(d.original_filename || '');
                            const isXls = /\.xlsx?$/i.test(d.original_filename || '');
                            return (
                              <div
                                key={d.id}
                                onClick={() => openDoc(d)}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 10,
                                  padding: '9px 14px 9px 36px',
                                  borderTop: idx > 0 ? '1px solid #f1f5f9' : 'none',
                                  cursor: 'pointer',
                                  background: isSel ? '#dbeafe' : '#ffffff',
                                  transition: 'background 0.12s ease',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, color: '#94a3b8', minWidth: 26, textAlign: 'right', flexShrink: 0 }}>
                                    {idx + 1}.
                                  </span>
                                  <span style={{ fontSize: 15, flexShrink: 0 }}>{isXls ? '📊' : isImg ? '🖼️' : '📄'}</span>
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 12.5, fontWeight: 750, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {cleanDocName(d.original_filename)}
                                    </div>
                                    <div style={{ fontSize: 10.5, color: '#64748b' }}>
                                      {d.document_date ? new Date(d.document_date).toLocaleDateString('en-GB') : 'Date pending'} ·{' '}
                                      <b>{d.classification_code || d.document_type}</b>
                                      {d.document_number ? ` · #${d.document_number}` : ''}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                  <span className={`badge ${d.status === 'VERIFIED' ? 'green' : d.status === 'REJECTED' ? 'red' : 'amber'}`} style={{ fontSize: 10 }}>
                                    {d.status}
                                  </span>
                                  <button
                                    type="button"
                                    className="ghost"
                                    style={{ padding: '3px 9px', fontSize: 11, fontWeight: 750, color: '#1d4ed8', borderColor: '#bfdbfe', background: '#eff6ff' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openDoc(d);
                                    }}
                                  >
                                    View Doc
                                  </button>
                                  <a
                                    href={`/api/documents/export?id=${d.id}`}
                                    download
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      padding: '3px 7px',
                                      fontSize: 11,
                                      background: '#ecfdf5',
                                      color: '#047857',
                                      borderRadius: 5,
                                      border: '1px solid #a7f3d0',
                                      textDecoration: 'none',
                                    }}
                                    title="Download Excel"
                                  >
                                    📊
                                  </a>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteDocument(d);
                                    }}
                                    className="danger"
                                    style={{ padding: '3px 7px', fontSize: 11, minWidth: 'auto' }}
                                    title="Delete document"
                                  >
                                    🗑️
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* VISUAL CARD GRID PATTERN */
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {filteredRows.map((d) => {
                  const isSel = selected?.id === d.id;
                  const cleanName = cleanDocName(d.original_filename);
                  const isImg = /\.(png|jpe?g|webp|bmp)$/i.test(cleanName);
                  const isXls = /\.xlsx?$/i.test(cleanName);
                  return (
                    <div
                      key={d.id}
                      onClick={() => openDoc(d)}
                      style={{
                        border: isSel ? '2px solid #1d4ed8' : '1px solid #e2e8f0',
                        background: isSel ? '#eff6ff' : '#ffffff',
                        borderRadius: 10,
                        padding: 12,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        boxShadow: '0 2px 8px rgba(15, 35, 65, 0.04)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <span style={{ fontSize: 22 }}>{isXls ? '📊' : isImg ? '🖼️' : '📄'}</span>
                        <span className={`badge ${d.status === 'VERIFIED' ? 'green' : d.status === 'REJECTED' ? 'red' : 'amber'}`} style={{ fontSize: 9.5 }}>
                          {d.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#0b2345', wordBreak: 'break-word', lineHeight: 1.3 }}>
                        {cleanName}
                      </div>
                      <div style={{ fontSize: 11, color: '#475569' }}>
                        {d.vendor_name || 'Vendor pending'}
                      </div>
                      <div style={{ fontSize: 10.5, color: '#64748b', display: 'flex', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 6, borderTop: '1px solid #f1f5f9' }}>
                        <span>{d.document_date ? new Date(d.document_date).toLocaleDateString('en-GB') : '—'}</span>
                        <b>{d.classification_code || d.document_type}</b>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Side-by-Side Full Document Review & Verification Workspace */}
      {selected && detail && (
        <section
          ref={viewerRef}
          className="panel"
          style={{
            marginTop: 24,
            border: '2px solid var(--blue)',
            boxShadow: '0 12px 36px rgba(47, 111, 237, 0.12)',
            padding: 20,
          }}
        >
          {/* Document Header & Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              paddingBottom: 16,
              borderBottom: '1px solid var(--line)',
              marginBottom: 16,
            }}
          >
            <div>
              <div className="eyebrow">HUMAN VERIFICATION &amp; CONTROLLED ERP POSTING WORKSPACE</div>
              <h2 style={{ fontSize: 20, fontWeight: 850, margin: '4px 0', color: 'var(--navy)' }}>
                {cleanDocName(detail.document?.original_filename)}
              </h2>
              <div style={{ fontSize: 11, color: 'var(--muted)', display: 'flex', gap: 12, alignItems: 'center' }}>
                <span>STATUS: <b style={{ color: detail.document?.status === 'VERIFIED' ? 'var(--green)' : 'var(--amber)' }}>{detail.document?.status}</b></span>
                <span>SHA-256: <code>{detail.document?.file_sha256?.substring(0, 18)}…</code></span>
                <span>DESTINATION: <b>{detail.document?.destination_module || 'MACHINES & CAPEX'}</b></span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <a
                href={`/api/documents/export?id=${selected.id}`}
                download
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  padding: '7px 14px',
                  fontWeight: 700,
                  textDecoration: 'none',
                  backgroundColor: '#059669',
                  color: '#ffffff',
                  borderRadius: 6,
                  boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
                }}
                title="Download Single Excel with Canonical Fields & Line Classification"
              >
                📥 Export to Excel (.xlsx)
              </a>
              <button
                type="button"
                className="primary"
                onClick={handleSaveDraft}
                disabled={savingDraft}
                style={{
                  fontSize: 12,
                  padding: '7px 14px',
                  fontWeight: 700,
                  backgroundColor: '#2563eb',
                  borderColor: '#1d4ed8',
                  color: '#ffffff',
                }}
                title="Save changes to Line Items and Canonical Fields without posting to ERP"
              >
                {savingDraft ? '💾 Saving…' : '💾 Save Changes'}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={handleReprocess}
                disabled={reprocessing}
                style={{ color: '#0369a1', borderColor: '#bae6fd', background: '#f0f9ff', fontWeight: 650, fontSize: 12 }}
              >
                {reprocessing ? '⚡ Scanning with AI…' : '⚡ Re-Scan with AI'}
              </button>
              <button
                type="button"
                className="danger"
                disabled={deleting}
                onClick={() => handleDeleteDocument()}
                style={{ fontSize: 12, padding: '7px 12px', background: '#fee2e2', color: '#b91c1c', borderColor: '#fca5a5' }}
              >
                {deleting ? 'Deleting…' : '🗑️ Delete Document'}
              </button>
              <button className="ghost" onClick={() => { setSelected(null); setDetail(null); }} style={{ fontSize: 12 }}>
                ✕ Close Workspace
              </button>
            </div>
          </div>

          {/* Top Workspace Tab Switcher & Side-by-Side View Controller */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '2px solid #e2e8f0',
              paddingBottom: 10,
              marginBottom: 16,
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            {/* Dedicated Workspace Navigation Tabs */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={activeWorkspaceTab === 'LINES' ? 'primary' : 'ghost'}
                onClick={() => setActiveWorkspaceTab('LINES')}
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderRadius: 6,
                  boxShadow: activeWorkspaceTab === 'LINES' ? '0 2px 6px rgba(37, 99, 235, 0.25)' : 'none',
                }}
              >
                📋 LINE-LEVEL ROUTING TABLE ({editableLines.length})
              </button>
              <button
                type="button"
                className={activeWorkspaceTab === 'HEADER' ? 'primary' : 'ghost'}
                onClick={() => setActiveWorkspaceTab('HEADER')}
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderRadius: 6,
                  boxShadow: activeWorkspaceTab === 'HEADER' ? '0 2px 6px rgba(37, 99, 235, 0.25)' : 'none',
                }}
              >
                🏷️ CANONICAL HEADER FIELDS ({editableFields.length})
              </button>
              <button
                type="button"
                className={activeWorkspaceTab === 'OCR_TEXT' ? 'primary' : 'ghost'}
                onClick={() => setActiveWorkspaceTab('OCR_TEXT')}
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderRadius: 6,
                }}
              >
                📝 SCANNED RAW OCR TEXT
              </button>
              <button
                type="button"
                className={activeWorkspaceTab === 'ALL' ? 'primary' : 'ghost'}
                onClick={() => setActiveWorkspaceTab('ALL')}
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '8px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderRadius: 6,
                }}
              >
                🔀 ALL-IN-ONE COMPLETE AUDIT
              </button>
            </div>

            {/* Split Screen & Layout Switcher */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {viewLayout === 'SPLIT' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f1f5f9', padding: '2px 6px', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 700 }}>SPLIT:</span>
                  <button
                    type="button"
                    onClick={() => setSplitRatio('35_65')}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      border: 'none',
                      background: splitRatio === '35_65' ? '#fff' : 'transparent',
                      fontWeight: splitRatio === '35_65' ? 800 : 500,
                      color: splitRatio === '35_65' ? 'var(--navy)' : 'var(--muted)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      boxShadow: splitRatio === '35_65' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                    }}
                    title="Compact Doc (35%), Wide Editor (65%)"
                  >
                    35:65
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitRatio('45_55')}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      border: 'none',
                      background: splitRatio === '45_55' ? '#fff' : 'transparent',
                      fontWeight: splitRatio === '45_55' ? 800 : 500,
                      color: splitRatio === '45_55' ? 'var(--navy)' : 'var(--muted)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      boxShadow: splitRatio === '45_55' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                    }}
                  >
                    45:55
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitRatio('50_50')}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      border: 'none',
                      background: splitRatio === '50_50' ? '#fff' : 'transparent',
                      fontWeight: splitRatio === '50_50' ? 800 : 500,
                      color: splitRatio === '50_50' ? 'var(--navy)' : 'var(--muted)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      boxShadow: splitRatio === '50_50' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                    }}
                  >
                    50:50
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitRatio('60_40')}
                    style={{
                      fontSize: 10,
                      padding: '2px 6px',
                      border: 'none',
                      background: splitRatio === '60_40' ? '#fff' : 'transparent',
                      fontWeight: splitRatio === '60_40' ? 800 : 500,
                      color: splitRatio === '60_40' ? 'var(--navy)' : 'var(--muted)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      boxShadow: splitRatio === '60_40' ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
                    }}
                  >
                    60:40
                  </button>
                </div>
              )}

              <button
                type="button"
                className="ghost"
                onClick={() => setViewLayout(viewLayout === 'SPLIT' ? 'FULL' : 'SPLIT')}
                style={{
                  fontSize: 11,
                  padding: '6px 11px',
                  fontWeight: 750,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title={viewLayout === 'SPLIT' ? 'Expand Editor to Full Width' : 'Show Side-by-Side Original Document'}
              >
                {viewLayout === 'SPLIT' ? '▤ Editor Full Width' : '◫ Show Side-by-Side Doc'}
              </button>
            </div>
          </div>

          {/* Main Side-by-Side Workstation Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                viewLayout === 'FULL'
                  ? '1fr'
                  : splitRatio === '35_65'
                  ? 'minmax(320px, 35%) 1fr'
                  : splitRatio === '45_55'
                  ? 'minmax(380px, 45%) 1fr'
                  : splitRatio === '50_50'
                  ? 'minmax(400px, 50%) 1fr'
                  : 'minmax(450px, 60%) 1fr',
              gap: 16,
              alignItems: 'start',
            }}
          >
            {/* LEFT PANE: Original Document / Raw OCR Stream Viewer */}
            {viewLayout === 'SPLIT' && (
              <div
                style={{
                  position: 'sticky',
                  top: 80,
                  background: '#fff',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: 12,
                  overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  height: 'calc(100vh - 110px)',
                  minHeight: 700,
                }}
              >
                {/* Viewer Header */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 12px',
                    background: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  {/* Mode Switcher */}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => setPreviewDocType('ORIGINAL')}
                      style={{
                        fontSize: 11,
                        padding: '4px 10px',
                        border: 'none',
                        borderRadius: 5,
                        cursor: 'pointer',
                        fontWeight: previewDocType === 'ORIGINAL' ? 800 : 600,
                        background: previewDocType === 'ORIGINAL' ? '#2563eb' : '#e2e8f0',
                        color: previewDocType === 'ORIGINAL' ? '#ffffff' : '#475569',
                      }}
                    >
                      📄 Scanned Bill / PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDocType('OCR_TEXT')}
                      style={{
                        fontSize: 11,
                        padding: '4px 10px',
                        border: 'none',
                        borderRadius: 5,
                        cursor: 'pointer',
                        fontWeight: previewDocType === 'OCR_TEXT' ? 800 : 600,
                        background: previewDocType === 'OCR_TEXT' ? '#2563eb' : '#e2e8f0',
                        color: previewDocType === 'OCR_TEXT' ? '#ffffff' : '#475569',
                      }}
                    >
                      📝 Raw OCR Stream ({detail.pages?.length || 1})
                    </button>
                  </div>

                  {/* Viewer Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {previewDocType === 'ORIGINAL' && !isPdf && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 3, background: '#e2e8f0', padding: '2px 4px', borderRadius: 4 }}>
                        <button
                          type="button"
                          onClick={() => setImageZoom((z) => Math.max(25, z - 25))}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800, fontSize: 12, padding: '1px 5px' }}
                          title="Zoom Out"
                        >
                          −
                        </button>
                        <span style={{ fontSize: 10, fontWeight: 700, minWidth: 34, textAlign: 'center' }}>{imageZoom}%</span>
                        <button
                          type="button"
                          onClick={() => setImageZoom((z) => Math.min(300, z + 25))}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 800, fontSize: 12, padding: '1px 5px' }}
                          title="Zoom In"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={() => setImageRotation((r) => (r + 90) % 360)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700, fontSize: 10, padding: '1px 5px' }}
                          title="Rotate 90 degrees"
                        >
                          ↺
                        </button>
                      </div>
                    )}

                    <a
                      href={`/api/documents/file?id=${selected.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: 11,
                        padding: '4px 9px',
                        textDecoration: 'none',
                        background: '#ffffff',
                        color: '#1e40af',
                        border: '1px solid #bfdbfe',
                        borderRadius: 5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                      title="Open original document in a new tab or dual monitor window"
                    >
                      ↗ Pop-out Window
                    </a>
                  </div>
                </div>

                {/* Viewer Body */}
                <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#f1f5f9' }}>
                  {previewDocType === 'ORIGINAL' ? (
                    isPdf ? (
                      <iframe
                        src={fileSourceUrl}
                        title={detail.document?.original_filename || 'Original Scanned Invoice PDF'}
                        style={{
                          width: '100%',
                          height: '100%',
                          border: 'none',
                          background: '#525659',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          overflow: 'auto',
                          background: '#1e293b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 12,
                        }}
                      >
                        <img
                          src={fileSourceUrl}
                          alt={detail.document?.original_filename || 'Scanned Document Image'}
                          style={{
                            transform: `scale(${imageZoom / 100}) rotate(${imageRotation}deg)`,
                            transformOrigin: 'center center',
                            transition: 'transform 0.15s ease',
                            maxWidth: imageZoom <= 100 ? '100%' : 'none',
                            boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
                            borderRadius: 4,
                          }}
                        />
                      </div>
                    )
                  ) : (
                    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: '#0f172a', padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {(detail.pages || []).map((p: any) => (
                            <button
                              key={p.page_no}
                              type="button"
                              onClick={() => setActivePage(p.page_no)}
                              style={{
                                fontSize: 11,
                                padding: '3px 9px',
                                borderRadius: 4,
                                border: 'none',
                                fontWeight: activePage === p.page_no ? 800 : 500,
                                background: activePage === p.page_no ? '#2563eb' : '#334155',
                                color: '#ffffff',
                                cursor: 'pointer',
                              }}
                            >
                              PAGE {p.page_no}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyOcr}
                          style={{
                            fontSize: 10.5,
                            padding: '3px 8px',
                            borderRadius: 4,
                            border: '1px solid #475569',
                            background: '#1e293b',
                            color: '#e2e8f0',
                            cursor: 'pointer',
                          }}
                        >
                          {copiedOcr ? '✓ Copied!' : '📋 Copy Text'}
                        </button>
                      </div>
                      <pre
                        style={{
                          flex: 1,
                          margin: 0,
                          padding: 12,
                          background: '#090d16',
                          color: '#cbd5e1',
                          fontSize: 11,
                          fontFamily: 'Consolas, monospace',
                          borderRadius: 6,
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          border: '1px solid #1e293b',
                        }}
                      >
                        {detail.pages?.find((p: any) => p.page_no === activePage)?.ocr_text || 'No scanned text available on this page.'}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* RIGHT PANE: Workstation Editor (Tabs: Lines, Header, OCR, or All) */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* TAB 1: LINE-LEVEL CLASSIFICATION & ROUTING TABLE */}
              {(activeWorkspaceTab === 'LINES' || activeWorkspaceTab === 'ALL') && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 10,
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--navy)' }}>
                          LINE-LEVEL CLASSIFICATION &amp; ROUTING TABLE
                        </h3>
                        <span className="badge green" style={{ fontSize: 10 }}>INDEPENDENT ROUTING</span>
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                          ({editableLines.length} item{editableLines.length === 1 ? '' : 's'})
                        </span>
                      </div>
                      <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                        Compare line-by-line against the scanned bill on the left. Edits recalculate taxes, totals, and routing in real time.
                      </small>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {/* View Switcher: Cards vs Table */}
                      <div style={{ display: 'inline-flex', background: '#e2e8f0', padding: 2, borderRadius: 6, gap: 2 }}>
                        <button
                          type="button"
                          onClick={() => setLinesViewMode('CARDS')}
                          style={{
                            fontSize: 11,
                            padding: '4px 10px',
                            borderRadius: 4,
                            border: 'none',
                            cursor: 'pointer',
                            fontWeight: linesViewMode === 'CARDS' ? 800 : 600,
                            background: linesViewMode === 'CARDS' ? '#2563eb' : 'transparent',
                            color: linesViewMode === 'CARDS' ? '#ffffff' : '#334155',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                          title="Full-Visibility Cards: Auto-expanding descriptions, all GST numbers and routing visible simultaneously without horizontal scroll"
                        >
                          🗂️ Responsive View (Zero Scroll)
                        </button>
                        <button
                          type="button"
                          onClick={() => setLinesViewMode('TABLE')}
                          style={{
                            fontSize: 11,
                            padding: '4px 10px',
                            borderRadius: 4,
                            border: 'none',
                            cursor: 'pointer',
                            fontWeight: linesViewMode === 'TABLE' ? 800 : 600,
                            background: linesViewMode === 'TABLE' ? '#2563eb' : 'transparent',
                            color: linesViewMode === 'TABLE' ? '#ffffff' : '#334155',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                          title="23-Column spreadsheet table"
                        >
                          ▤ 23-Column Table
                        </button>
                      </div>

                      <input
                        placeholder="Filter lines (description, part#, HSN, group)..."
                        value={lineFilter}
                        onChange={(e) => setLineFilter(e.target.value)}
                        style={{ fontSize: 11, padding: '5px 8px', width: 190 }}
                      />
                      <button
                        type="button"
                        className="ghost"
                        onClick={handleAutoApplyRoutingRules}
                        style={{
                          fontSize: 11,
                          padding: '5px 12px',
                          fontWeight: 750,
                          color: '#0f766e',
                          borderColor: '#5eead4',
                          background: '#f0fdfa',
                        }}
                        title="Apply 3-Layer A–V Master Routing Rules & Delivery Challan 0% GST Gate automatically"
                      >
                        ⚡ Auto-Route A–V
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={handleAddLine}
                        style={{ fontSize: 11, padding: '5px 12px', fontWeight: 700 }}
                      >
                        + Add Line Item
                      </button>
                      <button
                        type="button"
                        className="primary"
                        onClick={handleSaveDraft}
                        disabled={savingDraft}
                        style={{
                          fontSize: 11,
                          padding: '5px 14px',
                          fontWeight: 750,
                          backgroundColor: '#2563eb',
                          borderColor: '#1d4ed8',
                          color: '#ffffff',
                        }}
                        title="Save line items directly without posting to ERP"
                      >
                        {savingDraft ? '💾 Saving…' : '💾 Save Line Items'}
                      </button>
                    </div>
                  </div>

                  {/* LINE ITEMS VIEW: RESPONSIVE CARDS (ZERO HORIZONTAL SCROLL) OR 23-COLUMN TABLE */}
                  {linesViewMode === 'CARDS' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {filteredLines.length ? (
                        filteredLines.map((l) => {
                          const originalIndex = editableLines.findIndex((item) => item.id === l.id);
                          const activeGroup = MASTER_CATEGORY_GROUPS.find((g) => g.groupName === l.categoryCode);
                          const subCategories = activeGroup?.categories || [];
                          const isSelectedRow = selectedLineId === l.id;

                          return (
                            <div
                              key={l.id}
                              onClick={() => setSelectedLineId(l.id)}
                              style={{
                                background: '#ffffff',
                                border: isSelectedRow ? '2px solid #0284c7' : '1px solid #cbd5e1',
                                borderRadius: 8,
                                padding: '12px 14px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                                boxShadow: isSelectedRow ? '0 4px 14px rgba(2, 132, 199, 0.15)' : '0 1px 3px rgba(0,0,0,0.04)',
                                transition: 'border-color 0.15s ease',
                              }}
                            >
                              {/* CARD HEADER */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <span
                                    style={{
                                      background: isSelectedRow ? '#0284c7' : '#1e293b',
                                      color: '#ffffff',
                                      fontWeight: 900,
                                      fontSize: 12,
                                      padding: '2px 8px',
                                      borderRadius: 4,
                                    }}
                                  >
                                    LINE #{l.lineNo}
                                  </span>
                                  <span className={`badge ${l.confidenceStatus === 'HIGH' ? 'green' : 'amber'}`} style={{ fontSize: 10 }}>
                                    CONFIDENCE: {(Number(l.confidence || 0.9) * 100).toFixed(0)}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const next = [...editableLines];
                                      next[originalIndex].reviewStatus =
                                        next[originalIndex].reviewStatus === 'VERIFIED' ? 'PENDING REVIEW' : 'VERIFIED';
                                      setEditableLines(next);
                                    }}
                                    style={{
                                      border: 'none',
                                      background: l.reviewStatus === 'VERIFIED' ? '#dcfce7' : '#fef9c3',
                                      color: l.reviewStatus === 'VERIFIED' ? '#15803d' : '#a16207',
                                      fontWeight: 750,
                                      fontSize: 10,
                                      padding: '3px 8px',
                                      borderRadius: 4,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {l.reviewStatus === 'VERIFIED' ? '✓ VERIFIED' : '⏳ PENDING REVIEW'}
                                  </button>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <div style={{ textAlign: 'right' }}>
                                    <span style={{ fontSize: 9.5, color: 'var(--muted)', display: 'block', fontWeight: 700 }}>
                                      LINE TOTAL
                                    </span>
                                    <span style={{ fontSize: 14, fontWeight: 900, color: 'var(--navy)' }}>
                                      ₹{Number(l.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const next = editableLines.filter((_, i) => i !== originalIndex);
                                      setEditableLines(next);
                                    }}
                                    style={{
                                      border: '1px solid #fecaca',
                                      background: '#fef2f2',
                                      color: '#dc2626',
                                      cursor: 'pointer',
                                      fontSize: 11,
                                      padding: '3px 8px',
                                      borderRadius: 4,
                                      fontWeight: 700,
                                    }}
                                    title="Delete line"
                                  >
                                    ✕ Delete
                                  </button>
                                </div>
                              </div>

                              {/* DESCRIPTION & PART / HSN ROW */}
                              <div>
                                <label style={{ fontSize: 10, fontWeight: 750, color: '#334155', display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                                  <span>DESCRIPTION (AUTO-EXPANDING HEIGHT — 100% VISIBLE)</span>
                                  <span style={{ fontSize: 9.5, color: 'var(--muted)', fontWeight: 500 }}>Wraps text dynamically; resizeable</span>
                                </label>
                                <textarea
                                  style={{
                                    width: '100%',
                                    minHeight: 48,
                                    fontSize: 12,
                                    lineHeight: 1.4,
                                    padding: '6px 8px',
                                    fontWeight: 650,
                                    borderRadius: 6,
                                    border: isSelectedRow ? '1.5px solid #0284c7' : '1px solid #cbd5e1',
                                    fontFamily: 'inherit',
                                    resize: 'vertical',
                                    background: '#f8fafc',
                                    color: '#0f172a',
                                    boxSizing: 'border-box',
                                  }}
                                  rows={Math.max(2, Math.ceil((l.description?.length || 0) / 45))}
                                  value={l.description}
                                  placeholder="Extracted line item description..."
                                  onChange={(e) => {
                                    const next = [...editableLines];
                                    next[originalIndex].description = e.target.value;
                                    setEditableLines(next);
                                  }}
                                />
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                <div>
                                  <label style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                    PART / ITEM NO
                                  </label>
                                  <input
                                    style={{ width: '100%', fontSize: 11, padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                    value={l.partNumber}
                                    placeholder="Part / Item No"
                                    onChange={(e) => {
                                      const next = [...editableLines];
                                      next[originalIndex].partNumber = e.target.value;
                                      setEditableLines(next);
                                    }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                    HSN / SAC CODE
                                  </label>
                                  <input
                                    style={{ width: '100%', fontSize: 11, padding: '4px 8px', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                    value={l.hsnCode}
                                    placeholder="HSN / SAC"
                                    onChange={(e) => {
                                      const next = [...editableLines];
                                      next[originalIndex].hsnCode = e.target.value;
                                      setEditableLines(next);
                                    }}
                                  />
                                </div>
                              </div>

                              {/* FINANCIALS & ALL GST NUMBERS (COMPLETELY VISIBLE SIDE-BY-SIDE) */}
                              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: '8px 10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                  <span style={{ fontSize: 10, fontWeight: 800, color: '#1e40af', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                                    💰 Financials &amp; GST Breakdown (All Numbers Visible)
                                  </span>
                                  <span style={{ fontSize: 9.5, color: 'var(--muted)' }}>
                                    Auto-recalculates on edit
                                  </span>
                                </div>

                                {/* Row 1: Qty, Unit, Rate, Discount, Taxable, Tax% */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(80px, 1fr))', gap: 6, alignItems: 'end' }}>
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block' }}>QTY</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'right', fontWeight: 650, borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.quantity}
                                      onChange={(e) => updateLineCalculation(originalIndex, { quantity: e.target.value })}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block' }}>UNIT</label>
                                    <input
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'center', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.unit}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].unit = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block' }}>RATE (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'right', fontWeight: 650, borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.unitRate}
                                      onChange={(e) => updateLineCalculation(originalIndex, { unitRate: e.target.value })}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block' }}>DISCOUNT (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'right', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.discount}
                                      onChange={(e) => updateLineCalculation(originalIndex, { discount: e.target.value })}
                                    />
                                  </div>
                                  <div style={{ background: '#fef3c7', padding: '2px 4px', borderRadius: 4, border: '1px solid #fde68a' }}>
                                    <label style={{ fontSize: 9, fontWeight: 800, color: '#92400e', display: 'block' }}>TAXABLE (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'right', fontWeight: 800, color: '#92400e', borderRadius: 3, border: '1px solid #f59e0b', background: '#fff', boxSizing: 'border-box' }}
                                      value={l.taxableAmount}
                                      onChange={(e) => updateLineCalculation(originalIndex, { taxableAmount: e.target.value })}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block' }}>TAX %</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '3px 5px', textAlign: 'right', fontWeight: 700, borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.taxRate}
                                      onChange={(e) => updateLineCalculation(originalIndex, { taxRate: e.target.value })}
                                    />
                                  </div>
                                </div>

                                {/* Row 2: ALL GST NUMBERS (CGST, SGST, IGST, GST TOTAL, TOTAL AMOUNT) */}
                                <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed #cbd5e1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 6, alignItems: 'center' }}>
                                  <div style={{ background: '#ecfdf5', padding: '3px 5px', borderRadius: 4, border: '1px solid #a7f3d0' }}>
                                    <label style={{ fontSize: 8.5, fontWeight: 800, color: '#065f46', display: 'block' }}>CGST (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: '#065f46', border: '1px solid #6ee7b7', borderRadius: 3, background: '#fff', boxSizing: 'border-box' }}
                                      value={l.cgstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].cgstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(e.target.value) + Number(next[originalIndex].sgstAmount) + Number(next[originalIndex].igstAmount);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </div>

                                  <div style={{ background: '#ecfdf5', padding: '3px 5px', borderRadius: 4, border: '1px solid #a7f3d0' }}>
                                    <label style={{ fontSize: 8.5, fontWeight: 800, color: '#065f46', display: 'block' }}>SGST (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: '#065f46', border: '1px solid #6ee7b7', borderRadius: 3, background: '#fff', boxSizing: 'border-box' }}
                                      value={l.sgstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].sgstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(next[originalIndex].cgstAmount) + Number(e.target.value) + Number(next[originalIndex].igstAmount);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </div>

                                  <div style={{ background: '#eff6ff', padding: '3px 5px', borderRadius: 4, border: '1px solid #bfdbfe' }}>
                                    <label style={{ fontSize: 8.5, fontWeight: 800, color: '#1e40af', display: 'block' }}>IGST (₹)</label>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: '#1e40af', border: '1px solid #93c5fd', borderRadius: 3, background: '#fff', boxSizing: 'border-box' }}
                                      value={l.igstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].igstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(next[originalIndex].cgstAmount) + Number(next[originalIndex].sgstAmount) + Number(e.target.value);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </div>

                                  <div style={{ background: '#e0f2fe', padding: '4px 6px', borderRadius: 4, border: '1px solid #bae6fd', textAlign: 'right' }}>
                                    <span style={{ fontSize: 8.5, fontWeight: 800, color: '#0369a1', display: 'block' }}>GST TOTAL</span>
                                    <span style={{ fontSize: 11.5, fontWeight: 850, color: '#0284c7' }}>
                                      ₹{Number(l.taxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>

                                  <div style={{ background: '#1e293b', padding: '4px 6px', borderRadius: 4, color: '#fff', textAlign: 'right' }}>
                                    <span style={{ fontSize: 8.5, fontWeight: 700, color: '#94a3b8', display: 'block' }}>TOTAL AMOUNT</span>
                                    <span style={{ fontSize: 12, fontWeight: 900, color: '#38bdf8' }}>
                                      ₹{Number(l.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* MASTER CLASSIFICATION & ERP ROUTING */}
                              <div style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 6, padding: '8px 10px' }}>
                                <span style={{ fontSize: 10, fontWeight: 800, color: '#334155', letterSpacing: 0.5, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
                                  ⚙️ Master Classification &amp; ERP Routing (A–V)
                                </span>

                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>
                                  {/* Category Group */}
                                  <div style={{ minWidth: 200, gridColumn: 'span 2' }}>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                      CATEGORY GROUP (A–V)
                                    </label>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', fontWeight: 650, borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.categoryCode}
                                      onChange={(e) => handleCategoryGroupChange(originalIndex, e.target.value)}
                                    >
                                      {MASTER_CATEGORY_GROUPS.map((g) => (
                                        <option key={g.groupCode} value={g.groupName}>
                                          {g.groupName}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  {/* Sub-Category */}
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                      SUB-CATEGORY
                                    </label>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.subCategory}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].subCategory = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {subCategories.length > 0 ? (
                                        subCategories.map((sub) => (
                                          <option key={sub} value={sub}>
                                            {sub}
                                          </option>
                                        ))
                                      ) : (
                                        <option value={l.subCategory || 'GENERAL'}>{l.subCategory || 'GENERAL'}</option>
                                      )}
                                    </select>
                                  </div>

                                  {/* ERP Destination */}
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                      ERP DESTINATION
                                    </label>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.destinationModule}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].destinationModule = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {ERP_DESTINATION_MODULES.map((dest) => (
                                        <option key={dest} value={dest}>
                                          {dest}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  {/* CapEx / OpEx */}
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                      CAPEX / OPEX
                                    </label>
                                    <select
                                      style={{
                                        width: '100%',
                                        fontSize: 10.5,
                                        padding: '4px 6px',
                                        fontWeight: 800,
                                        color: l.capexOrOpex === 'CAPEX' ? '#b45309' : '#047857',
                                        background: l.capexOrOpex === 'CAPEX' ? '#fef3c7' : '#d1fae5',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 4,
                                        boxSizing: 'border-box',
                                      }}
                                      value={l.capexOrOpex}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].capexOrOpex = e.target.value as 'CAPEX' | 'OPEX';
                                        setEditableLines(next);
                                      }}
                                    >
                                      <option value="CAPEX">CAPEX</option>
                                      <option value="OPEX">OPEX</option>
                                    </select>
                                  </div>

                                  {/* Costing Head */}
                                  <div>
                                    <label style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 2 }}>
                                      COSTING HEAD
                                    </label>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', borderRadius: 4, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                                      value={l.costingHead}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].costingHead = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {MASTER_COSTING_HEADS.map((head) => (
                                        <option key={head} value={head}>
                                          {head}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--muted)' }}>
                          No line items match filter.
                        </div>
                      )}
                    </div>
                  ) : (
                    /* 23-Column Responsive Table with Auto-Expanding Description and Tinted GST Columns */
                    <div className="table-wrap" style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 8, background: '#fff' }}>
                      <table style={{ minWidth: 2050, fontSize: 11 }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9', borderBottom: '2px solid #cbd5e1' }}>
                            <th style={{ width: 35, textAlign: 'center' }}>#</th>
                            <th style={{ minWidth: 260 }}>DESCRIPTION (AUTO-EXPAND)</th>
                            <th style={{ width: 110 }}>PART / ITEM NO</th>
                            <th style={{ width: 90 }}>HSN / SAC</th>
                            <th style={{ width: 65 }}>QTY</th>
                            <th style={{ width: 55 }}>UNIT</th>
                            <th style={{ width: 85 }}>RATE (₹)</th>
                            <th style={{ width: 70 }}>DISCOUNT</th>
                            <th style={{ width: 100, background: '#fef9c3' }}>TAXABLE (₹)</th>
                            <th style={{ width: 65 }}>TAX %</th>
                            <th style={{ width: 85, background: '#ecfdf5' }}>CGST (₹)</th>
                            <th style={{ width: 85, background: '#ecfdf5' }}>SGST (₹)</th>
                            <th style={{ width: 85, background: '#eff6ff' }}>IGST (₹)</th>
                            <th style={{ width: 90, background: '#e0f2fe' }}>GST TOTAL</th>
                            <th style={{ width: 115, background: '#f8fafc' }}>TOTAL AMOUNT (₹)</th>
                            <th style={{ minWidth: 200 }}>CATEGORY GROUP (A-V)</th>
                            <th style={{ minWidth: 160 }}>SUB-CATEGORY</th>
                            <th style={{ minWidth: 140 }}>ERP DESTINATION</th>
                            <th style={{ width: 85 }}>CAPEX / OPEX</th>
                            <th style={{ minWidth: 140 }}>COSTING HEAD</th>
                            <th style={{ width: 75, textAlign: 'center' }}>CONFIDENCE</th>
                            <th style={{ width: 95, textAlign: 'center' }}>STATUS</th>
                            <th style={{ width: 40, textAlign: 'center' }}>DEL</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredLines.length ? (
                            filteredLines.map((l) => {
                              const originalIndex = editableLines.findIndex((item) => item.id === l.id);
                              const activeGroup = MASTER_CATEGORY_GROUPS.find((g) => g.groupName === l.categoryCode);
                              const subCategories = activeGroup?.categories || [];
                              const isSelectedRow = selectedLineId === l.id;

                              return (
                                <tr
                                  key={l.id}
                                  onClick={() => setSelectedLineId(l.id)}
                                  style={{
                                    borderBottom: '1px solid #e2e8f0',
                                    background: isSelectedRow ? '#f0f9ff' : undefined,
                                  }}
                                >
                                  {/* Line No */}
                                  <td style={{ textAlign: 'center', fontWeight: 800, color: isSelectedRow ? '#0284c7' : 'var(--muted)' }}>
                                    {l.lineNo}
                                  </td>

                                  {/* Description (Auto-Expanding Multi-line Textarea) */}
                                  <td>
                                    <textarea
                                      style={{
                                        width: '100%',
                                        minWidth: 250,
                                        fontSize: 11,
                                        padding: '4px 6px',
                                        fontWeight: 650,
                                        borderColor: isSelectedRow ? '#38bdf8' : '#cbd5e1',
                                        borderRadius: 4,
                                        resize: 'vertical',
                                        lineHeight: 1.35,
                                        minHeight: 44,
                                        fontFamily: 'inherit',
                                        boxSizing: 'border-box',
                                      }}
                                      rows={Math.max(2, Math.ceil((l.description?.length || 0) / 32))}
                                      value={l.description}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].description = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* Part Number */}
                                  <td>
                                    <input
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.partNumber}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].partNumber = e.target.value;
                                        setEditableLines(next);
                                      }}
                                      placeholder="Part ID"
                                    />
                                  </td>

                                  {/* HSN */}
                                  <td>
                                    <input
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.hsnCode}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].hsnCode = e.target.value;
                                        setEditableLines(next);
                                      }}
                                      placeholder="HSN"
                                    />
                                  </td>

                                  {/* Quantity */}
                                  <td>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', boxSizing: 'border-box' }}
                                      value={l.quantity}
                                      onChange={(e) => updateLineCalculation(originalIndex, { quantity: e.target.value })}
                                    />
                                  </td>

                                  {/* Unit */}
                                  <td>
                                    <input
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.unit}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].unit = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* Rate */}
                                  <td>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', boxSizing: 'border-box' }}
                                      value={l.unitRate}
                                      onChange={(e) => updateLineCalculation(originalIndex, { unitRate: e.target.value })}
                                    />
                                  </td>

                                  {/* Discount */}
                                  <td>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', boxSizing: 'border-box' }}
                                      value={l.discount}
                                      onChange={(e) => updateLineCalculation(originalIndex, { discount: e.target.value })}
                                    />
                                  </td>

                                  {/* Taxable Value */}
                                  <td style={{ background: '#fefce8' }}>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', fontWeight: 750, textAlign: 'right', color: '#92400e', boxSizing: 'border-box' }}
                                      value={l.taxableAmount}
                                      onChange={(e) => updateLineCalculation(originalIndex, { taxableAmount: e.target.value })}
                                    />
                                  </td>

                                  {/* Tax Rate % */}
                                  <td>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', boxSizing: 'border-box' }}
                                      value={l.taxRate}
                                      onChange={(e) => updateLineCalculation(originalIndex, { taxRate: e.target.value })}
                                    />
                                  </td>

                                  {/* CGST */}
                                  <td style={{ background: '#f0fdf4' }}>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', fontWeight: 650, color: '#065f46', boxSizing: 'border-box' }}
                                      value={l.cgstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].cgstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(e.target.value) + Number(next[originalIndex].sgstAmount) + Number(next[originalIndex].igstAmount);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* SGST */}
                                  <td style={{ background: '#f0fdf4' }}>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', fontWeight: 650, color: '#065f46', boxSizing: 'border-box' }}
                                      value={l.sgstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].sgstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(next[originalIndex].cgstAmount) + Number(e.target.value) + Number(next[originalIndex].igstAmount);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* IGST */}
                                  <td style={{ background: '#eff6ff' }}>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', textAlign: 'right', fontWeight: 650, color: '#1e40af', boxSizing: 'border-box' }}
                                      value={l.igstAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].igstAmount = e.target.value;
                                        next[originalIndex].taxAmount = Number(next[originalIndex].cgstAmount) + Number(next[originalIndex].sgstAmount) + Number(e.target.value);
                                        next[originalIndex].totalAmount = Number(next[originalIndex].taxableAmount) + Number(next[originalIndex].taxAmount);
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* GST Total */}
                                  <td style={{ textAlign: 'right', fontWeight: 800, padding: '4px 8px', color: '#0369a1', background: '#e0f2fe' }}>
                                    ₹{Number(l.taxAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                  </td>

                                  {/* Total Amount */}
                                  <td style={{ background: '#f8fafc' }}>
                                    <input
                                      type="number"
                                      style={{ width: '100%', fontSize: 11, padding: '4px 6px', fontWeight: 800, textAlign: 'right', color: 'var(--navy)', boxSizing: 'border-box' }}
                                      value={l.totalAmount}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].totalAmount = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    />
                                  </td>

                                  {/* Category Group */}
                                  <td>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', fontWeight: 650, boxSizing: 'border-box' }}
                                      value={l.categoryCode}
                                      onChange={(e) => handleCategoryGroupChange(originalIndex, e.target.value)}
                                    >
                                      {MASTER_CATEGORY_GROUPS.map((g) => (
                                        <option key={g.groupCode} value={g.groupName}>
                                          {g.groupName}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  {/* Sub-Category */}
                                  <td>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.subCategory}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].subCategory = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {subCategories.length > 0 ? (
                                        subCategories.map((sub) => (
                                          <option key={sub} value={sub}>
                                            {sub}
                                          </option>
                                        ))
                                      ) : (
                                        <option value={l.subCategory || 'GENERAL'}>{l.subCategory || 'GENERAL'}</option>
                                      )}
                                    </select>
                                  </td>

                                  {/* ERP Destination */}
                                  <td>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.destinationModule}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].destinationModule = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {ERP_DESTINATION_MODULES.map((dest) => (
                                        <option key={dest} value={dest}>
                                          {dest}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  {/* CapEx / OpEx */}
                                  <td style={{ textAlign: 'center' }}>
                                    <select
                                      style={{
                                        fontSize: 10,
                                        padding: '3px 6px',
                                        fontWeight: 800,
                                        color: l.capexOrOpex === 'CAPEX' ? '#b45309' : '#047857',
                                        background: l.capexOrOpex === 'CAPEX' ? '#fef3c7' : '#d1fae5',
                                        border: '1px solid #cbd5e1',
                                        borderRadius: 4,
                                        boxSizing: 'border-box',
                                      }}
                                      value={l.capexOrOpex}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].capexOrOpex = e.target.value as 'CAPEX' | 'OPEX';
                                        setEditableLines(next);
                                      }}
                                    >
                                      <option value="CAPEX">CAPEX</option>
                                      <option value="OPEX">OPEX</option>
                                    </select>
                                  </td>

                                  {/* Costing Head */}
                                  <td>
                                    <select
                                      style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', boxSizing: 'border-box' }}
                                      value={l.costingHead}
                                      onChange={(e) => {
                                        const next = [...editableLines];
                                        next[originalIndex].costingHead = e.target.value;
                                        setEditableLines(next);
                                      }}
                                    >
                                      {MASTER_COSTING_HEADS.map((head) => (
                                        <option key={head} value={head}>
                                          {head}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  {/* Confidence */}
                                  <td style={{ textAlign: 'center' }}>
                                    <span className={`badge ${l.confidenceStatus === 'HIGH' ? 'green' : 'amber'}`} style={{ fontSize: 9 }}>
                                      {(Number(l.confidence || 0.9) * 100).toFixed(0)}%
                                    </span>
                                  </td>

                                  {/* Status */}
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = [...editableLines];
                                        next[originalIndex].reviewStatus =
                                          next[originalIndex].reviewStatus === 'VERIFIED' ? 'PENDING REVIEW' : 'VERIFIED';
                                        setEditableLines(next);
                                      }}
                                      style={{
                                        border: 'none',
                                        background: l.reviewStatus === 'VERIFIED' ? '#dcfce7' : '#fef9c3',
                                        color: l.reviewStatus === 'VERIFIED' ? '#15803d' : '#a16207',
                                        fontWeight: 750,
                                        fontSize: 9.5,
                                        padding: '3px 6px',
                                        borderRadius: 4,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      {l.reviewStatus === 'VERIFIED' ? '✓ VERIFIED' : '⏳ PENDING'}
                                    </button>
                                  </td>

                                  {/* Delete Action */}
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = editableLines.filter((_, i) => i !== originalIndex);
                                        setEditableLines(next);
                                      }}
                                      style={{
                                        border: 'none',
                                        background: 'transparent',
                                        color: '#ef4444',
                                        cursor: 'pointer',
                                        fontSize: 13,
                                        padding: 2,
                                      }}
                                      title="Delete line"
                                    >
                                      ✕
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          ) : (
                            <tr>
                              <td colSpan={23}><div className="empty">No line items match filter.</div></td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Reconciliation Totals Banner */}
                  <div
                    style={{
                      marginTop: 14,
                      padding: '12px 18px',
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: 8,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                      <div>
                        <span style={{ fontSize: 10, color: 'var(--muted)', display: 'block', fontWeight: 700 }}>
                          LINE ITEMS TAXABLE SUM
                        </span>
                        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--navy)' }}>
                          ₹{linesSummary.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div>
                        <span style={{ fontSize: 10, color: 'var(--muted)', display: 'block', fontWeight: 700 }}>
                          TOTAL GST SUM
                        </span>
                        <span style={{ fontSize: 14, fontWeight: 800, color: '#0369a1' }}>
                          ₹{linesSummary.tax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div>
                        <span style={{ fontSize: 10, color: 'var(--muted)', display: 'block', fontWeight: 700 }}>
                          TOTAL LINES SUM
                        </span>
                        <span style={{ fontSize: 16, fontWeight: 900, color: 'var(--green)' }}>
                          ₹{linesSummary.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* Document Header Total Comparison */}
                    {(() => {
                      const headerTotal = Number(
                        editableFields.find((f) => f.fieldName === 'total_invoice_amount')?.reviewedValue || 0
                      );
                      const diff = Math.abs(headerTotal - linesSummary.total);
                      const isMatch = diff < 1.0;
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                            INVOICE HEADER: <b>₹{headerTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b>
                          </span>
                          <span
                            className={`badge ${isMatch ? 'green' : 'amber'}`}
                            style={{ fontSize: 11, padding: '4px 8px' }}
                          >
                            {isMatch ? '✓ RECONCILED' : `VARIANCE: ₹${diff.toFixed(2)}`}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* TAB 2: EXTRACTED CANONICAL FIELDS */}
              {(activeWorkspaceTab === 'HEADER' || activeWorkspaceTab === 'ALL') && (
                <div style={{ marginTop: activeWorkspaceTab === 'ALL' ? 24 : 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--navy)' }}>
                        EXTRACTED CANONICAL FIELDS
                      </h3>
                      <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                        All labels in CAPITAL LETTERS. Verify vendor, invoice number, dates, and GST details against the scanned bill.
                      </small>
                    </div>

                    {/* Card / Section Filter */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        className={activeHeaderTab === 'ALL' ? 'primary' : 'ghost'}
                        onClick={() => setActiveHeaderTab('ALL')}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        CORE FIELDS ({editableFields.filter((f) => !f.optional).length})
                      </button>
                      <button
                        type="button"
                        className={activeHeaderTab === 'VENDOR' ? 'primary' : 'ghost'}
                        onClick={() => setActiveHeaderTab('VENDOR')}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        VENDOR &amp; SUPPLIER
                      </button>
                      <button
                        type="button"
                        className={activeHeaderTab === 'DOCUMENT' ? 'primary' : 'ghost'}
                        onClick={() => setActiveHeaderTab('DOCUMENT')}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        DOCUMENT &amp; LOGISTICS
                      </button>
                      <button
                        type="button"
                        className={activeHeaderTab === 'FINANCIAL' ? 'primary' : 'ghost'}
                        onClick={() => setActiveHeaderTab('FINANCIAL')}
                        style={{ fontSize: 11, padding: '4px 10px' }}
                      >
                        TAX &amp; FINANCIAL
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => setShowOptionalFields((v) => !v)}
                        style={{
                          fontSize: 11,
                          padding: '4px 10px',
                          borderColor: showOptionalFields ? '#0f766e' : '#cbd5e1',
                          color: showOptionalFields ? '#0f766e' : '#475569',
                          background: showOptionalFields ? '#f0fdfa' : '#ffffff',
                          fontWeight: 700,
                        }}
                      >
                        {showOptionalFields ? '▾ Hide Optional & UCON' : `▸ Optional & UCON (${optionalFieldsCount})`}
                      </button>
                    </div>
                  </div>

                  {/* Field Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                      gap: 12,
                      background: '#f8fafc',
                      padding: 14,
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    {displayedFields.map((f) => {
                      const globalIdx = editableFields.findIndex((item) => item.fieldCode === f.fieldCode);
                      const isMissing = !f.reviewedValue || f.reviewedValue === 'NOT AVAILABLE' || f.reviewedValue === 'NEEDS REVIEW';
                      const badgeText = !isMissing
                        ? f.autoSource === 'AUTO_VENDOR'
                          ? 'AUTO · VENDOR'
                          : f.autoSource === 'AUTO_UCON'
                          ? 'AUTO · UCON'
                          : f.autoSource === 'AUTO_CALC'
                          ? 'AUTO · CALC'
                          : `${(Number(f.confidence || 0.92) * 100).toFixed(0)}%`
                        : f.required
                        ? 'MISSING'
                        : 'OPTIONAL';
                      const badgeClass = !isMissing
                        ? 'green'
                        : f.required
                        ? 'red'
                        : '';
                      return (
                        <div
                          key={f.fieldCode}
                          style={{
                            background: '#fff',
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: isMissing && f.required ? '1.5px solid #f87171' : '1px solid #cbd5e1',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--navy)', letterSpacing: '0.4px' }}>
                              {f.displayLabel} {f.required && <span style={{ color: '#ef4444' }}>*</span>}
                            </span>
                            <span
                              className={badgeClass ? `badge ${badgeClass}` : undefined}
                              style={
                                badgeClass
                                  ? { fontSize: 9, padding: '2px 5px' }
                                  : {
                                      fontSize: 9,
                                      padding: '2px 6px',
                                      borderRadius: 99,
                                      background: '#f1f5f9',
                                      color: '#64748b',
                                      fontWeight: 700,
                                    }
                              }
                            >
                              {badgeText}
                            </span>
                          </div>

                          {f.fieldCode === 'DOCUMENT_TYPE' ? (
                            <select
                              style={{
                                width: '100%',
                                fontSize: 12,
                                fontWeight: 700,
                                color: !isMissing ? '#0f172a' : '#94a3b8',
                                padding: '5px 8px',
                                border: isMissing && f.required ? '1.5px solid #f87171' : '1px solid #cbd5e1',
                                borderRadius: 5,
                                background: '#fff',
                                cursor: 'pointer',
                              }}
                              value={CANONICAL_DOCUMENT_TYPES.includes(f.reviewedValue as any) ? f.reviewedValue : ''}
                              onChange={(e) => {
                                const next = [...editableFields];
                                next[globalIdx].reviewedValue = e.target.value;
                                next[globalIdx].value = e.target.value;
                                next[globalIdx].confidence = e.target.value ? 1.0 : 0.5;
                                next[globalIdx].confidenceStatus = e.target.value ? 'HIGH' : 'LOW';
                                setEditableFields(next);
                              }}
                            >
                              <option value="">-- SELECT DOCUMENT TYPE --</option>
                              {CANONICAL_DOCUMENT_TYPES.map((dt) => (
                                <option key={dt} value={dt}>
                                  {dt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              style={{
                                width: '100%',
                                fontSize: 12,
                                fontWeight: isMissing ? 500 : 650,
                                color: isMissing ? '#64748b' : '#0f172a',
                                padding: '5px 8px',
                                border: '1px solid #e2e8f0',
                                borderRadius: 5,
                                background: isMissing ? '#f8fafc' : '#fff',
                              }}
                              value={isMissing ? '' : f.reviewedValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                const next = [...editableFields];
                                next[globalIdx].reviewedValue = val;
                                next[globalIdx].value = val;
                                // Auto-recalculate Financial Year live when Document Date changes
                                if (f.fieldCode === 'DOCUMENT_DATE') {
                                  const fy = computeIndianFY(val);
                                  const fyIdx = next.findIndex((item) => item.fieldCode === 'FINANCIAL_YEAR');
                                  if (fy && fyIdx >= 0) {
                                    next[fyIdx].reviewedValue = fy;
                                    next[fyIdx].value = fy;
                                    next[fyIdx].autoSource = 'AUTO_CALC';
                                  }
                                }
                                // Auto-recalculate GST Total live when CGST / SGST / IGST change
                                if (['CGST_AMOUNT', 'SGST_AMOUNT', 'IGST_AMOUNT'].includes(f.fieldCode)) {
                                  const getN = (code: string) => Number(next.find((x) => x.fieldCode === code)?.reviewedValue || 0) || 0;
                                  const sum = Number((getN('CGST_AMOUNT') + getN('SGST_AMOUNT') + getN('IGST_AMOUNT')).toFixed(2));
                                  const taxIdx = next.findIndex((item) => item.fieldCode === 'TOTAL_TAX_AMOUNT');
                                  if (taxIdx >= 0) {
                                    next[taxIdx].reviewedValue = String(sum);
                                    next[taxIdx].value = String(sum);
                                    next[taxIdx].autoSource = 'AUTO_CALC';
                                  }
                                }
                                setEditableFields(next);
                              }}
                              placeholder={f.required ? 'Enter required value…' : 'Optional — leave blank if not on bill'}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 3: SCANNED RAW OCR TEXT */}
              {activeWorkspaceTab === 'OCR_TEXT' && (
                <div style={{ background: '#fff', padding: 18, borderRadius: 10, border: '1px solid #cbd5e1' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--navy)' }}>
                        SCANNED RAW OCR TEXT STREAM ({detail.pages?.length || 1} PAGES)
                      </h3>
                      <small style={{ color: 'var(--muted)', fontSize: 11 }}>
                        Complete, unedited optical character recognition text extracted directly from document pages.
                      </small>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {(detail.pages || []).map((p: any) => (
                        <button
                          key={p.page_no}
                          type="button"
                          className={activePage === p.page_no ? 'primary' : 'ghost'}
                          onClick={() => setActivePage(p.page_no)}
                          style={{ fontSize: 11, padding: '4px 10px' }}
                        >
                          PAGE {p.page_no}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleCopyOcr}
                        className="ghost"
                        style={{ fontSize: 11, padding: '4px 10px', fontWeight: 700 }}
                      >
                        {copiedOcr ? '✓ Copied!' : '📋 Copy Page Text'}
                      </button>
                    </div>
                  </div>
                  <pre
                    style={{
                      padding: 16,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      fontSize: 12,
                      fontFamily: 'Consolas, monospace',
                      borderRadius: 8,
                      minHeight: 450,
                      maxHeight: 650,
                      overflowY: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      lineHeight: 1.5,
                    }}
                  >
                    {detail.pages?.find((p: any) => p.page_no === activePage)?.ocr_text || 'No scanned text available on this page.'}
                  </pre>
                </div>
              )}

              {/* Controlled ERP Posting Action Bar */}
              <div
                style={{
                  marginTop: 16,
                  padding: 18,
                  background: 'linear-gradient(180deg, #fcfdfe, #f0f7ff)',
                  border: '1.5px solid #bfdbfe',
                  borderRadius: 12,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, fontWeight: 850, color: 'var(--navy)', letterSpacing: '0.5px' }}>
                    CONTROLLED ERP POSTING GATEWAY
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                    Atomically registers invoice ledger, CapEx fixed asset records, inventory movements, and audit log.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="danger"
                    disabled={deleting}
                    onClick={() => handleDeleteDocument()}
                    style={{ padding: '10px 16px', fontSize: 13, background: '#fee2e2', color: '#b91c1c', borderColor: '#fca5a5' }}
                  >
                    {deleting ? 'Deleting…' : '🗑️ Delete Document'}
                  </button>

                  <button
                    type="button"
                    className="secondary"
                    disabled={savingDraft}
                    onClick={handleSaveDraft}
                    style={{
                      padding: '10px 18px',
                      fontSize: 13,
                      fontWeight: 750,
                      background: '#2563eb',
                      borderColor: '#1d4ed8',
                      color: '#ffffff',
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.2)',
                    }}
                    title="Save current line items and canonical fields without posting to live ERP"
                  >
                    {savingDraft ? '💾 Saving…' : '💾 Save Changes (Keep in Queue)'}
                  </button>

                  <button
                    type="button"
                    className="primary"
                    disabled={posting}
                    onClick={handleControlledERPPost}
                    style={{
                      padding: '10px 22px',
                      fontSize: 13,
                      fontWeight: 750,
                      background: 'var(--green)',
                      borderColor: 'var(--green)',
                      boxShadow: '0 4px 14px rgba(22, 132, 91, 0.25)',
                    }}
                  >
                    {posting ? 'Posting to ERP…' : '✓ Approve and Post to ERP'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
