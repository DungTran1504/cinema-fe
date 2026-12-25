import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StatusBadgeComponent } from '../badge/status-badge';
import { toRating } from '../rating/age-rating';
import { CinemaLogoComponent, initials } from './cinema-logo';
import { MovieCardComponent, ShowtimeGroup } from './movie-card';
import { PosterComponent, posterArt } from './poster';
import { availabilityOf, ShowtimeChipComponent } from './showtime-chip';

@Component({
  imports: [ShowtimeChipComponent],
  template: `
    <button id="c1" cbShowtime time="19:30" [seatsLeft]="97" [capacity]="207" format="2D · Phụ đề"></button>
    <button id="c2" cbShowtime time="20:00" [seatsLeft]="6" [capacity]="207" format="2D · Phụ đề"></button>
    <button id="c3" cbShowtime time="21:00" [seatsLeft]="0"></button>
    <button id="c4" cbShowtime time="22:00" status="closed" [seatsLeft]="50"></button>
    <a id="c5" cbShowtime time="23:00" [seatsLeft]="40" [selected]="true" size="sm" href="/x"></a>
  `,
})
class ChipHost {}

@Component({
  imports: [PosterComponent, CinemaLogoComponent],
  template: `
    <div id="p1"><cb-poster title="Hành Tinh Cuối Cùng" /></div>
    <div id="p2"><cb-poster title="Phim" src="/p.jpg" /></div>
    <div id="l1"><cb-cinema-logo name="Rạp Mây Xanh" size="sm" /></div>
  `,
})
class PosterHost {}

@Component({
  imports: [MovieCardComponent, StatusBadgeComponent],
  template: `
    <div id="m1">
      <cb-movie-card title="Hành Tinh Cuối Cùng" rating="T13" genre="Khoa học viễn tưởng" [duration]="128" href="/phim/m1?ngay=2026-12-12" [showtimes]="groups">
        <cb-status-badge tone="info" icon="calendar">Khởi chiếu 19/12</cb-status-badge>
      </cb-movie-card>
    </div>
    <div id="m2"><cb-movie-card title="Phim B" /></div>
  `,
})
class CardHost {
  groups: ShowtimeGroup[] = [
    { label: '2D · Phụ đề', times: [{ time: '19:30', seatsLeft: 97, capacity: 207, href: '/suat/s1/chon-ghe' }, { time: '21:45', seatsLeft: 0, href: '/suat/s2/chon-ghe' }] },
    { label: '3D · Lồng tiếng', times: [{ time: '20:15', seatsLeft: 40, capacity: 207 }] },
  ];
}

const render = <T,>(c: new () => T) => {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const f = TestBed.createComponent(c);
  f.detectChanges();
  return f.nativeElement as HTMLElement;
};

