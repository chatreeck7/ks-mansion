import { EMPTY_ADDRESS, EMPTY_CONTRACT_DETAILS, type EvaluationGrade, type Tenant } from '@/lib/models/tenant';
import { dateFromInput } from './lease-form';
import type { TenantDraft } from '@/lib/repositories/tenant-repository';

/**
 * Form fields to a `TenantDraft`.
 *
 * Shared by the create and edit screens rather than written once each: they
 * post the same fields, and two copies of "which cell does this input mean"
 * is two chances for one of them to fall behind the model.
 *
 * Deliberately **shapes, does not validate**. The store already refuses to
 * write anything that would not read back — it parses the row with the read
 * path's own parser first — so a rule restated here would be a second copy
 * that drifts the moment one side gains a rule the other lacks. What this
 * does is trim, and map a blank grade to null, because "" is not a grade.
 */
export function tenantDraftFromForm(form: FormData): TenantDraft {
  const text = (field: string): string => String(form.get(field) ?? '').trim();

  const grade = text('evaluationGrade');

  return {
    fullName: text('fullName'),
    nickname: text('nickname'),
    idCardLast4: text('idCardLast4'),
    phone: text('phone'),
    occupation: text('occupation'),
    // Blank is "not yet assessed", which is null rather than the string "".
    evaluationGrade: grade === '' ? null : (grade as EvaluationGrade),
    note: text('note'),
    contractDetails: {
      // A blank or unparseable birth date stays null; the store accepts
      // null, and the form shows the field empty again rather than guessing.
      birthDate: dateFromInput(text('contract.birthDate')),
      position: text('contract.position'),
      workplace: text('contract.workplace'),
      vehicleType: text('contract.vehicleType'),
      vehicleBrand: text('contract.vehicleBrand'),
      vehicleModel: text('contract.vehicleModel'),
      vehicleColor: text('contract.vehicleColor'),
      vehiclePlate: text('contract.vehiclePlate'),
    },
    address: {
      houseNo: text('address.houseNo'),
      road: text('address.road'),
      subdistrict: text('address.subdistrict'),
      district: text('address.district'),
      province: text('address.province'),
      postcode: text('address.postcode'),
    },
  };
}

/** Prefix of the new-tenant fields on the new-lease form. */
export const NEW_TENANT_PREFIX = 'newTenant.';

export type LeaseTenantChoice =
  | { mode: 'existing'; tenantId: string }
  | { mode: 'new'; draft: TenantDraft };

/**
 * Who the new lease is for: someone already on file, or a person typed in
 * on the lease form itself.
 *
 * The second is the ordinary move-in — a stranger signs for a room. Making
 * staff save them on ผู้เช่า first and come back to the lease was the long
 * way round, so the lease form carries the few fields a move-in needs (name,
 * nickname, phone, occupation, ID last 4). The rest of the profile is filled
 * in later from the tenant's own page, as before.
 *
 * Returns an error message, in the console's words, for what cannot go on:
 * no name for a new tenant, no pick for an existing one, or a new name that
 * is already on file — two records for one person would split their
 * history, so they are sent to pick the existing one instead.
 */
export function leaseTenantFromForm(
  form: FormData,
  existing: readonly Tenant[],
): LeaseTenantChoice | { error: string } {
  const text = (field: string): string => String(form.get(field) ?? '').trim();

  if (text('tenantMode') !== 'new') {
    const tenantId = text('tenantId');
    return tenantId ? { mode: 'existing', tenantId } : { error: 'เลือกผู้เช่า หรือเลือก "ผู้เช่าใหม่" แล้วกรอกชื่อ' };
  }

  const p = (field: string) => text(`${NEW_TENANT_PREFIX}${field}`);
  const fullName = p('fullName');
  if (!fullName) return { error: 'กรอกชื่อ-นามสกุลของผู้เช่าใหม่' };

  const sameName = existing.find((t) => normaliseName(t.fullName) === normaliseName(fullName));
  if (sameName) {
    return {
      error: `มีผู้เช่าชื่อ "${sameName.fullName}" อยู่แล้ว — เลือกจาก "ผู้เช่าที่มีอยู่" แทน เพื่อไม่ให้มีข้อมูลคนเดียวกันสองชุด`,
    };
  }

  return {
    mode: 'new',
    draft: {
      fullName,
      nickname: p('nickname'),
      idCardLast4: p('idCardLast4'),
      phone: p('phone'),
      occupation: p('occupation'),
      evaluationGrade: null,
      note: '',
      address: { ...EMPTY_ADDRESS },
      contractDetails: { ...EMPTY_CONTRACT_DETAILS },
    },
  };
}

/** Spacing differences are not a different person. */
function normaliseName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}
