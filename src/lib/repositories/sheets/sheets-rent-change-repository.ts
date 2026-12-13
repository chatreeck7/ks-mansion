import { ARCHIVED_COLUMN } from '@/lib/models/archivable';
import type { RentChange, RentChangeDraft } from '@/lib/models/rent-change';
import type { RentChangeRepository } from '../rent-change-repository';
import { createSheetsCrud, type EntitySpec } from './sheets-crud';
import type { SheetsClient } from './sheets-client';
import {
  cellValue,
  nullableBooleanCell,
  numberCell,
  requireCell,
  SheetRowError,
  type Tab,
  type TabContract,
  type TabDescriptor,
} from './tab-reader';
import type { RowValues } from './tab-writer';

const TAB_NAME = 'rent_changes';

/**
 * One row per change of rent on a running lease. A **new tab**: the console
 * cannot create tabs, so it is made once by
 * `rent-changes-tab.migration.test.ts` (see docs/sheet-schema.md).
 */
const CONTRACT: TabContract = {
  columns: ['id', 'lease_id', 'effective_cycle', 'rent_rate', 'note', ARCHIVED_COLUMN],
  identity: ['id', 'lease_id', 'effective_cycle', 'rent_rate'],
};

function parseRentChange(tab: Tab, row: string[], rowNumber: number): RentChange {
  const effectiveCycle = requireCell(tab, row, rowNumber, 'effective_cycle');
  // The cycle id, as the bills tab writes it. Anything else would compare
  // wrongly against bill cycles — "2569-01" sorts after every "2026-…".
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(effectiveCycle) || Number(effectiveCycle.slice(0, 4)) > 2400) {
    throw new SheetRowError(
      TAB_NAME,
      rowNumber,
      `"effective_cycle" must be a cycle id like "2026-12" (ค.ศ., the month the bill is issued), got "${effectiveCycle}"`,
    );
  }

  const rentRate = numberCell(tab, row, rowNumber, 'rent_rate');
  if (rentRate < 0) {
    throw new SheetRowError(TAB_NAME, rowNumber, `"rent_rate" cannot be negative: "${rentRate}"`);
  }

  return {
    id: requireCell(tab, row, rowNumber, 'id'),
    leaseId: requireCell(tab, row, rowNumber, 'lease_id'),
    effectiveCycle,
    rentRate,
    note: cellValue(tab, row, 'note'),
    archived: nullableBooleanCell(tab, row, rowNumber, ARCHIVED_COLUMN) ?? false,
  };
}

function toRowValues(fields: Partial<RentChangeDraft>): RowValues {
  const values: RowValues = {};
  if (fields.leaseId !== undefined) values['lease_id'] = fields.leaseId;
  if (fields.effectiveCycle !== undefined) values['effective_cycle'] = fields.effectiveCycle;
  if (fields.rentRate !== undefined) values['rent_rate'] = fields.rentRate;
  if (fields.note !== undefined) values['note'] = fields.note;
  return values;
}

/** The `rent_changes` tab and its contract, for the health page and the migration. */
export const RENT_CHANGES_TAB: TabDescriptor = { tabName: TAB_NAME, contract: CONTRACT };

const SPEC: EntitySpec<RentChange, RentChangeDraft> = {
  tabName: TAB_NAME,
  contract: CONTRACT,
  label: 'rent change',
  parse: parseRentChange,
  toRowValues,
  idPrefix: 'rc-',
};

export function createSheetsRentChangeRepository(client: SheetsClient): RentChangeRepository {
  const crud = createSheetsCrud(client, SPEC);

  return {
    listRentChanges: crud.list,
    getRentChange: crud.get,
    archiveRentChange: crud.archive,

    async listRentChangesForLease(leaseId: string) {
      return (await crud.list()).filter((change) => change.leaseId === leaseId);
    },

    async createRentChange(draft: RentChangeDraft) {
      const same = (await crud.list()).find(
        (change) => change.leaseId === draft.leaseId && change.effectiveCycle === draft.effectiveCycle,
      );
      if (same) {
        throw new Error('มีการเปลี่ยนค่าเช่าของรอบบิลนี้อยู่แล้ว — ยกเลิกรายการเดิมก่อน แล้วบันทึกใหม่');
      }
      return crud.create({ ...draft, note: draft.note.trim() });
    },
  };
}
