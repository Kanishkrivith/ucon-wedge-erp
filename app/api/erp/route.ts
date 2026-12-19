import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { getSessionUser, requireSuperAdmin } from '@/lib/auth';

const ok = NextResponse.json;

export async function GET(req: Request) {
  try {
    const u = await getSessionUser();
    if (!u) return ok({ error: 'Unauthorized' }, { status: 401 });

    const url = new URL(req.url);
    const resource = url.searchParams.get('resource') || 'dashboard';

    // 1. Management Command Center / Dashboard
    if (resource === 'dashboard') {
      const [prod, exp, inv, cap, users, docs, capexMachines, latestRec, steelSum] = await Promise.all([
        pool.query(`
          SELECT
            COALESCE(SUM(qty_out), 0) AS good,
            COALESCE(SUM(qty_rejected), 0) AS rejected
          FROM daily_production
          WHERE production_date >= date_trunc('month', current_date)
        `),
        pool.query(`
          SELECT COALESCE(SUM(amount), 0) AS amount
          FROM monthly_expenses e
          LEFT JOIN documents d ON d.id = e.document_id
          WHERE COALESCE(d.is_duplicate, false) = false
            AND e.expense_month = (SELECT MAX(expense_month) FROM monthly_expenses)
        `),
        pool.query(`SELECT COUNT(*) AS count FROM invoices WHERE status = 'PENDING_REVIEW'`),
        pool.query(`
          SELECT
            COUNT(*) AS count,
            COALESCE(SUM(base_cost), 0) AS base_cost,
            COALESCE(SUM(gst_amount), 0) AS gst_amount,
            COALESCE(SUM(amount), 0) AS amount,
            COALESCE(SUM(billed_invoice_total), 0) AS billed_total
          FROM capex
        `),
        pool.query(`SELECT COUNT(*) AS count FROM users WHERE account_status = 'PENDING'`),
        pool.query(`
          SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW') AS pending,
            COUNT(*) FILTER (WHERE status = 'VERIFIED') AS verified
          FROM documents
        `),
        pool.query(`
          SELECT
            machine_code, machine_name, category_group, manufacturer,
            po_number, po_date, invoice_number, invoice_date,
            base_cost, gst_amount, total_cost, billed_invoice_total, verification_status
          FROM machines
          ORDER BY COALESCE(display_order, 100), machine_code
        `),
        pool.query(`
          SELECT * FROM monthly_production_reconciliation
          ORDER BY month_key DESC LIMIT 1
        `),
        pool.query(`
          SELECT COALESCE(SUM(qty_in_ton), 0)::numeric AS total_mt
          FROM inward_registry WHERE flow_stage = 'RAW_MATERIAL_STEEL'
        `),
      ]);

      const lr = latestRec.rows[0] || null;
      const good = lr ? Number(lr.official_overall_slitting || 0) : Number(prod.rows[0].good);
      const rejected = lr
        ? Number(lr.official_cnc_rej || 0) + Number(lr.official_tap1_rej || 0) + Number(lr.official_tap2_rej || 0) + Number(lr.official_tap3_rej || 0)
        : Number(prod.rows[0].rejected);
      const total = good + rejected;
      const yieldPct = total > 0 ? ((good / total) * 100).toFixed(2) + '%' : '—';

      return ok({
        metrics: {
          latestProductionMonth: lr?.month_key || '2026-12',
          monthlyGood: good,
          monthlyTapping: lr ? Number(lr.official_tap1_ok || 0) + Number(lr.official_tap2_ok || 0) + Number(lr.official_tap3_ok || 0) : 0,
          monthlyCncInput: lr ? Number(lr.cnc_input_total || 0) : 0,
          monthlySentToStore: lr ? Number(lr.sent_to_store_qty || 0) : 0,
          monthlyReadyToSite: lr ? Number(lr.ready_to_site_qty || 0) : 0,
          monthlyHtPending: lr ? Number(lr.ht_not_received_qty || 0) : 0,
          monthlyRejected: rejected,
          yieldPct,
          totalSteelPurchasedMT: Number(Number(steelSum.rows[0]?.total_mt || 0).toFixed(3)),
          monthlyExpenses: Number(exp.rows[0].amount),
          totalCapex: Number(cap.rows[0].amount),
          capexBaseCost: Number(cap.rows[0].base_cost),
          capexGstAmount: Number(cap.rows[0].gst_amount),
          capexBilledTotal: Number(cap.rows[0].billed_total),
          capexMachineCount: Number(cap.rows[0].count),
          pendingInvoices: Number(inv.rows[0].count),
          pendingDocuments: Number(docs.rows[0].pending),
          totalDocuments: Number(docs.rows[0].total),
          verifiedDocuments: Number(docs.rows[0].verified),
          pendingUsers: Number(users.rows[0].count),
        },
        capexMachines: capexMachines.rows,
      });
    }

    // 2. Production
    if (resource === 'production') {
      const [rows, stages, machines, vendors, batches] = await Promise.all([
        pool.query(`
          SELECT
            dp.id,
            dp.production_date,
            ps.name AS stage,
            ps.code AS stage_code,
            dp.qty_in,
            dp.qty_out,
            dp.qty_rejected,
            dp.rejection_reason,
            dp.operator_name,
            dp.notes,
            COALESCE(pb.batch_code, '-') AS batch_code,
            m.machine_name,
            v.canonical_name AS vendor_name
          FROM daily_production dp
          JOIN process_stages ps ON ps.id = dp.process_stage_id
          LEFT JOIN production_batches pb ON pb.id = dp.batch_id
          LEFT JOIN machines m ON m.id = dp.machine_id
          LEFT JOIN vendors v ON v.id = dp.vendor_id
          ORDER BY dp.production_date DESC, dp.created_at DESC
          LIMIT 250
        `),
        pool.query(`SELECT id, code, name, sequence_no FROM process_stages WHERE active = true ORDER BY sequence_no`),
        pool.query(`SELECT id, machine_code, machine_name, machine_type FROM machines WHERE status = 'ACTIVE' ORDER BY machine_code`),
        pool.query(`SELECT id, canonical_name, category FROM vendors WHERE active = true ORDER BY canonical_name`),
        pool.query(`SELECT id, batch_code, material_lot, status FROM production_batches ORDER BY created_at DESC LIMIT 50`),
      ]);

      return ok({
        rows: rows.rows,
        stages: stages.rows,
        machines: machines.rows,
        vendors: vendors.rows,
        batches: batches.rows,
      });
    }

    // 3. Inventory
    if (resource === 'inventory') {
      const [items, movements] = await Promise.all([
        pool.query(`
          SELECT
            ii.id,
            ii.item_code,
            ii.item_name,
            ii.item_type,
            ii.unit,
            ii.reorder_level,
            COALESCE(SUM(
              CASE
                WHEN im.movement_type IN ('RECEIPT', 'PRODUCTION_IN', 'ADJUSTMENT') THEN im.quantity
                WHEN im.movement_type IN ('ISSUE', 'PRODUCTION_OUT', 'REJECTION', 'DISPATCH') THEN -im.quantity
                ELSE 0
              END
            ), 0) AS current_stock
          FROM inventory_items ii
          LEFT JOIN inventory_movements im ON im.item_id = ii.id
          WHERE ii.active = true
          GROUP BY ii.id, ii.item_code, ii.item_name, ii.item_type, ii.unit, ii.reorder_level
          ORDER BY ii.item_type, ii.item_code
        `),
        pool.query(`
          SELECT
            im.id,
            im.movement_date,
            im.movement_type,
            im.quantity,
            im.unit_cost,
            COALESCE(pb.batch_code, '-') AS batch_code,
            COALESCE(d.document_number, '-') AS document_ref,
            ii.item_code,
            ii.item_name,
            ii.unit,
            u.name AS entered_by_name
          FROM inventory_movements im
          JOIN inventory_items ii ON ii.id = im.item_id
          LEFT JOIN production_batches pb ON pb.id = im.batch_id
          LEFT JOIN documents d ON d.id = im.reference_document_id
          LEFT JOIN users u ON u.id = im.entered_by
          ORDER BY im.movement_date DESC
          LIMIT 100
        `),
      ]);

      return ok({ items: items.rows, movements: movements.rows });
    }

    // 4. Vendors Master & Stock Integration
    if (resource === 'vendors') {
      const [vRes, stockRes] = await Promise.all([
        pool.query(`
          SELECT
            v.id,
            v.canonical_name,
            COALESCE(v.vendor_type, v.category) AS vendor_type,
            v.category,
            v.country,
            v.gstin,
            v.pan,
            v.address,
            v.city,
            v.state,
            v.email,
            v.phone,
            v.contact_name,
            v.material_supplied,
            v.inward_stock_type,
            v.conversion_rule,
            v.scrap_applicable,
            v.default_category_group,
            v.default_sub_category,
            v.default_destination_module,
            v.default_capex_or_opex,
            v.default_costing_head,
            v.active,
            v.created_at,
            COUNT(DISTINCT d.id) AS document_count,
            COALESCE(SUM(dli.total_amount), 0) AS total_spend
          FROM vendors v
          LEFT JOIN documents d ON d.vendor_id = v.id
          LEFT JOIN document_line_items dli ON dli.document_id = d.id
          GROUP BY v.id
          ORDER BY v.canonical_name
        `),
        pool.query(`
          SELECT
            ii.id,
            ii.item_code,
            ii.item_name,
            ii.item_type,
            ii.unit,
            ii.yield_factor,
            ii.scrap_recovery_rate,
            COALESCE(SUM(
              CASE
                WHEN im.movement_type IN ('RECEIPT', 'PRODUCTION_IN', 'ADJUSTMENT') THEN im.quantity
                WHEN im.movement_type IN ('ISSUE', 'PRODUCTION_OUT', 'REJECTION', 'DISPATCH') THEN -im.quantity
                ELSE 0
              END
            ), 0) AS current_stock
          FROM inventory_items ii
          LEFT JOIN inventory_movements im ON im.item_id = ii.id
          WHERE ii.active = true
          GROUP BY ii.id
          ORDER BY ii.item_type, ii.item_code
        `),
      ]);

      return ok({
        rows: vRes.rows,
        stocks: stockRes.rows,
      });
    }

    if (resource === 'purchase') {
      const [orders, invoices, rates] = await Promise.all([
        pool.query(`
          SELECT po.id, po.po_number, po.po_date, po.status, po.total_amount, COALESCE(v.canonical_name, 'Unknown Vendor') AS vendor
          FROM purchase_orders po
          LEFT JOIN vendors v ON v.id = po.vendor_id
          ORDER BY po.po_date DESC
          LIMIT 100
        `),
        pool.query(`
          SELECT inv.id, inv.invoice_number, inv.invoice_date, inv.subtotal, inv.total_amount, inv.payment_status, inv.status, COALESCE(v.canonical_name, 'Direct Purchase') AS vendor
          FROM invoices inv
          LEFT JOIN vendors v ON v.id = inv.vendor_id
          ORDER BY inv.invoice_date DESC NULLS LAST
          LIMIT 100
        `),
        pool.query(`
          SELECT vr.*, v.canonical_name AS vendor_name, ps.name AS process_name
          FROM vendor_rates vr
          JOIN vendors v ON v.id = vr.vendor_id
          LEFT JOIN process_stages ps ON ps.id = vr.process_stage_id
          ORDER BY vr.effective_from DESC
        `),
      ]);
      return ok({ orders: orders.rows, invoices: invoices.rows, rates: rates.rows });
    }

    // 5. Machines & CapEx
    if (resource === 'machines') {
      const [machines, capex, docStats] = await Promise.all([
        pool.query(`
          SELECT
            m.*,
            v.canonical_name AS vendor,
            v.gstin AS vendor_gstin
          FROM machines m
          LEFT JOIN vendors v ON v.id = m.vendor_id
          ORDER BY COALESCE(m.display_order, 100), m.machine_code
        `),
        pool.query(`
          SELECT
            c.*,
            m.machine_name,
            m.machine_type,
            m.model,
            m.serial_number,
            m.line_items_json,
            v.canonical_name AS vendor_name,
            v.gstin AS vendor_gstin
          FROM capex c
          LEFT JOIN machines m ON m.id = c.machine_id
          LEFT JOIN vendors v ON v.id = c.vendor_id
          ORDER BY COALESCE(c.display_order, 100), c.purchase_date DESC
        `),
        pool.query(`
          SELECT
            COUNT(*) AS total_docs,
            COUNT(*) FILTER (WHERE status = 'VERIFIED') AS verified_docs
          FROM documents
        `),
      ]);

      const mRows = machines.rows;
      const totalBaseCost = mRows.reduce((s: number, r: any) => s + Number(r.base_cost || 0), 0);
      const totalGstAmount = mRows.reduce((s: number, r: any) => s + Number(r.gst_amount || 0), 0);
      const totalCapexWithGst = mRows.reduce((s: number, r: any) => s + Number(r.total_cost || r.purchase_cost || 0), 0);
      const totalPackingAndAccessories = mRows.reduce((s: number, r: any) => s + Number(r.packing_and_accessories || 0), 0);
      const totalBilledInvoices = mRows.reduce((s: number, r: any) => s + Number(r.billed_invoice_total || r.total_cost || 0), 0);

      return ok({
        machines: mRows,
        capex: capex.rows,
        summary: {
          machineCount: mRows.length,
          activeCount: mRows.filter((r: any) => r.status === 'ACTIVE').length,
          totalBaseCost,
          totalGstAmount,
          totalCapexWithGst,
          totalPackingAndAccessories,
          totalBilledInvoices,
          totalScannedDocs: Number(docStats.rows[0]?.total_docs || 535),
          verifiedScannedDocs: Number(docStats.rows[0]?.verified_docs || 535),
        },
      });
    }

    // 6. Tools & Consumables
    if (resource === 'tools') {
      const [tools, events] = await Promise.all([
        pool.query(`
          SELECT t.*, ps.name AS stage
          FROM tools t
          LEFT JOIN process_stages ps ON ps.id = t.process_stage_id
          ORDER BY t.tool_code
        `),
        pool.query(`
          SELECT tle.*, t.tool_code, t.tool_name, m.machine_name
          FROM tool_life_events tle
          JOIN tools t ON t.id = tle.tool_id
          LEFT JOIN machines m ON m.id = tle.machine_id
          ORDER BY tle.event_date DESC
          LIMIT 100
        `),
      ]);
      return ok({ tools: tools.rows, events: events.rows });
    }

    // 7. Costing & Monthly Business Snapshot
    if (resource === 'costing') {
      const [expenses, production, capex] = await Promise.all([
        pool.query(`
          SELECT
            to_char(expense_month, 'YYYY-MM') AS month,
            category,
            subcategory,
            SUM(amount) AS total_amount
          FROM monthly_expenses
          GROUP BY to_char(expense_month, 'YYYY-MM'), category, subcategory
          ORDER BY month DESC
        `),
        pool.query(`
          SELECT
            to_char(production_date, 'YYYY-MM') AS month,
            SUM(qty_in) AS total_in,
            SUM(qty_out) AS total_out,
            SUM(qty_rejected) AS total_rejected
          FROM daily_production
          GROUP BY to_char(production_date, 'YYYY-MM')
          ORDER BY month DESC
        `),
        pool.query(`
          SELECT
            to_char(purchase_date, 'YYYY-MM') AS month,
            SUM(amount) AS capex_investment
          FROM capex
          GROUP BY to_char(purchase_date, 'YYYY-MM')
          ORDER BY month DESC
        `),
      ]);

      return ok({
        expenses: expenses.rows,
        production: production.rows,
        capex: capex.rows,
      });
    }

    // 8. Admin Users & Permissions
    if (resource === 'admin') {
      await requireSuperAdmin();
      const [users, audit, rolesRes] = await Promise.all([
        pool.query(`
          SELECT id, name, email, role, designation, department, user_code, active, account_status, requested_at, last_login_at
          FROM users
          ORDER BY created_at DESC
        `),
        pool.query(`
          SELECT al.*, u.name AS user_name
          FROM audit_log al
          LEFT JOIN users u ON u.id = al.changed_by
          ORDER BY al.changed_at DESC
          LIMIT 100
        `),
        pool.query(`SELECT unnest(enum_range(NULL::user_role))::text AS role`),
      ]);
      return ok({
        users: users.rows,
        audit: audit.rows,
        availableRoles: rolesRes.rows.map((r: any) => r.role),
      });
    }

    return ok({ error: 'Unknown resource' }, { status: 404 });
  } catch (error: any) {
    console.error('ERP API error:', error);
    const status = error.message === 'FORBIDDEN' ? 403 : error.message === 'UNAUTHENTICATED' ? 401 : 500;
    return ok({ error: error.message || 'Internal server error' }, { status });
  }
}

