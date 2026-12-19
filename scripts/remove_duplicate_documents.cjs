/**
 * UCON Wedge Manufacturing ERP v2 — Verified Duplicate Document Cleanup
 *
 * Visual PDF audit of all 9 quarantined rows in `documents` (`is_duplicate = true`) revealed:
 *  - 6 TRUE exact duplicate scans (safe to permanently delete from DB):
 *      1. 1-3207  hh.pdf           (duplicate of 3207.pdf — NG Sales 10,020 kg)
 *      2. 1-3207.pdf               (duplicate scan of 3207.pdf — NG Sales 10,020 kg)
 *      3. JE-2025-26-1078.pdf      (duplicate of JE-202526-1078.pdf — Janani Enterprises ₹15,718)
 *      4. 6-5777.pdf               (duplicate of 5777.pdf — Sri Murugan DC 5777)
 *      5. 7-5778.pdf               (duplicate of 5778.pdf — Sri Murugan DC 5778)
 *      6. UCONPT-DC-2526-06.pdf    (duplicate of UCON-DC-2526-06.pdf — UCON DC 06)
 *
 *  - 3 FALSE-POSITIVE quarantines (distinct real documents verified directly against source PDFs):
 *      7. 2627-SQF1502-1514.pdf    (Unitherm Heat Treatment TEST CERTIFICATE QF/QA/03, Batch 2627/SQF15-02/1514 —
 *                                   misclassified as INVOICE using Invoice No. CHN-UE-S26272990)
 *      8. UCONPT-DC-2526-53-1.pdf  (Separate 07-Apr-2026 dispatch of 18,000 wedges to Techmat; DC 53 was 30-Mar-2026 13,800 pcs)
 *      9. UCONPT-DC-2627-021.pdf   (18-Jun-2026 dispatch of 320 rods to Everbright; DC 022 on 22-Jun-2026 to Tool Tech
 *                                   accidentally printed DC# 021 instead of 022)
 */

