import { cycleFor, cycleLabel } from '@/lib/models/billing-cycle';
import {
  isSameMeter,
  meterTypeLabel,
  type MeterReading,
  type MeterReadingDraft,
} from '@/lib/models/meter-reading';
import { formatReading, formatThaiDate } from '@/lib/format/thai';
import type { LedgerCell, LedgerColumn, LedgerGroup, LedgerRow } from '@/lib/models/ledger';
import type { Round, RoundStop } from './meter-round';
import { previewEntry } from './meter-round-view';

/**
 * The desk-side register for the same round the phone walks (KS-60).
 *
 * The stepper is right for walking the building and wrong for fixing a typo
 * in 207: one stop at a time is what you want with a torch in the other hand,
 * and exactly what you do not want when you already know which figure is
 * wrong. This is the same stop list rendered as one table you tab down.
 *
 * **A correction here is an appended reading, not an edit.** There is no
 * `updateReading` to call — `meter_readings` is append-only (schema rule 6),
 * so a corrected figure becomes a new row and the bill that was issued from
 * the old one stays reconstructable. What the grid actually offers is a fast
 * way to record many readings at once, whether that is a whole cycle or one
 * fix.
 */

export const METER_GRID_COLUMNS: LedgerColumn[] = [
  { key: 'room', header: 'ห้อง' },
  { key: 'meter', header: 'มิเตอร์' },
  { key: 'previous', header: 'ครั้งก่อน', align: 'right' },
  { key: 'current', header: 'ครั้งหลัง', align: 'right' },
  { key: 'units', header: 'หน่วย', align: 'right' },
  { key: 'rate', header: 'บาท/หน่วย', align: 'right' },
  { key: 'status', header: 'จดรอบนี้', align: 'left' },
];

/**
 * Field names carry the meter, not a row number.
 *
 * A positional name would repeat the mistake `findRow` exists to prevent one
 * layer up: the grid re-reads the registry on POST, and a room archived
 * between render and submit would shift every index below it, landing each
 * reading on the wrong meter.
 */
export function fieldName(stop: RoundStop, field: 'current' | 'previous' | 'rate'): string {
  return `${field}:${stop.key}`;
}

/** Values typed into one row, as they came back from the form. */
export interface SubmittedRow {
  current: string;
  previous: string;
  rate: string;
}

/** Just enough of `FormData` to read a grid back, so tests need no DOM. */
export interface SubmittedForm {
  get(name: string): FormDataEntryValue | null;
}

function field(form: SubmittedForm, stop: RoundStop, name: 'current' | 'previous' | 'rate'): string {
  const value = form.get(fieldName(stop, name));
  return typeof value === 'string' ? value.trim() : '';
}

export function submittedRow(form: SubmittedForm, stop: RoundStop): SubmittedRow {
  return {
    current: field(form, stop, 'current'),
    previous: field(form, stop, 'previous'),
    rate: field(form, stop, 'rate'),
  };
}

/**
 * The last reading on record for this meter, as the row's own receipt.
 *
 * The screen needs this because **saving makes a row look untouched**. A
 * recorded figure becomes the row's ครั้งก่อน on the next render and the
 * input clears, so a stop that has just been read renders identically to one
 * nobody has touched. That reads as the entry having been thrown away, and
 * invites typing it again — which is legal here (a correction is an appended
 * row, schema rule 6) and therefore exactly what the screen has to stop
 * happening by accident.
 *
 * Deliberately *not* driven by `RoundStop.state`: the page rebuilds the round
 * from the sheet after every save, so every stop comes back `unread`. The
 * sheet is the record, so the sheet is what this asks.
 *
 * **Phrased as "last read on <date>", not "read this cycle."** A cycle-shaped
 * answer would need this screen to decide which cycle a round feeds, and
 * `cycleFor` answers a different question — it puts the 25th, a legitimate
 * reading day, in the cycle whose bill went out a month earlier. Rather than
 * settle that here, where the consequence would be a screen quietly
 * disagreeing with the bill, the date is shown and the reader judges. The
 * attribution question is real and is open; it belongs to billing, not to a
 * status pill.
 */
function statusCell(stop: RoundStop, history: MeterReading[]): LedgerCell {
  if (stop.state !== 'entered') {
    // A let room has to be read this round (owner, 13 ธ.ค. 2569).
    if (stop.required) return { kind: 'pill', tone: 'crit', label: 'มีผู้เช่า · ต้องจด' };
    return stop.previousReading === null
      ? { kind: 'pill', tone: 'mute', label: 'ยังไม่เคยจด' }
      : { kind: 'pill', tone: 'warn', label: 'ยังไม่จดรอบนี้' };
  }
  let latest: MeterReading | null = null;
  for (const reading of history) {
    if (!isSameMeter(reading, stop) || reading.archived) continue;
    if (!latest || reading.readDate.getTime() >= latest.readDate.getTime()) latest = reading;
  }
  if (!latest) return { kind: 'pill', tone: 'ok', label: 'จดแล้ว' };

  // A tick and the date, nothing more (owner, 13 ธ.ค. 2569: the grid felt
  // cramped). The figures it used to repeat — previous → current = units —
  // sit in the same row's own columns now that a saved figure fills
  // ครั้งหลัง, and spelling them out again wrapped every row to two lines.
  // The date stays: it is what says this round's reading from last one's.
  return { kind: 'text', value: `✓ ${formatThaiDate(latest.readDate)}` };
}

