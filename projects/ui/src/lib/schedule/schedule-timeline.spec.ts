import { TestBed } from '@angular/core/testing';
import { ICONS } from '../icon/icons-data';
import { ScheduleTimelineComponent, timelineAxis, TimelineRoom, TimelineShow } from './schedule-timeline';

const ROOMS: TimelineRoom[] = [
  { id: 'r1', name: 'Phòng 1', sub: '90 ghế' },
  { id: 'r2', name: 'Phòng 2' },
];

const at = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
const show = (id: string, time: string, over: Partial<TimelineShow> = {}): TimelineShow => ({
  id, roomId: 'r1', title: 'Bóng Đêm Thứ Bảy', start: at(time), duration: 98, color: 4, status: 'on_sale', format: '2D', ...over,
});

describe('ScheduleTimeline', () => {
  const render = (shows: TimelineShow[], inputs: Record<string, unknown> = {}) => {
    const f = TestBed.createComponent(ScheduleTimelineComponent);
    const picks: unknown[] = [];
    const creates: unknown[] = [];
    f.componentInstance.pick.subscribe((e) => picks.push(e));
    f.componentInstance.createAt.subscribe((e) => creates.push(e));
    f.componentRef.setInput('rooms', ROOMS);
    f.componentRef.setInput('shows', shows);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const texts = (s: string) => [...el.querySelectorAll(s)].map((e) => e.textContent!.trim());
    const blocks = () => [...el.querySelectorAll<HTMLButtonElement>('button.cb-tl__show')];
    /** Bấm cách mép trái hàng x px; left là vị trí hàng trên màn (âm khi khung đã cuộn ngang). */
    const clickLane = (room: number, x: number, left = 148) => {
      const lane = el.querySelectorAll<HTMLElement>('.cb-tl__lane')[room];
      lane.getBoundingClientRect = () => ({ left }) as DOMRect;
      lane.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: left + x }));
    };
    return { f, el, texts, blocks, clickLane, picks, creates };
  };

  it('trục mặc định 8–24', () => {
    expect(timelineAxis([])).toEqual({ startHour: 8, endHour: 24 });
    expect(timelineAxis([show('a', '08:00'), show('b', '22:00', { duration: 105 })])).toEqual({ startHour: 8, endHour: 24 });
    const { el, texts } = render([]);
    const hours = texts('.cb-tl__hour');
    expect([hours.length, hours[0], hours[15]]).toEqual([16, '08:00', '23:00']);
    const root = el.querySelector<HTMLElement>('.cb-tl')!;
    expect([root.style.getPropertyValue('--hour'), root.style.getPropertyValue('--hours')]).toEqual(['60px', '16']);
    expect(texts('.cb-tl__room')).toEqual(['Phòng 190 ghế', 'Phòng 2']);
  });

  it('trục nới sau 24 giờ', () => {
    const late = show('a', '22:30', { duration: 128 });
    expect(timelineAxis([late])).toEqual({ startHour: 8, endHour: 25 });
    expect(timelineAxis([show('b', '00:15')])).toEqual({ startHour: 0, endHour: 24 });
    expect(timelineAxis([show('c', '22:00', { duration: 105 })], 20)).toEqual({ startHour: 8, endHour: 25 });

    const { texts, blocks } = render([late, show('d', '24:15')]);
    expect(texts('.cb-tl__hour').slice(-4)).toEqual(['23:00', '00:00', '01:00', '02:00']);
    expect(blocks()[0].style.left).toBe('870px');
    expect(blocks()[0].querySelector<HTMLElement>('.cb-tl__main')!.style.width).toBe('128px');
    expect(texts('.cb-tl__time')).toEqual(['22:30–00:38 · 2D', '00:15–01:53 · 2D']);
  });

  it('khối đặt đúng chỗ', () => {
    const { f, blocks } = render([show('a', '20:00')]);
    const box = () => {
      const width = (s: string) => blocks()[0].querySelector<HTMLElement>(s)!.style.width;
      return [blocks()[0].style.left, width('.cb-tl__main'), width('.cb-tl__clean')];
    };
    expect(box()).toEqual(['720px', '98px', '15px']);
    expect(blocks()[0].style.getPropertyValue('--mc')).toBe('var(--movie-4)');
    f.componentRef.setInput('hourWidth', 120);
    f.detectChanges();
    expect(box()).toEqual(['1440px', '196px', '30px']);
  });

  it('bấm chỗ trống làm tròn 5 phút', () => {
    const { f, clickLane, creates } = render([]);
    clickLane(0, 823);
    clickLane(1, 823, -152);
    expect(creates).toEqual([{ roomId: 'r1', start: 1305 }, { roomId: 'r2', start: 1305 }]);
    f.componentRef.setInput('hourWidth', 120);
    f.componentRef.setInput('shows', [show('a', '00:15')]);
    f.detectChanges();
    clickLane(0, 1204);
    expect(creates[2]).toEqual({ roomId: 'r1', start: 600 });
  });

  it('chỗ trống sau 24:00 không phát createAt', () => {
    const { clickLane, creates } = render([show('a', '22:30', { roomId: 'r2', duration: 128 })]);
    clickLane(0, 955);
    expect(creates).toEqual([{ roomId: 'r1', start: 1435 }]);
    clickLane(0, 960);
    clickLane(0, 1000);
    expect(creates.length).toBe(1);
  });

  it('bấm lên suất không tạo suất mới', () => {
    const { blocks, picks, creates } = render([show('a', '20:00')]);
    for (const s of ['.cb-tl__title', '.cb-tl__clean']) blocks()[0].querySelector<HTMLElement>(s)!.click();
    expect(picks).toEqual([{ id: 'a', multi: false }, { id: 'a', multi: false }]);
    expect(creates).toEqual([]);
  });

  it('Shift, Ctrl, ⌘ phát multi', () => {
    const { blocks, picks } = render([show('a', '20:00', { status: 'draft' })]);
    const fire = (e: Event) => {
      picks.length = 0;
      blocks()[0].dispatchEvent(e);
      return [...picks];
    };
    const mods = [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }];
    for (const m of mods) expect(fire(new MouseEvent('click', { bubbles: true, ...m }))).toEqual([{ id: 'a', multi: true }]);
    expect(fire(new MouseEvent('click', { bubbles: true }))).toEqual([{ id: 'a', multi: false }]);

    // Enter, Space, Shift + Enter do trình duyệt đổi thành click; phát thêm ở keydown thì thành hai lần.
    const enter = (init: KeyboardEventInit) => fire(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init }));
    expect(enter({ ctrlKey: true })).toEqual([{ id: 'a', multi: true }]);
    expect(enter({ metaKey: true })).toEqual([{ id: 'a', multi: true }]);
    expect(enter({ metaKey: true, repeat: true })).toEqual([]);
    expect(enter({ shiftKey: true })).toEqual([]);
    expect(enter({})).toEqual([]);
  });

  it('suất hủy bị đè thì không vẽ, không bị đè thì vẽ gạch ngang', () => {
    const cancelled = (id: string, time: string, over: Partial<TimelineShow> = {}) => show(id, time, { status: 'cancelled', ...over });
    const { blocks, texts } = render([
      show('a', '09:00'),
      cancelled('đè lúc dọn', '10:40'),
      show('b', '12:30'),
      cancelled('chạm mép', '14:23'),
      cancelled('trùng suất hủy', '15:00'),
      cancelled('khác phòng', '09:00', { roomId: 'r2' }),
    ]);
    expect(blocks().map((b) => [b.classList.contains('cb-tl__show--cancelled'), b.style.left])).toEqual([
      [true, '383px'], [true, '420px'], [false, '60px'], [false, '270px'], [true, '60px'],
    ]);
    expect(texts('.cb-tl__time')[0]).toBe('14:23–16:01 · 2D');
  });

  it('khóa thì không phát createAt', () => {
    const { f, el, blocks, clickLane, picks, creates } = render([show('a', '20:00')]);
    const hint = () => el.querySelector('.cb-tl__lane')!.getAttribute('title');
    clickLane(0, 100);
    expect([creates.length, hint()]).toEqual([1, 'Bấm vào chỗ trống để tạo suất']);
    f.componentRef.setInput('disabled', true);
    f.detectChanges();
    clickLane(0, 100);
    expect([creates.length, hint()]).toEqual([1, null]);
    blocks()[0].click();
    expect(picks.length).toBe(1);
  });

  it('nhãn đọc màn hình', () => {
    const { blocks, texts } = render(
      [
        show('a', '20:00', { status: 'draft' }),
        show('b', '09:30', { status: 'draft' }),
        show('c', '11:30'),
        show('d', '13:30', { status: 'closed', format: '' }),
        show('e', '21:00', { roomId: 'r2', status: 'cancelled', format: '3D' }),
      ],
      { selected: new Set(['a', 'c']) },
    );
    expect(blocks().map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed')])).toEqual([
      ['Bóng Đêm Thứ Bảy, Phòng 1, 09:30 đến 11:08, Nháp', 'false'],
      ['Bóng Đêm Thứ Bảy, Phòng 1, 11:30 đến 13:08, Đang bán', null],
      ['Bóng Đêm Thứ Bảy, Phòng 1, 13:30 đến 15:08, Đã đóng', null],
      ['Bóng Đêm Thứ Bảy, Phòng 1, 20:00 đến 21:38, Nháp', 'true'],
      ['Bóng Đêm Thứ Bảy, Phòng 2, 21:00 đến 22:38, Đã hủy', null],
    ]);
    expect(blocks().map((b) => b.classList.contains('cb-tl__show--selected'))).toEqual([false, true, false, true, false]);
    expect(texts('.cb-tl__time')).toEqual(['09:30–11:08 · 2D · Nháp', '11:30–13:08 · 2D', '13:30–15:08', '20:00–21:38 · 2D · Nháp', '21:00–22:38 · 3D']);
    expect(blocks().map((b) => b.querySelectorAll('svg').length)).toEqual([1, 0, 1, 1, 0]);
  });

  it('suất chỉ bán ở quầy: icon cửa hàng trước tên phim, nhãn đọc ghi rõ; suất khác như cũ', () => {
    const { el, blocks } = render([show('a', '09:30', { counterOnly: true }), show('b', '11:30'), show('c', '13:30', { counterOnly: false })]);
    expect(blocks().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Bóng Đêm Thứ Bảy, Phòng 1, 09:30 đến 11:08, Đang bán, chỉ bán ở quầy',
      'Bóng Đêm Thứ Bảy, Phòng 1, 11:30 đến 13:08, Đang bán',
      'Bóng Đêm Thứ Bảy, Phòng 1, 13:30 đến 15:08, Đang bán',
    ]);
    const store = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    store.innerHTML = ICONS.store;
    expect([...el.querySelectorAll('.cb-tl__title')].map((t) => t.firstElementChild?.innerHTML)).toEqual([store.innerHTML, undefined, undefined]);
    expect(el.querySelector('.cb-tl__title')!.textContent!.trim()).toBe('Bóng Đêm Thứ Bảy');
  });

  it('vạch giờ hiện tại nằm trong trục, mở lịch thì cuộn tới gần đó', async () => {
    const { f, el, texts } = render([], { now: 1305.7 });
    await f.whenStable();
    const lines = () => [...el.querySelectorAll<HTMLElement>('.cb-tl__now')];
    expect(lines().map((l) => parseFloat(l.style.left))).toEqual([825.7, 825.7]);
    expect(texts('.cb-tl__now')).toEqual(['21:45', '']);
    expect(el.querySelector('.cb-tl__scroll')!.scrollLeft).toBeCloseTo(705.7);
    f.componentRef.setInput('now', 0);
    f.detectChanges();
    expect(lines()).toEqual([]);
    f.componentRef.setInput('shows', [show('a', '00:15')]);
    f.detectChanges();
    expect(texts('.cb-tl__now')).toEqual(['00:00', '']);
    f.componentRef.setInput('now', undefined);
    f.detectChanges();
    expect(lines()).toEqual([]);
  });

  it('focus bằng bàn phím thì cuộn suất vào khung, bằng chuột thì không', () => {
    const { blocks } = render([show('a', '20:00')]);
    const scrolled = vi.fn();
    blocks()[0].scrollIntoView = scrolled;
    const focus = (visible: boolean) => {
      blocks()[0].matches = (s) => s === ':focus-visible' && visible;
      blocks()[0].dispatchEvent(new FocusEvent('focus'));
    };
    focus(false);
    expect(scrolled).not.toHaveBeenCalled();
    focus(true);
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  });
});