const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL. Run with: node --env-file=.env.local scripts/remove_duplicate_documents.cjs');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const TRUE_DUPLICATE_FILENAMES = [
  '1-3207  hh.pdf',
  '1-3207.pdf',
  'JE-2025-26-1078.pdf',
  '6-5777.pdf',
  '7-5778.pdf',
  'UCONPT-DC-2526-06.pdf',
];

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Restore the 3 distinct real documents that were falsely flagged by matching doc numbers
    // 1a. Reclassify Unitherm Heat Treatment Test Certificate
    const resMtc = await client.query(
      `
      UPDATE documents
      SET
        document_type = 'TEST_REPORT',
        document_number = '2627/SQF15-02/1514',
        classification_code = 'N. INSPECTION, TESTING AND QUALITY',
        destination_module = 'QUALITY & INSPECTION',
        is_duplicate = false,
        duplicate_of_id = NULL
      WHERE original_filename = '2627-SQF1502-1514.pdf'
      RETURNING id, original_filename, document_type, document_number
      `
    );
    console.log('Restored & reclassified Test Certificate:', resMtc.rows);

    if (resMtc.rows[0]) {
      const docId = resMtc.rows[0].id;
      await client.query(
        `UPDATE document_extractions
         SET extracted_value = 'TEST_REPORT', normalized_value = 'TEST_REPORT', reviewed_value = 'TEST_REPORT'
         WHERE document_id = $1 AND field_name = 'document_type'`,
        [docId]
      );
      await client.query(
        `UPDATE document_extractions
         SET extracted_value = '2627/SQF15-02/1514', normalized_value = '2627/SQF15-02/1514', reviewed_value = '2627/SQF15-02/1514'
         WHERE document_id = $1 AND field_name = 'document_number'`,
        [docId]
      );
      await client.query(
        `UPDATE document_line_items
         SET category_code = 'N. INSPECTION, TESTING AND QUALITY',
             reviewed_category_code = 'N. INSPECTION, TESTING AND QUALITY',
             sub_category = 'HEAT TREATMENT TEST CERTIFICATE',
             reviewed_sub_category = 'HEAT TREATMENT TEST CERTIFICATE',
             destination_module = 'QUALITY & INSPECTION',
             reviewed_destination_module = 'QUALITY & INSPECTION',
             costing_head = 'QUALITY & TESTING',
             reviewed_costing_head = 'QUALITY & TESTING'
         WHERE document_id = $1`,
        [docId]
      );
    }

    // 1b. Restore UCONPT-DC-2526-53-1.pdf (distinct 07-Apr-2026 dispatch of 18,000 wedges to Techmat)
    const resDc53 = await client.query(
      `
      UPDATE documents
      SET
        document_number = 'UCON PT/DC/25-26/53-1',
        is_duplicate = false,
        duplicate_of_id = NULL
      WHERE original_filename = 'UCONPT-DC-2526-53-1.pdf'
      RETURNING id, original_filename, document_number, document_date::text
      `
    );
    console.log('Restored distinct DC 53-1 (18,000 pcs):', resDc53.rows);
    if (resDc53.rows[0]) {
      await client.query(
        `UPDATE document_extractions
         SET extracted_value = 'UCON PT/DC/25-26/53-1', normalized_value = 'UCON PT/DC/25-26/53-1', reviewed_value = 'UCON PT/DC/25-26/53-1'
         WHERE document_id = $1 AND field_name = 'document_number'`,
        [resDc53.rows[0].id]
      );
    }

    // 1c. Restore UCONPT-DC-2627-021.pdf (Everbright 320 rods) and fix UCONPT-DC-2627-022.pdf doc number to 022
    const resDc021 = await client.query(
      `
      UPDATE documents
      SET is_duplicate = false, duplicate_of_id = NULL
      WHERE original_filename = 'UCONPT-DC-2627-021.pdf'
      RETURNING id, original_filename, document_number, document_date::text
      `
    );
    const resDc022 = await client.query(
      `
      UPDATE documents
      SET document_number = 'UCON PT/DC/26-27/022'
      WHERE original_filename = 'UCONPT-DC-2627-022.pdf'
      RETURNING id, original_filename, document_number, document_date::text
      `
    );
    console.log('Restored distinct DC 021 (Everbright 320 rods):', resDc021.rows);
    console.log('Corrected DC 022 doc number (Tool Tech sample):', resDc022.rows);
    if (resDc022.rows[0]) {
      await client.query(
        `UPDATE document_extractions
         SET extracted_value = 'UCON PT/DC/26-27/022', normalized_value = 'UCON PT/DC/26-27/022', reviewed_value = 'UCON PT/DC/26-27/022'
         WHERE document_id = $1 AND field_name = 'document_number'`,
        [resDc022.rows[0].id]
      );
    }

    // 2. Fetch the 6 confirmed true duplicate document IDs
    const toDeleteRes = await client.query(
      `SELECT id, original_filename, document_type, document_number FROM documents WHERE is_duplicate = true AND original_filename = ANY($1::text[])`,
      [TRUE_DUPLICATE_FILENAMES]
    );
    const delIds = toDeleteRes.rows.map((r) => r.id);
    console.log('\nConfirmed true duplicate documents to permanently delete:', toDeleteRes.rows);

    if (delIds.length > 0) {
      // Safety check: clear any NO ACTION / SET NULL child links if any exist
      await client.query(`UPDATE documents SET duplicate_of_id = NULL WHERE duplicate_of_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM monthly_expenses WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM invoices WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM delivery_challans WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM purchase_orders WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM capex WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`DELETE FROM maintenance_records WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`UPDATE inventory_movements SET reference_document_id = NULL WHERE reference_document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`UPDATE inward_registry SET document_id = NULL WHERE document_id = ANY($1::uuid[])`, [delIds]);
      await client.query(`UPDATE outward_registry SET document_id = NULL WHERE document_id = ANY($1::uuid[])`, [delIds]);

      // Delete the 6 duplicate documents (cascades document_extractions, document_line_items, document_pages, etc.)
      const deleted = await client.query(
        `DELETE FROM documents WHERE id = ANY($1::uuid[]) RETURNING original_filename`,
        [delIds]
      );
      console.log(`Deleted ${deleted.rowCount} duplicate documents:`, deleted.rows.map((r) => r.original_filename));
    }

    // 3. Final verification counts
    const verify = await client.query(`
      SELECT
        COUNT(*)::int AS total_docs,
        COUNT(*) FILTER (WHERE COALESCE(is_duplicate, false) = false)::int AS unique_active,
        COUNT(*) FILTER (WHERE COALESCE(is_duplicate, false) = true)::int AS remaining_duplicates,
        COUNT(*) FILTER (WHERE document_type = 'TEST_REPORT')::int AS test_reports
      FROM documents
    `);
    console.log('\n✅ FINAL DATABASE DOCUMENT COUNTS:', verify.rows[0]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ROLLBACK due to error:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