/**
 * The grid as a ledger, with an input where a figure would normally sit.
 *
 * `submitted` puts back what was typed when a POST comes back with errors —
 * otherwise a single bad row would clear 26 good ones and the correction
 * would have to be re-typed from memory.
 *
 * `saved` is the other half of that, and the reason this is not simply "put
 * everything back": a partial save leaves some rows written and some
 * rejected, and a written row that keeps its figure invites a second submit
 * that appends the same reading again — recorded, this time, as zero units
 * against itself. Rows named here render empty however they were submitted.
 */
export function toMeterGridGroups(
  round: Round,
  cycleDate: Date,
  submitted?: SubmittedForm,
  saved: ReadonlySet<string> = new Set(),
  history: MeterReading[] = [],
): LedgerGroup[] {
  const cycle = cycleFor(cycleDate);
  const rows: LedgerRow[] = round.stops.map((stop): LedgerRow => {
    // This round's saved figure fills the ครั้งหลัง cell: correcting it is
    // typing over it, and saving replaces it (see saveRoundReading).
    const typed =
      submitted && !saved.has(stop.key)
        ? submittedRow(submitted, stop)
        : { current: stop.currentReading === null ? '' : formatReading(stop.currentReading), previous: '', rate: '' };
    const units =
      stop.currentReading !== null && stop.previousReading !== null
        ? stop.currentReading - stop.previousReading
        : null;
    const where = `${stop.roomLabel} ${meterTypeLabel(stop.meterType)}`;

    return {
      id: stop.key,
      cells: {
        room: { kind: 'text', value: stop.roomLabel },
        meter: { kind: 'text', value: meterTypeLabel(stop.meterType), muted: true },
        // A meter with no history needs its starting figure typed too. On the
        // building's first round that is every row, not an odd one.
        previous:
          stop.previousReading === null
            ? {
                kind: 'input',
                name: fieldName(stop, 'previous'),
                value: typed.previous,
                label: `เลขครั้งก่อน ${where}`,
              }
            : { kind: 'figure', value: stop.previousReading, measured: true },
        current: {
          kind: 'input',
          name: fieldName(stop, 'current'),
          value: typed.current,
          label: `เลขครั้งหลัง ${where}`,
        },
        units:
          units === null
            ? { kind: 'text', value: '—', muted: true }
            : { kind: 'figure', value: units, measured: true },
        rate:
          stop.ratePerUnit === null
            ? {
                kind: 'input',
                name: fieldName(stop, 'rate'),
                value: typed.rate,
                label: `บาทต่อหน่วย ${where}`,
              }
            : { kind: 'figure', value: stop.ratePerUnit, measured: true },
        status: statusCell(stop, history),
      },
    };
  });

  // Named by the collection cycle the reading falls in, not by today's
  // date: a round walked on the 25th and finished on the 26th is one round,
  // and two different day labels would say otherwise.
  return [{ label: cycleLabel(cycle), rows }];
}

/**
 * Rooms with a tenancy that this round has no figure for yet, by label, once
 * each (the laundry's two meters are one room to chase).
 */
export function requiredUnread(round: Round): string[] {
  const labels = round.stops.filter((stop) => stop.required && stop.state !== 'entered').map((stop) => stop.roomLabel);
  return [...new Set(labels)];
}

/** A row that parsed, and the stop it came from. */
export interface GridEntry {
  /** Carried so the page can clear exactly the rows it managed to save. */
  stopKey: string;
  draft: MeterReadingDraft;
}

export interface GridSubmission {
  /** One per row that was filled in. Rows left blank produce nothing. */
  entries: GridEntry[];
  /** Rows that were filled in but do not add up, named by room. */
  errors: string[];
}

/**
 * Turns a submitted grid into readings to record.
 *
 * **A blank row is not an error.** The common use is correcting one meter out
 * of 27, so leaving the rest empty is the normal way to use this screen —
 * treating a blank as a missing value would make the ordinary case fail.
 *
 * Validation is `previewEntry`, the same function the phone stepper shows
 * live, which in turn restates what the repository refuses on write. One rule,
 * three places it can be seen, no chance of the desk accepting what the
 * stairwell would not.
 */
export function draftsFromForm(
  round: Round,
  form: SubmittedForm,
  readDate: Date,
): GridSubmission {
  const entries: GridEntry[] = [];
  const errors: string[] = [];

  for (const stop of round.stops) {
    const typed = submittedRow(form, stop);
    if (typed.current === '') continue;
    // Unchanged from what this round already holds: nothing to save, and
    // saving it again would only churn an archived copy.
    if (
      stop.currentReading !== null &&
      Number(typed.current.replace(/,/g, '')) === stop.currentReading &&
      typed.rate === ''
    ) {
      continue;
    }

    const preview = previewEntry(stop, {
      currentReading: typed.current,
      previousReading: typed.previous,
      ratePerUnit: typed.rate,
    });

    if (preview.status !== 'ok') {
      const reason = preview.status === 'invalid' ? preview.message : 'กรอกไม่ครบ';
      errors.push(`${stop.roomLabel} (${meterTypeLabel(stop.meterType)}): ${reason}`);
      continue;
    }

    entries.push({
      stopKey: stop.key,
      draft: {
        roomId: stop.roomId,
        meterType: stop.meterType,
        readDate,
        previousReading: preview.previousReading!,
        currentReading: preview.currentReading,
        ratePerUnit: preview.ratePerUnit!,
        note: null,
      },
    });
  }

  return { entries, errors };
}
