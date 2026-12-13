import { describe, expect, it } from 'vitest';
import { createGoogleSheetsClient, mintAccessToken } from './google-sheets-client';
import { createSheetsRentChangeRepository, RENT_CHANGES_TAB } from './sheets-rent-change-repository';

/**
 * Creates the `rent_changes` tab on the live spreadsheet (เปลี่ยนค่าเช่า).
 *
 * The console cannot create tabs (see `payments-tab.migration.test.ts`, which
 * this copies), so this runs once, by hand, **before the change that reads
 * this tab is deployed** — the bill run reads it, and Google answers a read
 * of a missing tab with an error:
 *
 *   KS_MANSION_DB_SPREADSHEET_ID=<the live id> \
 *   GOOGLE_SERVICE_ACCOUNT_JSON="$(cat ~/.secrets/ks-mansion-service-account.json)" \
 *   KS_CREATE_RENT_CHANGES_TAB=yes \
 *   npx vitest run src/lib/repositories/sheets/rent-changes-tab.migration.test.ts
 *
 * Same guarantees as the payments migration: gated on an explicit variable,
 * the header taken from the repository's contract, a no-op when the tab is
 * already there, and a read back through the repository at the end.
 */

const TAB_NAME = RENT_CHANGES_TAB.tabName;
const HEADER = [...RENT_CHANGES_TAB.contract.columns];

const spreadsheetId = process.env.KS_MANSION_DB_SPREADSHEET_ID?.trim() ?? '';
const credentialsJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ?? '';
const applying = process.env.KS23_CREATE_RENT_CHANGES_TAB?.trim() === 'yes';
const enabled = applying && spreadsheetId !== '' && credentialsJson !== '';
/** Asked for the migration, but something it needs came through empty. */
const halfConfigured = applying && !enabled;

/**
 * A half-configured run must fail, not skip — "1 skipped" reads like a pass,
 * and the actual cause is usually a `cat` that failed further up the
 * scrollback. This has happened; see the KS-68 suite.
 */
describe.runIf(halfConfigured)('rent_changes tab migration configuration', () => {
  it('has everything the migration needs', () => {
    const missing = [
      spreadsheetId === '' ? 'KS_MANSION_DB_SPREADSHEET_ID' : null,
      credentialsJson === '' ? 'GOOGLE_SERVICE_ACCOUNT_JSON' : null,
    ].filter((name): name is string => name !== null);

    throw new Error(
      `KS23_CREATE_RENT_CHANGES_TAB is set but ${missing.join(' and ')} came through empty, ` +
        `so nothing was created. If you passed it as "$(cat <path>)", check that path exists — ` +
        `a failed cat substitutes an empty string.`,
    );
  });
});

/**
 * Adds the sheet. `batchUpdate` directly rather than through `SheetsClient`,
 * which offers no way to create a tab — see the note above about why that is
 * a feature. Returns false when the tab was already there.
 */
async function addSheet(): Promise<boolean> {
  const { token } = await mintAccessToken(credentialsJson, fetch, Date.now);
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: TAB_NAME } } }] }),
    },
  );

  if (response.ok) return true;

  const body = (await response.text()).slice(0, 300);
  if (body.includes('already exists')) return false;
  throw new Error(`Could not create the "${TAB_NAME}" tab (${response.status}): ${body}`);
}

describe.skipIf(!enabled)(`migration: create the "${TAB_NAME}" tab`, () => {
  it('creates the tab with the contract header, and is safe to run twice', async () => {
    const client = createGoogleSheetsClient({ credentialsJson, spreadsheetId });

    let existing: string[][] = [];
    try {
      existing = await client.getTabValues(TAB_NAME);
    } catch {
      // Absent. `addSheet` below is the answer either way — a tab that turns
      // out to exist comes back as "already exists" rather than as damage.
    }

    if (existing.length > 0) {
      // Already set up. Check the header still matches the contract and stop:
      // rewriting a header over rows that are already there is the one thing
      // this migration must never do.
      expect(
        existing[0],
        `"${TAB_NAME}" already exists with a header that does not match the contract. ` +
          `Fix it by hand — this migration will not rewrite a header over live rows.`,
      ).toEqual(HEADER);
      return;
    }

    await addSheet();
    await client.appendRow(TAB_NAME, HEADER);

    // Read back through the repository, not the client: a run that passes has
    // to mean the console can use the tab, not that the API said 200.
    const rentChanges = createSheetsRentChangeRepository(client);
    expect(await rentChanges.listRentChanges()).toEqual([]);
  });
});
