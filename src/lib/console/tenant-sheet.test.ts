import { describe, expect, it } from 'vitest';
import { makeTenant } from '@/lib/test-support/fixtures';
import { cellName, sheetChangesFromForm, sheetValues, wasName, SHEET_FIELDS } from './tenant-sheet';

function formFor(rows: { id: string; was: Record<string, string>; now: Record<string, string> }[]): FormData {
  const form = new FormData();
  for (const row of rows) {
    for (const field of SHEET_FIELDS) {
      form.set(wasName(row.id, field), row.was[field] ?? '');
      form.set(cellName(row.id, field), row.now[field] ?? row.was[field] ?? '');
    }
  }
  return form;
}

describe('sheetChangesFromForm', () => {
  const a = sheetValues(makeTenant({ id: 't-a', phone: '080', occupation: 'เทศบาล', evaluationGrade: 'A' }));
  const b = sheetValues(makeTenant({ id: 't-b', phone: '090', evaluationGrade: null }));

  it('returns nothing when nothing was typed', () => {
    const form = formFor([{ id: 't-a', was: a, now: {} }, { id: 't-b', was: b, now: {} }]);
    expect(sheetChangesFromForm(form, ['t-a', 't-b'])).toEqual({ changes: [], errors: [] });
  });

  it('writes only the cells that changed, per tenant', () => {
    const form = formFor([
      { id: 't-a', was: a, now: { phone: ' 081-111 ' } },
      { id: 't-b', was: b, now: {} },
    ]);
    expect(sheetChangesFromForm(form, ['t-a', 't-b']).changes).toEqual([
      { tenantId: 't-a', changes: { phone: '081-111' } },
    ]);
  });

  it('maps grades, and a blank grade to not assessed', () => {
    const form = formFor([
      { id: 't-a', was: a, now: { evaluationGrade: '' } },
      { id: 't-b', was: b, now: { evaluationGrade: 'C' } },
    ]);
    expect(sheetChangesFromForm(form, ['t-a', 't-b']).changes).toEqual([
      { tenantId: 't-a', changes: { evaluationGrade: null } },
      { tenantId: 't-b', changes: { evaluationGrade: 'C' } },
    ]);
  });

  it('refuses a grade that is not A, B or C', () => {
    const form = formFor([{ id: 't-a', was: a, now: { evaluationGrade: 'D' } }]);
    const result = sheetChangesFromForm(form, ['t-a']);
    expect(result.changes).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });

  it('ignores tenants the sheet did not show', () => {
    const form = formFor([{ id: 't-x', was: a, now: { phone: '1' } }]);
    expect(sheetChangesFromForm(form, ['t-a']).changes).toEqual([]);
  });

  it('compares with what the page showed, not with the store', () => {
    // Someone else changed the occupation since; this person only edited the
    // phone, so the occupation is not written back.
    const form = formFor([{ id: 't-a', was: a, now: { phone: '099' } }]);
    expect(sheetChangesFromForm(form, ['t-a']).changes[0]!.changes).toEqual({ phone: '099' });
  });
});
