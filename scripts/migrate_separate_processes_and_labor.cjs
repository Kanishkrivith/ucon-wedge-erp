/**
 * UCON Wedge ERP — Separate Manufacturing Processes Across All Databases & Create Process Labor Table
 *
 * 1. Renames process_stages CUT -> "20MnCr5 Rod Cutting for CNC Vendor", adds REGRIND_SAW ("Regrinding of Saw Blade") & REGRIND_TAP ("Tapping Regrinding")
 * 2. Splits monthly_expenses cleanly: SPRING, PACKING, SAW_BLADE_REGRINDING, TAPPING_REGRINDING, ROD_CUTTING
 * 3. Updates document_line_items sub_category & costing_head for 20MnCr5 Rod Cutting for CNC Vendor, Saw Blade Regrinding & Tapping Regrinding
 * 4. Creates process_labor_logs table for tracking labor hours, operators, wage rates & resource planning per operation
 */

const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

(async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Update process_stages master table
    await client.query(`UPDATE process_stages SET name = '20MnCr5 Rod Cutting for CNC Vendor' WHERE code = 'CUT'`);
    await client.query(`UPDATE process_stages SET name = 'Spring Assembly' WHERE code = 'SPRING'`);
    await client.query(`
      INSERT INTO process_stages (code, name, sequence_no, active)
      VALUES
        ('REGRIND_TAP', 'Tapping Regrinding', 55, true),
        ('REGRIND_SAW', 'Regrinding of Saw Blade', 65, true)
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, sequence_no = EXCLUDED.sequence_no, active = true
    `);

    // 2. Cleanly separate monthly_expenses categories
    const rSpring = await client.query(`
      UPDATE monthly_expenses
      SET category = 'SPRING'
      WHERE category = 'SPRINGS_AND_PACKING'
        AND UPPER(COALESCE(subcategory, '')) LIKE '%SPRING%'
    `);
    const rPack = await client.query(`
      UPDATE monthly_expenses
      SET category = 'PACKING',
          subcategory = CASE WHEN UPPER(subcategory) = 'R C VENTURES' THEN 'RC VENTURES' ELSE subcategory END
      WHERE category = 'SPRINGS_AND_PACKING'
    `);
    const rSteelMagic = await client.query(`
      UPDATE monthly_expenses
      SET category = 'SAW_BLADE_REGRINDING'
      WHERE category = 'TOOLS_CONSUMABLES'
        AND UPPER(COALESCE(subcategory, '')) LIKE '%STEEL MAGIC%'
    `);
    const rOerlikonTap = await client.query(`
      UPDATE monthly_expenses e
      SET category = 'TAPPING_REGRINDING'
      WHERE UPPER(COALESCE(e.subcategory, '')) LIKE '%OERLIKON%'
        AND EXISTS (
          SELECT 1 FROM document_line_items dli
          WHERE dli.document_id = e.document_id
            AND UPPER(COALESCE(dli.description, '') || ' ' || COALESCE(dli.destination_module, '')) LIKE '%TAP%'
            AND UPPER(COALESCE(dli.description, '')) NOT LIKE '%SLIT%'
        )
    `);
    const rOerlikonSaw = await client.query(`
      UPDATE monthly_expenses
      SET category = 'SAW_BLADE_REGRINDING'
      WHERE UPPER(COALESCE(subcategory, '')) LIKE '%OERLIKON%'
        AND category <> 'TAPPING_REGRINDING'
    `);
    await client.query(`
      UPDATE monthly_expenses
      SET subcategory = 'PREWO-REFORM'
      WHERE UPPER(COALESCE(subcategory, '')) = 'PREWO REFORM'
    `);

    // 3. Separate document_line_items for 20MnCr5 Rod Cutting, Saw Blade Regrinding & Tapping Regrinding
    const dliCut = await client.query(`
      UPDATE document_line_items
      SET sub_category = '20MNCR5 ROD CUTTING FOR CNC VENDOR',
          reviewed_sub_category = '20MNCR5 ROD CUTTING FOR CNC VENDOR',
          costing_head = '20MNCR5 ROD CUTTING FOR CNC VENDOR',
          reviewed_costing_head = '20MNCR5 ROD CUTTING FOR CNC VENDOR',
          process_stage_code = 'CUT'
      WHERE UPPER(COALESCE(sub_category, '')) = 'BANDSAW CUTTING'
         OR UPPER(COALESCE(reviewed_sub_category, '')) = 'BANDSAW CUTTING'
    `);

    const dliTapRegrind = await client.query(`
      UPDATE document_line_items
      SET costing_head = 'TAPPING REGRINDING',
          reviewed_costing_head = 'TAPPING REGRINDING',
          process_stage_code = 'REGRIND_TAP'
      WHERE category_code = 'L. GRINDING AND REGRINDING'
        AND COALESCE(capex_or_opex, 'OPEX') <> 'CAPEX'
        AND (UPPER(COALESCE(destination_module, '')) = 'TAPPING TOOLS' OR UPPER(COALESCE(sub_category, '')) LIKE '%TAP%')
    `);

    const dliSawRegrind = await client.query(`
      UPDATE document_line_items
      SET costing_head = 'SAW BLADE REGRINDING',
          reviewed_costing_head = 'SAW BLADE REGRINDING',
          process_stage_code = 'REGRIND_SAW'
      WHERE category_code = 'L. GRINDING AND REGRINDING'
        AND COALESCE(capex_or_opex, 'OPEX') <> 'CAPEX'
        AND costing_head <> 'TAPPING REGRINDING'
    `);

    // 4. Create process_labor_logs table for dedicated Process Labor & Resource Planning Dashboard
    await client.query(`
      CREATE TABLE IF NOT EXISTS process_labor_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        month_key TEXT NOT NULL,
        process_code TEXT NOT NULL,
        process_name TEXT NOT NULL,
        operators_count NUMERIC(8,2) DEFAULT 0,
        working_days NUMERIC(6,2) DEFAULT 0,
        hours_per_day NUMERIC(6,2) DEFAULT 8,
        regular_hours NUMERIC(10,2) DEFAULT 0,
        overtime_hours NUMERIC(10,2) DEFAULT 0,
        total_labor_hours NUMERIC(10,2) DEFAULT 0,
        hourly_wage_rate NUMERIC(10,2) DEFAULT 0,
        labor_cost_inr NUMERIC(14,2) DEFAULT 0,
        machine_hours NUMERIC(10,2) DEFAULT 0,
        output_qty NUMERIC(14,2) DEFAULT 0,
        output_unit TEXT DEFAULT 'pcs',
        notes TEXT DEFAULT '',
        updated_by UUID NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (month_key, process_code)
      );
      CREATE INDEX IF NOT EXISTS idx_process_labor_month ON process_labor_logs(month_key);
    `);

    await client.query('COMMIT');
    console.log('=== PROCESS SEPARATION & LABOR TABLE MIGRATION COMPLETE ===');
    console.log({
      monthlyExpensesSpring: rSpring.rowCount,
      monthlyExpensesPacking: rPack.rowCount,
      monthlyExpensesSteelMagicSawRegrind: rSteelMagic.rowCount,
      monthlyExpensesOerlikonTapRegrind: rOerlikonTap.rowCount,
      monthlyExpensesOerlikonSawRegrind: rOerlikonSaw.rowCount,
      lineItemsRodCutting: dliCut.rowCount,
      lineItemsTapRegrind: dliTapRegrind.rowCount,
      lineItemsSawRegrind: dliSawRegrind.rowCount,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
})();
