import { Pipe, PipeTransform } from '@angular/core';
import { formatClock, formatDayLabel, formatDuration, formatTime, formatVND } from './format';

type DateInput = Date | string | number | null | undefined;

const toDate = (v: Date | string | number) => (v instanceof Date ? v : new Date(v));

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
  transform(date: DateInput, part: 'full' | 'dow' | 'day' = 'full'): string {
    return date == null ? '' : formatDayLabel(toDate(date))[part];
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
    return date == null ? '' : formatTime(toDate(date));
  }
}
