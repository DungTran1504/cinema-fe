import { parseVnDateKey, vnDateKey } from '@cinema/ui';

export const DAY_MS = 86_400_000;

/** shiftDay('2026-12-31', 1) ⇒ '2027-01-01' */
export const shiftDay = (dateKey: string, days: number) => vnDateKey(new Date(parseVnDateKey(dateKey)!.getTime() + days * DAY_MS));
