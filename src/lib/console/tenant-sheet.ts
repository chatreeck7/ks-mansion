import type { EvaluationGrade, Tenant } from '@/lib/models/tenant';
import type { TenantDraft } from '@/lib/repositories/tenant-repository';

/**
 * แก้ไขทั้งตาราง: the tenant register as one editable sheet.
 *
 * The family reads tenants off the ผลประเมินผู้เช่า table — one line per
 * room: occupation, grade, phone. Correcting that table used to mean opening
 * each tenant, then a long form, then going back, once per person. This edits
 * the columns of that table in place and saves them in one go.
 *
 * Only the short, everyday fields are here. Address, ID and contract details
 * stay on the full form — they are filled once, at move-in, and a row with
 * fifteen inputs would no longer read as the table people recognise.
 */

/** The columns the sheet edits, in the order they appear. */
export const SHEET_FIELDS = ['nickname', 'occupation', 'evaluationGrade', 'phone', 'note'] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];

const GRADES: readonly EvaluationGrade[] = ['A', 'B', 'C'];

/** Form field name for one cell, e.g. `t-001.phone`. */
export function cellName(tenantId: string, field: SheetField): string {
  return `${tenantId}.${field}`;
}

/** The hidden twin holding what the cell showed when the page was drawn. */
export function wasName(tenantId: string, field: SheetField): string {
  return `${tenantId}.${field}.was`;
}

/** A tenant's sheet fields as the strings the inputs show. */
export function sheetValues(tenant: Tenant): Record<SheetField, string> {
  return {
    nickname: tenant.nickname,
    occupation: tenant.occupation,
    evaluationGrade: tenant.evaluationGrade ?? '',
    phone: tenant.phone,
    note: tenant.note,
  };
}

export interface SheetChange {
  tenantId: string;
  changes: Partial<TenantDraft>;
}

export interface SheetSubmission {
  changes: SheetChange[];
  /** Per-tenant problems found before anything is written. */
  errors: { tenantId: string; message: string }[];
}

/**
 * Reads the posted sheet into per-tenant changes.
 *
 * A field counts as changed only when what was posted differs from what the
 * page showed (`.was`), not from what is stored now. With two people editing,
 * comparing against the store would quietly put back every cell the other
 * person changed since this page was opened; comparing against what this
 * person saw writes only what they themselves typed.
 *
 * Tenants not in `tenantIds` are ignored, so a posted field cannot reach a
 * record the sheet never showed.
 */
export function sheetChangesFromForm(form: FormData, tenantIds: readonly string[]): SheetSubmission {
  const changes: SheetChange[] = [];
  const errors: SheetSubmission['errors'] = [];

  for (const tenantId of tenantIds) {
    const draft: Partial<TenantDraft> = {};
    for (const field of SHEET_FIELDS) {
      const posted = form.get(cellName(tenantId, field));
      const was = form.get(wasName(tenantId, field));
      // A row the page did not draw (e.g. the list changed) is not an edit.
      if (posted === null || was === null) continue;
      const value = String(posted).trim();
      if (value === String(was).trim()) continue;

      if (field === 'evaluationGrade') {
        if (value === '') draft.evaluationGrade = null;
        else if ((GRADES as readonly string[]).includes(value)) draft.evaluationGrade = value as EvaluationGrade;
        else errors.push({ tenantId, message: `ผลประเมิน "${value}" ไม่ใช่ A, B หรือ C` });
      } else {
        draft[field] = value;
      }
    }
    if (Object.keys(draft).length > 0) changes.push({ tenantId, changes: draft });
  }

  return { changes, errors };
}
