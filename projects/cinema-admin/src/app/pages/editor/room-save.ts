import { signal } from '@angular/core';
import { ApiError, RoomInput, RoomView, StaffApi } from '@cinema/api-client';
import { map } from 'rxjs';
import { nameKey } from '../../shared/name-key';
import { attempt, unsure, why } from '../../shared/unsure';

type RoomBody = Pick<RoomInput, 'name' | 'layout'>;

/** Trống hết: hết phiên, hoặc trùng tên (`taken` báo ở ô tên). */
export interface SaveResult {
  saved?: RoomView;
  /** Bản người khác vừa lưu; lưu lúc này sẽ đè mất. */
  moved?: RoomView;
  failed?: string;
}

const contentOf = ({ name, layout: l }: RoomBody) => JSON.stringify([name, l.rows, l.cols, l.rowLabels, l.seats.map((s) => [s.row, s.col, s.span, s.type, s.label, s.broken])]);
export const sameRoom = (a: RoomBody, b: RoomBody) => contentOf(a) === contentOf(b);

/** "Phòng 6": số kế tiếp trong các phòng tên "Phòng N". */
export function nextRoomName(rooms: RoomView[]): string {
  const numbers = rooms.map((r) => Number(/^phòng (\d+)$/.exec(nameKey(r.name))?.[1] ?? 0));
  return `Phòng ${Math.max(0, ...numbers) + 1}`;
}

/** Lưu một phòng: không tạo hai phòng khi mất phản hồi, không đè bản người khác. Mỗi lần mở phòng dùng một bản mới. */
export class RoomSaver {
  /** Bản trên server mà bản vẽ dựa vào; trống là phòng chưa có. */
  readonly base = signal<RoomView | undefined>(undefined);
  /** Các phòng của cụm, để báo trùng tên. */
  readonly rooms = signal<RoomView[]>([]);

  /** Các bản đã gửi mà chưa rõ kết quả: lần trước có thể ghi xong muộn. */
  private sent: RoomBody[] = [];
  /** Bản vừa gửi có thể đã nằm trên server mà màn chưa biết. */
  readonly unclear = signal(false);
  /** Phòng có trước lần gửi đầu, để nhận ra phòng do chính lượt này thêm. */
  private known?: ReadonlySet<string>;
  private stopped = false;

  constructor(
    private readonly staff: StaffApi,
    readonly cinemaId: string,
    base?: RoomView,
  ) {
    this.base.set(base);
  }

  /** Phòng khác trong cụm đang mang tên này. */
  taken(name: string): RoomView | undefined {
    const [id, key] = [this.base()?.id, nameKey(name)];
    return this.rooms().find((r) => r.id !== id && nameKey(r.name) === key);
  }

  /** Người dùng chọn lưu đè `theirs`. */
  overwrite(theirs: RoomView): void {
    this.base.set(theirs);
    this.forget();
  }

  /** Trang đã đóng: không gửi, không hỏi server thêm gì nữa. */
  stop(): void {
    this.stopped = true;
  }

  async save(body: RoomBody): Promise<SaveResult> {
    // Thêm phòng, hoặc lần trước chưa rõ kết quả: xem trên server trước rồi mới gửi.
    if (!this.base() || this.sent.length) {
      const seen = await this.look(body);
      if (seen) return seen;
    }
    for (let again = true; ; again = false) {
      const base = this.base();
      const { ok, error } = await attempt(base ? this.staff.updateRoom(base.id, { ...body, version: base.version }) : this.staff.createRoom(this.cinemaId, body));
      if (ok) return { saved: ok };
      if (this.stopped) return {};
      const [lost, changed] = [unsure(error), error.code === 'ROOM_CHANGED'];
      if (!lost && !changed) return refused(error);
      this.sent.push(body);
      if (lost) this.unclear.set(true);
      const seen = await this.look(body, changed);
      if (seen) return seen;
      // 409 chỉ vì một bản cũ của chính mình: đã có version mới, gửi tiếp một lần.
      if (lost || !again) return lost ? notSaved(error) : refused(error);
    }
  }

  /** Đối chiếu với server; trả kết quả khi không cần, hoặc chưa được, gửi tiếp. */
  private async look(body: RoomBody, changed = false): Promise<SaveResult | undefined> {
    const base = this.base();
    const { ok: list, error } = await attempt(base ? this.staff.room(base.id).pipe(map((r) => [r])) : this.staff.rooms(this.cinemaId));
    if (this.stopped) return {};
    if (error) {
      if (!unsure(error)) return refused(error);
      if (changed) return { failed: 'Phòng này vừa được người khác sửa nhưng chưa tải được bản mới. Bạn bấm lưu lại nhé.' };
      return this.sent.length ? { failed: `Chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa${base ? ' nhé.' : ', không sợ tạo hai phòng.'}` } : notSaved(error);
    }
    if (!base) {
      this.rooms.set(list);
      this.known ??= new Set(list.map((r) => r.id));
    }
    // Sửa: server đang giữ bản cũ, một bản mình đã gửi, hoặc đúng bản đang vẽ. Thêm: phòng mới có, đúng bản mình đã gửi.
    const mine = base ? [base, body, ...this.sent] : this.sent;
    const own = list.filter((r) => (base || !this.known?.has(r.id)) && mine.some((b) => sameRoom(r, b)));
    const now = own.find((r) => sameRoom(r, body)) ?? own.at(0);
    if (now) {
      // Các bản gửi theo version cũ không còn ghi vào được nữa.
      if (now.version !== base?.version) this.forget();
      this.base.set(now);
      if (sameRoom(now, body)) return { saved: now };
    } else if (base) {
      this.unclear.set(false);
      return { moved: list[0] };
    }
    return !base && this.taken(body.name) ? {} : undefined;
  }

  private forget(): void {
    this.sent = [];
    this.unclear.set(false);
  }
}

function refused(e: ApiError): SaveResult {
  // 401: đã có hộp thoại hết phiên.
  if (e.status === 401) return {};
  const [reason] = Array.isArray(e.details['errors']) ? e.details['errors'] : [];
  return { failed: reason ? `${e.message}: ${reason}` : e.message };
}

const notSaved = (e: ApiError): SaveResult => ({ failed: `${why(e)} nên chưa lưu được. Bạn bấm lưu lại nhé.` });
