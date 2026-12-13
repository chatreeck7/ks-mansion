import { describe, expect, it } from 'vitest';
import { createGoogleSheetsClient, mintAccessToken } from './google-sheets-client';
import { createSheetsLeaseRepository, LEASES_TAB } from './sheets-lease-repository';

/**
 * Appends `earlier_signed_dates` to the live `leases` tab (ต่อสัญญา).
 *
 * A renewal re-signs on the same lease and moves the previous `signed_date`
 * into this column, so the first signing and every renewal stay on record.
 * Blank on every existing row, which reads as "never renewed".
 *
 * Copies `bills-working-columns.migration.test.ts`: appended at the far
 * right, header written straight to the API (the client refuses row 1 on
 * purpose), a no-op when the column is already there, and a read back
 * through the repository at the end. Run once, **before deploying the
 * version that reads it** — every lease read checks the header:
 *
 *   KS_MANSION_DB_SPREADSHEET_ID=<the live id> \
 *   GOOGLE_SERVICE_ACCOUNT_JSON="$(cat ~/.secrets/ks-mansion-service-account.json)" \
 *   KS_ADD_LEASE_SIGNING_HISTORY=yes \
 *   npx vitest run src/lib/repositories/sheets/leases-signing-history.migration.test.ts
 */

const TAB_NAME = LEASES_TAB.tabName;
const HEADER = [...LEASES_TAB.contract.columns];

const spreadsheetId = process.env.KS_MANSION_DB_SPREADSHEET_ID?.trim() ?? '';
const credentialsJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ?? '';
const applying = process.env.KS_ADD_LEASE_SIGNING_HISTORY?.trim() === 'yes';
const enabled = applying && spreadsheetId !== '' && credentialsJson !== '';
/** Asked for the migration, but something it needs came through empty. */
const halfConfigured = applying && !enabled;

/**
 * A half-configured run must fail, not skip — "1 skipped" reads like a pass,
 * and the cause is usually a `cat` that failed further up the scrollback.
 * This has happened; see the KS-68 suite.
 */
describe.runIf(halfConfigured)('leases signing-history migration configuration', () => {
  it('has everything the migration needs', () => {
    const missing = [
      spreadsheetId === '' ? 'KS_MANSION_DB_SPREADSHEET_ID' : null,
      credentialsJson === '' ? 'GOOGLE_SERVICE_ACCOUNT_JSON' : null,
    ].filter((name): name is string => name !== null);

    throw new Error(
      `KS_ADD_LEASE_SIGNING_HISTORY is set but ${missing.join(' and ')} came through empty, ` +
        `so nothing was changed. If you passed it as "$(cat <path>)", check that path exists — ` +
        `a failed cat substitutes an empty string.`,
    );
  });
});

/**
 * Writes row 1. Straight to the API, for the reason in the header comment:
 * `SheetsClient.updateRow` refuses row 1 by design, and that guard protects
 * every other read in the console.
 *
 * Only ever called with the sheet's existing header plus names appended at
 * the end, so no column a row already holds can change position.
 */
function columnLetter(oneBasedIndex: number): string {
  let letters = '';
  let n = oneBasedIndex;
  while (n > 0) {
    const remainder = (n - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

async function writeHeader(values: string[]): Promise<void> {
  const { token } = await mintAccessToken(credentialsJson, fetch, Date.now);
  // Spelled out to the last column rather than anchored at A1 and left to the
  // API to widen: the one write this file makes should say exactly which
  // cells it touches.
  const range = `'${TAB_NAME.replace(/'/g, "''")}'!A1:${columnLetter(values.length)}1`;
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
      `/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ values: [values] }),
    },
  );

  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`Could not write the "${TAB_NAME}" header (${response.status}): ${body}`);
  }
}

describe.skipIf(!enabled)(`migration: add the signing history to "${TAB_NAME}"`, () => {
  it('appends the missing headers and leaves every existing row alone', async () => {
    const client = createGoogleSheetsClient({ credentialsJson, spreadsheetId });

    const values = await client.getTabValues(TAB_NAME);
    const header = values[0];
    expect(header, `"${TAB_NAME}" has no header row — nothing to append to.`).toBeDefined();

    const present = new Set(header!.map((name) => name.trim()));
    const missing = HEADER.filter((name) => !present.has(name));

    if (missing.length === 0) {
      // Already migrated. Say so by checking the console can read the tab,
      // rather than by writing anything.
      await createSheetsLeaseRepository(client).listLeases();
      return;
    }

    // Every name the contract expects and the sheet does not have, appended
    // in contract order at the far right. Columns the sheet has that the
    // contract does not are left exactly where they are: the sheet is
    // admin-owned and carries columns the console deliberately does not model.
    const updated = [...header!, ...missing];
    await writeHeader(updated);

    // Read back through the repository. A run that passes has to mean the
    // console can use the tab, not that the API returned 200.
    const after = await createSheetsLeaseRepository(client).listLeases();

    // The rows were not touched, so every one must still parse, with the new
    // column read as "never renewed".
    for (const lease of after) expect(lease.earlierSignedDates).toEqual([]);
  });
});
