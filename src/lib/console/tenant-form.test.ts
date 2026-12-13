import { describe, expect, it } from 'vitest';
import { leaseTenantFromForm, tenantDraftFromForm } from './tenant-form';
import { makeTenant } from '@/lib/test-support/fixtures';

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
}

describe('tenantDraftFromForm', () => {
  it('maps every field the form posts, address parts included', () => {
    const draft = tenantDraftFromForm(
      formOf({
        fullName: 'สมชาย ใจดี',
        nickname: 'ชาย',
        idCardLast4: '1234',
        phone: '0812345678',
        occupation: 'ช่างไฟ',
        evaluationGrade: 'B',
        note: '(เลี้ยงแมว)',
        'address.houseNo': '99/1',
        'address.road': 'มิตรภาพ',
        'address.subdistrict': 'ในเมือง',
        'address.district': 'เมือง',
        'address.province': 'นครราชสีมา',
        'address.postcode': '30000',
      }),
    );

    expect(draft).toEqual({
      fullName: 'สมชาย ใจดี',
      nickname: 'ชาย',
      idCardLast4: '1234',
      phone: '0812345678',
      occupation: 'ช่างไฟ',
      evaluationGrade: 'B',
      note: '(เลี้ยงแมว)',
      address: {
        houseNo: '99/1',
        road: 'มิตรภาพ',
        subdistrict: 'ในเมือง',
        district: 'เมือง',
        province: 'นครราชสีมา',
        postcode: '30000',
      },
      contractDetails: {
        birthDate: null,
        position: '',
        workplace: '',
        vehicleType: '',
        vehicleBrand: '',
        vehicleModel: '',
        vehicleColor: '',
        vehiclePlate: '',
      },
    });
  });

  it('maps the contract details, the birth date from a date input', () => {
    const draft = tenantDraftFromForm(
      formOf({
        'contract.birthDate': '1997-01-05',
        'contract.workplace': ' บิ๊กซี ',
        'contract.vehiclePlate': '1กข 234',
      }),
    );
    expect(draft.contractDetails).toMatchObject({
      birthDate: new Date(1997, 0, 5),
      workplace: 'บิ๊กซี',
      vehiclePlate: '1กข 234',
    });
  });

  /**
   * "" is not a grade. Storing it as one would put the empty string in a
   * column the reader expects to hold A, B, C or nothing.
   */
  it('reads a blank grade as "not yet assessed", not as a grade', () => {
    expect(tenantDraftFromForm(formOf({ evaluationGrade: '' })).evaluationGrade).toBeNull();
    expect(tenantDraftFromForm(formOf({})).evaluationGrade).toBeNull();
    expect(tenantDraftFromForm(formOf({ evaluationGrade: 'A' })).evaluationGrade).toBe('A');
  });

  it('trims, so a stray space does not become part of a name or an id', () => {
    const draft = tenantDraftFromForm(
      formOf({ fullName: '  สมชาย  ', idCardLast4: ' 1234 ', 'address.postcode': ' 30000 ' }),
    );

    expect(draft.fullName).toBe('สมชาย');
    expect(draft.idCardLast4).toBe('1234');
    expect(draft.address.postcode).toBe('30000');
  });

  it('fills absent fields with blanks rather than undefined', () => {
    const draft = tenantDraftFromForm(formOf({ fullName: 'สมชาย' }));

    expect(draft.nickname).toBe('');
    expect(draft.address.houseNo).toBe('');
  });

  /**
   * Validation belongs to the store, which parses the row with the read
   * path's own parser and refuses anything unreadable. Rejecting here would
   * be a second copy of that rule, and the copies drift.
   */
  it('shapes without validating — a full national id is passed on, not caught here', () => {
    expect(tenantDraftFromForm(formOf({ idCardLast4: '1234567890123' })).idCardLast4).toBe(
      '1234567890123',
    );
  });
});

describe('leaseTenantFromForm', () => {
  const onFile = [makeTenant({ id: 't-1', fullName: 'สมชาย ใจดี' })];

  it('takes the picked tenant when not adding a new one', () => {
    expect(leaseTenantFromForm(formOf({ tenantMode: 'existing', tenantId: 't-1' }), onFile)).toEqual({
      mode: 'existing',
      tenantId: 't-1',
    });
  });

  it('asks for a pick when none was made', () => {
    expect(leaseTenantFromForm(formOf({ tenantMode: 'existing', tenantId: '' }), onFile)).toHaveProperty('error');
  });

  it('builds a draft from the new-tenant fields', () => {
    const choice = leaseTenantFromForm(
      formOf({
        tenantMode: 'new',
        tenantId: 't-1', // ignored: the person chose ผู้เช่าใหม่
        'newTenant.fullName': ' มานี มีนา ',
        'newTenant.nickname': 'นี',
        'newTenant.phone': '081',
        'newTenant.occupation': 'ราชภัฏ',
        'newTenant.idCardLast4': '5678',
      }),
      onFile,
    );
    expect(choice).toMatchObject({
      mode: 'new',
      draft: { fullName: 'มานี มีนา', nickname: 'นี', phone: '081', occupation: 'ราชภัฏ', idCardLast4: '5678', evaluationGrade: null },
    });
  });

  it('needs a name for a new tenant', () => {
    expect(leaseTenantFromForm(formOf({ tenantMode: 'new' }), onFile)).toHaveProperty('error');
  });

  it('refuses a new tenant whose name is already on file', () => {
    const choice = leaseTenantFromForm(formOf({ tenantMode: 'new', 'newTenant.fullName': 'สมชาย  ใจดี' }), onFile);
    expect(choice).toHaveProperty('error');
  });
});
