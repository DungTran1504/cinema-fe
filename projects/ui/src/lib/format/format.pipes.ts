import { Pipe, PipeTransform } from '@angular/core';
import { formatClock, formatDayLabel, formatDuration, formatTime, formatVND } from './format';

type DateInput = Date | string | number | null | undefined;

/** null khi rỗng hoặc không đọc được, để không hiện "NaN" */
const toDate = (v: DateInput): Date | null => {
  if (v == null || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

@Pipe({ name: 'vnd' })
export class VndPipe implements PipeTransform {
  transform(n: number | null | undefined, unit = true): string {
    return n == null ? '' : formatVND(n, { unit });
  }
}

@Pipe({ name: 'duration' })
export class DurationPipe implements PipeTransform {
  transform(min: number | null | undefined, style: 'short' | 'long' = 'short'): string {
    return min == null ? '' : formatDuration(min, style);
  }
}

@Pipe({ name: 'dayLabel' })
export class DayLabelPipe implements PipeTransform {
  transform(date: DateInput, part: 'full' | 'dow' | 'day' = 'full', today?: Date): string {
    const d = toDate(date);
    return d ? formatDayLabel(d, today)[part] : '';
  }
}

@Pipe({ name: 'clock' })
export class ClockPipe implements PipeTransform {
  transform(sec: number | null | undefined): string {
    return sec == null ? '' : formatClock(sec);
  }
}

@Pipe({ name: 'time' })
export class TimePipe implements PipeTransform {
  transform(date: DateInput): string {
    const d = toDate(date);
    return d ? formatTime(d) : '';
  }
}