export async function POST(req: Request) {
  try {
    const u = await getSessionUser();
    if (!u) return ok({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const r = String(body.resource || '');

    // 1. Record Daily Production Entry
    if (r === 'production') {
      const stage = body.processStageId;
      if (!stage) return ok({ error: 'Process stage is required.' }, { status: 400 });

      const q = await pool.query(
        `INSERT INTO daily_production (
          production_date, process_stage_id, machine_id, vendor_id, batch_id,
          qty_in, qty_out, qty_rejected, rejection_reason, operator_name, notes, entered_by
        ) VALUES (COALESCE($1, current_date), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING id`,
        [
          body.date || null,
          stage,
          body.machineId || null,
          body.vendorId || null,
          body.batchId || null,
          Number(body.qtyIn || 0),
          Number(body.qtyOut || 0),
          Number(body.qtyRejected || 0),
          body.rejectionReason || null,
          body.operatorName || null,
          body.notes || null,
          u.id,
        ]
      );

      if (Number(body.qtyRejected || 0) > 0 && body.rejectionReason) {
        await pool.query(
          `INSERT INTO production_rejections (production_id, reason_code, quantity, disposition)
           VALUES ($1, $2, $3, $4)`,
          [q.rows[0].id, body.rejectionReason, Number(body.qtyRejected || 0), body.disposition || 'SCRAP']
        );
      }

      await pool.query(
        `INSERT INTO audit_log (entity_type, entity_id, action, new_value, changed_by)
         VALUES ('daily_production', $1, 'CREATE', $2, $3)`,
        [q.rows[0].id, JSON.stringify(body), u.id]
      );

      return ok({ ok: true, id: q.rows[0].id });
    }

    // 2. Create Batch
    if (r === 'batch') {
      const q = await pool.query(
        `INSERT INTO production_batches (batch_code, batch_date, material_lot, planned_quantity, notes, created_by)
         VALUES ($1, COALESCE($2, current_date), $3, $4, $5, $6)
         RETURNING id`,
        [
          body.batchCode,
          body.batchDate || null,
          body.materialLot || null,
          body.plannedQuantity ? Number(body.plannedQuantity) : null,
          body.notes || null,
          u.id,
        ]
      );
      return ok({ ok: true, id: q.rows[0].id });
    }

    // 3. Record Inventory Movement
    if (r === 'inventory_movement') {
      const q = await pool.query(
        `INSERT INTO inventory_movements (item_id, movement_type, quantity, unit_cost, batch_id, entered_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          body.itemId,
          body.movementType,
          Number(body.quantity),
          body.unitCost ? Number(body.unitCost) : null,
          body.batchId || null,
          u.id,
        ]
      );
      return ok({ ok: true, id: q.rows[0].id });
    }

    // 4. Create or Update Vendor Registration
    if (r === 'vendor') {
      if (body.id) {
        await pool.query(
          `UPDATE vendors SET
            canonical_name = COALESCE($1, canonical_name),
            category = COALESCE($2, category),
            vendor_type = COALESCE($2, vendor_type),
            gstin = COALESCE(NULLIF($3, ''), gstin),
            pan = COALESCE(NULLIF($4, ''), pan),
            address = COALESCE(NULLIF($5, ''), address),
            email = COALESCE($6, email),
            phone = COALESCE($7, phone),
            contact_name = COALESCE($8, contact_name),
            material_supplied = COALESCE($9, material_supplied),
            inward_stock_type = COALESCE($10, inward_stock_type),
            conversion_rule = COALESCE($11, conversion_rule),
            scrap_applicable = COALESCE($12, scrap_applicable),
            city = COALESCE(NULLIF($13, ''), city),
            state = COALESCE(NULLIF($14, ''), state),
            default_category_group = COALESCE(NULLIF($15, ''), default_category_group),
            default_sub_category = COALESCE(NULLIF($16, ''), default_sub_category),
            default_destination_module = COALESCE(NULLIF($17, ''), default_destination_module),
            default_capex_or_opex = COALESCE(NULLIF($18, ''), default_capex_or_opex),
            default_costing_head = COALESCE(NULLIF($19, ''), default_costing_head)
           WHERE id = $20`,
          [
            body.name,
            body.category || body.vendorType,
            body.gstin || null,
            body.pan || (body.gstin && body.gstin.length === 15 ? body.gstin.substring(2, 12) : null),
            body.address || null,
            body.email,
            body.phone,
            body.contactName,
            body.materialSupplied,
            body.inwardStockType,
            body.conversionRule,
            body.scrapApplicable,
            body.city || null,
            body.state || null,
            body.defaultCategoryGroup || null,
            body.defaultSubCategory || null,
            body.defaultDestinationModule || null,
            body.defaultCapexOrOpex || null,
            body.defaultCostingHead || null,
            body.id,
          ]
        );
        return ok({ ok: true, id: body.id, action: 'UPDATE' });
      } else {
        const q = await pool.query(
          `INSERT INTO vendors (
            canonical_name, category, vendor_type, country, gstin, pan,
            contact_name, phone, email, address, city, state, material_supplied,
            inward_stock_type, conversion_rule, scrap_applicable,
            default_category_group, default_sub_category, default_destination_module,
            default_capex_or_opex, default_costing_head, active
          ) VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, true)
          RETURNING id`,
          [
            body.name,
            body.category || body.vendorType || 'SUBCONTRACT',
            body.country || 'India',
            body.gstin || null,
            body.pan || (body.gstin && body.gstin.length === 15 ? body.gstin.substring(2, 12) : null),
            body.contactName || null,
            body.phone || null,
            body.email || null,
            body.address || null,
            body.city || null,
            body.state || null,
            body.materialSupplied || null,
            body.inwardStockType || null,
            body.conversionRule || null,
            body.scrapApplicable || false,
            body.defaultCategoryGroup || null,
            body.defaultSubCategory || null,
            body.defaultDestinationModule || null,
            body.defaultCapexOrOpex || 'OPEX',
            body.defaultCostingHead || null,
          ]
        );
        return ok({ ok: true, id: q.rows[0].id, action: 'INSERT' });
      }
    }

    // 4b. Bulk Import / Update Missing Vendor Master & Routing Rules from CSV/Excel sheet
    if (r === 'vendor_bulk_import') {
      const items = Array.isArray(body.rows) ? body.rows : [];
      if (items.length === 0) return ok({ error: 'No vendor rows provided' }, { status: 400 });
      let updated = 0;
      let created = 0;
      for (const item of items) {
        const name = String(item.vendor_name || item.canonical_name || item.name || '').trim();
        if (!name) continue;
        const gstin = String(item.gstin || '').trim().toUpperCase() || null;
        const pan = String(item.pan || '').trim().toUpperCase() || (gstin && gstin.length === 15 ? gstin.slice(2, 12) : null);
        const address = String(item.address || '').trim() || null;
        const city = String(item.city || '').trim() || null;
        const state = String(item.state || '').trim() || null;
        const vendorType = String(item.vendor_type || item.category || '').trim() || null;
        const defGroup = String(item.default_category_group || '').trim() || null;
        const defSub = String(item.default_sub_category || '').trim() || null;
        const defDest = String(item.default_destination_module || '').trim() || null;
        const defCapex = String(item.default_capex_or_opex || '').trim().toUpperCase() || null;
        const defHead = String(item.default_costing_head || '').trim() || null;

        const existing = await pool.query('SELECT id FROM vendors WHERE UPPER(canonical_name) = UPPER($1) LIMIT 1', [name]);
        if (existing.rows[0]) {
          await pool.query(
            `UPDATE vendors SET
               gstin = COALESCE($1, gstin),
               pan = COALESCE($2, pan),
               address = COALESCE($3, address),
               city = COALESCE($4, city),
               state = COALESCE($5, state),
               vendor_type = COALESCE($6, vendor_type),
               category = COALESCE($6, category),
               default_category_group = COALESCE($7, default_category_group),
               default_sub_category = COALESCE($8, default_sub_category),
               default_destination_module = COALESCE($9, default_destination_module),
               default_capex_or_opex = COALESCE($10, default_capex_or_opex),
               default_costing_head = COALESCE($11, default_costing_head)
             WHERE id = $12`,
            [gstin, pan, address, city, state, vendorType, defGroup, defSub, defDest, defCapex, defHead, existing.rows[0].id]
          );
          updated += 1;
        } else {
          await pool.query(
            `INSERT INTO vendors (
              canonical_name, category, vendor_type, country, gstin, pan, address, city, state,
              default_category_group, default_sub_category, default_destination_module,
              default_capex_or_opex, default_costing_head, active
            ) VALUES ($1, COALESCE($2, 'SUBCONTRACT'), COALESCE($2, 'SUBCONTRACT'), 'India', $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, 'OPEX'), $12, true)`,
            [name, vendorType, gstin, pan, address, city, state, defGroup, defSub, defDest, defCapex, defHead]
          );
          created += 1;
        }
      }
      return ok({ ok: true, updated, created, message: `Imported vendor data: ${updated} updated, ${created} created.` });
    }

    // 5. Create Machine Register / CapEx Entry
    if (r === 'machine') {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const baseCost = body.baseCost ? Number(body.baseCost) : body.purchaseCost ? Number(body.purchaseCost) : 0;
        const gstRate = body.gstRate !== undefined ? Number(body.gstRate) : 18;
        const gstAmount = body.gstAmount !== undefined && body.gstAmount !== ''
          ? Number(body.gstAmount)
          : Number(((baseCost * gstRate) / 100).toFixed(2));
        const totalCost = body.totalCost ? Number(body.totalCost) : Number((baseCost + gstAmount).toFixed(2));

        const q = await client.query(
          `INSERT INTO machines (
            machine_code, machine_name, machine_type, category_group, manufacturer, model,
            serial_number, purchase_date, purchase_cost,
            po_number, po_date, invoice_number, invoice_date,
            base_cost, gst_rate, gst_amount, total_cost, billed_invoice_total,
            capacity_per_month, power_kw, status, notes, verification_status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17, $18, $19, $20, $21, 'VERIFIED')
          RETURNING id`,
          [
            body.code,
            body.name,
            body.type,
            body.categoryGroup || body.type,
            body.manufacturer || null,
            body.model || null,
            body.serial || null,
            body.purchaseDate || null,
            totalCost || null,
            body.poNumber || null,
            body.poDate || body.purchaseDate || null,
            body.invoiceNumber || null,
            body.invoiceDate || body.purchaseDate || null,
            baseCost || null,
            gstRate,
            gstAmount || null,
            totalCost || null,
            body.capacity ? Number(body.capacity) : null,
            body.power ? Number(body.power) : null,
            body.status || 'ACTIVE',
            body.notes || null,
          ]
        );

        // Record under CapEx separately (Section 34 requirement)
        if (totalCost > 0) {
          await client.query(
            `INSERT INTO capex (
              asset_name, asset_type, machine_code, category_group,
              purchase_date, amount, base_cost, gst_rate, gst_amount, total_amount, billed_invoice_total,
              po_number, po_date, invoice_number, invoice_date,
              machine_id, verification_status, notes
            ) VALUES ($1, 'MACHINE', $2, $3, COALESCE($4, current_date), $5, $6, $7, $8, $5, $5, $9, $10, $11, $12, $13, 'VERIFIED', $14)`,
            [
              body.name,
              body.code,
              body.categoryGroup || body.type,
              body.purchaseDate || null,
              totalCost,
              baseCost,
              gstRate,
              gstAmount,
              body.poNumber || null,
              body.poDate || body.purchaseDate || null,
              body.invoiceNumber || null,
              body.invoiceDate || body.purchaseDate || null,
              q.rows[0].id,
              body.notes || 'Machine acquisition registered as CapEx',
            ]
          );
        }

        await client.query('COMMIT');
        return ok({ ok: true, id: q.rows[0].id });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // 6. Create Tool Register Entry
    if (r === 'tool') {
      const q = await pool.query(
        `INSERT INTO tools (tool_code, tool_name, tool_type, manufacturer, part_number, standard_life_pieces, regrind_limit, unit_cost, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
         RETURNING id`,
        [
          body.code,
          body.name,
          body.type,
          body.manufacturer || null,
          body.partNumber || null,
          body.life ? Number(body.life) : null,
          body.regrind ? Number(body.regrind) : null,
          body.cost ? Number(body.cost) : null,
        ]
      );
      return ok({ ok: true, id: q.rows[0].id });
    }

    // 7. Record Tool Regrind / Event
    if (r === 'tool_event') {
      const q = await pool.query(
        `INSERT INTO tool_life_events (tool_id, event_type, pieces_machined, regrind_count, regrind_cost, machine_id, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          body.toolId,
          body.eventType || 'REGRIND',
          body.piecesMachined ? Number(body.piecesMachined) : null,
          body.regrindCount ? Number(body.regrindCount) : 1,
          body.regrindCost ? Number(body.regrindCost) : null,
          body.machineId || null,
          body.notes || null,
        ]
      );
      return ok({ ok: true, id: q.rows[0].id });
    }

    // 8. User Status Approval / Rejection (Super Admin)
    if (r === 'user_status') {
      await requireSuperAdmin();
      const isActive = body.status === 'ACTIVE';
      await pool.query(
        `UPDATE users
         SET account_status = $1,
             active = $2,
             reviewed_at = now(),
             reviewed_by = $3
         WHERE id = $4`,
        [body.status, isActive, u.id, body.userId]
      );

      await pool.query(
        `INSERT INTO audit_log (entity_type, entity_id, action, new_value, changed_by)
         VALUES ('users', $1, 'STATUS_UPDATE', $2, $3)`,
        [body.userId, JSON.stringify({ status: body.status, active: isActive }), u.id]
      );

      return ok({ ok: true });
    }

    // 9. Update User Role, Designation & Department (Super Admin)
    if (r === 'user_update') {
      await requireSuperAdmin();
      const targetUserId = String(body.userId || '').trim();
      const newRole = String(body.role || '').trim();
      const newDesignation = String(body.designation || '').trim();
      const newDepartment = String(body.department || '').trim();
      const newName = String(body.name || '').trim();

      if (!targetUserId || !newRole) {
        return ok({ error: 'User ID and Role are required.' }, { status: 400 });
      }

      if (targetUserId === u.id && newRole !== 'Super Admin') {
        return ok({ error: 'You cannot remove your own Super Admin role while logged in.' }, { status: 400 });
      }

      const prevRes = await pool.query(
        `SELECT name, role, designation, department FROM users WHERE id = $1 LIMIT 1`,
        [targetUserId]
      );
      if (!prevRes.rows[0]) {
        return ok({ error: 'User not found.' }, { status: 404 });
      }
      const prev = prevRes.rows[0];

      await pool.query(
        `UPDATE users
         SET role = $1::user_role,
             designation = $2,
             department = $3,
             name = COALESCE(NULLIF($4, ''), name),
             updated_at = now()
         WHERE id = $5`,
        [newRole, newDesignation || newRole, newDepartment || prev.department || '', newName, targetUserId]
      );

      await pool.query(
        `INSERT INTO audit_log (entity_type, entity_id, action, old_value, new_value, changed_by)
         VALUES ('users', $1, 'ROLE_DESIGNATION_UPDATED', $2, $3, $4)`,
        [
          targetUserId,
          JSON.stringify({ name: prev.name, role: prev.role, designation: prev.designation, department: prev.department }),
          JSON.stringify({ name: newName || prev.name, role: newRole, designation: newDesignation || newRole, department: newDepartment || prev.department }),
          u.id,
        ]
      );

      return ok({ ok: true });
    }

    return ok({ error: 'Unsupported operation' }, { status: 400 });
  } catch (error: any) {
    console.error('ERP POST error:', error);
    return ok({ error: error.message || 'Unable to save record.' }, { status: 500 });
  }
}