describe('Duyệt phim', () => {
  it('availabilityOf', () => {
    expect(availabilityOf({ seatsLeft: 0 })).toBe('soldout');
    expect(availabilityOf({ seatsLeft: 6, capacity: 207 })).toBe('low');
    expect(availabilityOf({ seatsLeft: 30, capacity: 207 })).toBe('low');
    expect(availabilityOf({ seatsLeft: 97, capacity: 207 })).toBe('available');
    expect(availabilityOf({ status: 'closed', seatsLeft: 50 })).toBe('closed');
    expect(availabilityOf({})).toBe('available');
  });

  it('chip còn ghế', () => {
    const c = render(ChipHost).querySelector('#c1')!;
    expect(c.classList.contains('cb-showtime')).toBe(true);
    expect(c.classList.contains('cb-showtime--available')).toBe(true);
    expect(c.querySelector('.cb-showtime__time')!.textContent).toBe('19:30');
    expect(c.querySelector('.cb-showtime__meta')!.textContent!.trim()).toBe('còn 97 ghế');
    expect(c.getAttribute('aria-label')).toBe('Suất 19:30, 2D · Phụ đề, còn 97 ghế');
    expect(c.getAttribute('aria-pressed')).toBe('false');
    expect(c.getAttribute('type')).toBe('button');
  });

  it('chip sắp hết', () => {
    const c = render(ChipHost).querySelector('#c2')!;
    expect(c.querySelector('.cb-showtime__meta svg')).not.toBeNull();
    expect(c.querySelector('.cb-showtime__meta')!.textContent!.trim()).toBe('Sắp hết');
    expect(c.getAttribute('aria-label')!.endsWith('sắp hết, còn 6 ghế')).toBe(true);
  });

  it('chip hết vé, ngừng bán', () => {
    const el = render(ChipHost);
    expect(el.querySelector('#c3')!.hasAttribute('disabled')).toBe(true);
    expect(el.querySelector('#c3 .cb-showtime__meta')!.textContent!.trim()).toBe('Hết vé');
    expect(el.querySelector('#c4 .cb-showtime__meta')!.textContent!.trim()).toBe('Ngừng bán');
    expect(el.querySelector('#c4')!.classList.contains('cb-showtime--closed')).toBe(true);
  });

  it('chip là link', () => {
    const c = render(ChipHost).querySelector('#c5')!;
    expect(c.getAttribute('aria-current')).toBe('true');
    expect(c.hasAttribute('aria-pressed')).toBe(false);
    expect(c.hasAttribute('type')).toBe(false);
    expect(c.classList.contains('cb-showtime--sm')).toBe(true);
  });

  it('poster vẽ theo tên', () => {
    const el = render(PosterHost);
    const p = el.querySelector('#p1 .cb-poster')!;
    expect(p.getAttribute('role')).toBe('img');
    expect(p.getAttribute('aria-label')).toBe('Poster Hành Tinh Cuối Cùng');
    expect(p.querySelector('svg rect')).not.toBeNull();
    expect(posterArt('Hành Tinh Cuối Cùng', 205, 0)).toEqual(posterArt('Hành Tinh Cuối Cùng', 205, 0));
    for (const v of [0, 1, 2, 3]) expect(posterArt('X', 100, v).shapes.length).toBeGreaterThan(0);
    expect(el.querySelector('#p2 img[alt=""]')).not.toBeNull();
    expect(el.querySelector('#p2 svg')).toBeNull();
  });

  it('ảnh poster hỏng thì vẽ theo tên, đổi ảnh khác thì thử lại', () => {
    const f = TestBed.createComponent(PosterComponent);
    const el = f.nativeElement as HTMLElement;
    const show = (src: string | null) => {
      f.componentRef.setInput('src', src);
      f.detectChanges();
      return [el.querySelector('img')?.getAttribute('src'), !!el.querySelector('svg')];
    };
    f.componentRef.setInput('title', 'Phim');
    expect(show('/hong.jpg')).toEqual(['/hong.jpg', false]);
    el.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(show('/hong.jpg')).toEqual([undefined, true]);
    expect(show('/moi.jpg')).toEqual(['/moi.jpg', false]);
    expect(show(null)).toEqual([undefined, true]);
  });

  it('logo', () => {
    expect(initials('Rạp Mây Xanh')).toBe('MX');
    expect(initials('Rạp Hải Đăng')).toBe('HĐ');
    expect(initials('Galaxy')).toBe('GA');
    const l = render(PosterHost).querySelector('#l1 .cb-logo')!;
    expect(l.classList.contains('cb-logo--sm')).toBe(true);
    expect(l.querySelector('.cb-logo__mark')!.textContent).toBe('MX');
    expect(l.querySelector('.cb-logo__name')!.textContent).toContain('Rạp Mây Xanh');
  });

  it('thẻ phim', () => {
    const el = render(CardHost);
    const m = el.querySelector('#m1 .cb-movie')!;
    expect(m.getAttribute('role')).toBe('article');
    expect(m.querySelector('.cb-movie__title a')!.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
    expect(m.querySelector('.cb-movie__meta .cb-rating')!.textContent).toContain('T13');
    expect(m.querySelector('.cb-movie__meta')!.textContent).toContain('128 phút');
    expect(m.querySelector('.cb-movie__meta')!.textContent).toContain('Khoa học viễn tưởng');
    const groups = [...m.querySelectorAll('.cb-movie__group')];
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['2D · Phụ đề', '3D · Lồng tiếng']);
    expect(groups[0].querySelector('a.cb-showtime')!.getAttribute('href')).toBe('/suat/s1/chon-ghe');
    expect(groups[0].querySelectorAll('button.cb-showtime[disabled]').length).toBe(1);
    expect(m.querySelector('.cb-movie__badge .cb-badge')).not.toBeNull();
    expect(el.querySelector('#m2 .cb-movie__badge')).toBeNull();
    expect(el.querySelector('#m2 .cb-movie__times')).toBeNull();
  });

  it('toRating', () => {
    expect(toRating('T18')).toBe('T18');
    expect(toRating('X')).toBe('P');
    expect(toRating(null)).toBe('P');
  });
});
