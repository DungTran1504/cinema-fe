export type EnterTarget = 'money' | 'search' | 'control' | 'none';
export type EnterAction = 'confirm' | 'newOrder' | 'pickFirst' | 'native' | 'ignore';

export interface EnterContext {
  repeat: boolean;
  /** Có hộp thoại đang mở. */
  dialog: boolean;
  view: 'selling' | 'done';
  sinceDoneMs: number;
  target: EnterTarget;
  /** Thao tác cuối là phím điều hướng, không phải chuột. */
  byKeyboard: boolean;
  hasQuery: boolean;
  payable: boolean;
}

/** Màn đã thanh toán vừa hiện: cú Enter hoặc bấm đúp còn dư không được làm mất số tiền thối. */
export const DONE_GUARD_MS = 600;

/** Enter làm gì ở màn quầy; 'native' là để trình duyệt xử lý. */
export function enterAction(c: EnterContext): EnterAction {
  if (c.dialog) return 'native';
  if (c.repeat) return 'ignore';
  if (c.target === 'control' && c.byKeyboard) return 'native';
  if (c.view === 'done') return c.sinceDoneMs < DONE_GUARD_MS ? 'ignore' : 'newOrder';
  if (c.target === 'search' && c.hasQuery) return 'pickFirst';
  return c.payable ? 'confirm' : 'ignore';
}

export function enterTarget(at: EventTarget | null, money?: Element, search?: Element): EnterTarget {
  if (!(at instanceof Element)) return 'none';
  if (at === money) return 'money';
  if (at === search) return 'search';
  return at.closest('a, button, input, select, textarea, [tabindex]') ? 'control' : 'none';
}
