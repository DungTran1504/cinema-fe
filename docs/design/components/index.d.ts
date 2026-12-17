// Cinema Booking — kiểu props (tài liệu, không kiểm tra kiểu). window.Cinema.<Component>
import type * as React from 'react';

export type IconName = string;
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';
export type SeatType = 'standard' | 'vip' | 'couple';
export type SeatStatus = 'available' | 'mine' | 'held' | 'sold' | 'blocked';
export type Rating = 'P' | 'K' | 'T13' | 'T16' | 'T18';
export type Connection = 'live' | 'reconnecting' | 'offline';

export interface IconProps { name: IconName; size?: number; strokeWidth?: number; label?: string; className?: string }
export declare function Icon(props: IconProps): React.ReactElement;

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg' | 'xl'; icon?: IconName; iconRight?: IconName; shortcut?: string; loading?: boolean; block?: boolean; /** có thì vẽ thẻ <a> để điều hướng */ href?: string }
export declare function Button(props: ButtonProps): React.ReactElement;

export interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> { label?: string; hint?: string; error?: string; prefix?: React.ReactNode | `icon:${string}`; suffix?: React.ReactNode; size?: 'sm' | 'md' | 'lg'; mono?: boolean; multiline?: boolean }
export declare function TextField(props: TextFieldProps): React.ReactElement;

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> { label?: string; hint?: string; error?: string; options: (string | { value: string; label: string; disabled?: boolean })[]; size?: 'sm' | 'md' | 'lg'; placeholder?: string }
export declare function Select(props: SelectProps): React.ReactElement;

export interface SwitchProps { checked?: boolean; defaultChecked?: boolean; onChange?: (on: boolean) => void; label?: string; description?: string; disabled?: boolean }
export declare function Switch(props: SwitchProps): React.ReactElement;

export interface TabsProps { items: { value: string; label: string; count?: number; icon?: IconName }[]; value?: string; defaultValue?: string; onChange?: (v: string) => void; size?: 'md' | 'lg'; block?: boolean; label?: string }
export declare function Tabs(props: TabsProps): React.ReactElement;

export interface DateChipProps { date: Date; today?: Date; selected?: boolean; disabled?: boolean; onClick?: () => void }
export declare function DateChip(props: DateChipProps): React.ReactElement;
export interface DateStripProps { dates: Date[]; value?: Date; onChange?: (d: Date) => void; today?: Date; label?: string }
export declare function DateStrip(props: DateStripProps): React.ReactElement;

export interface ShowtimeChipProps { time: string; seatsLeft?: number; capacity?: number; status?: 'available' | 'low' | 'soldout' | 'closed'; format?: string; selected?: boolean; size?: 'sm' | 'md'; /** có thì vẽ thẻ <a> tới Chọn ghế */ href?: string; onClick?: () => void }
export declare function ShowtimeChip(props: ShowtimeChipProps): React.ReactElement;

export interface AgeRatingProps { rating: Rating; size?: 'md' | 'lg'; showText?: boolean; tooltip?: boolean }
export declare function AgeRating(props: AgeRatingProps): React.ReactElement;

export interface PosterProps { src?: string; title: string; hue?: number; art?: 0 | 1 | 2 | 3; rating?: Rating }
export declare function Poster(props: PosterProps): React.ReactElement;

export interface CinemaLogoProps { name: string; src?: string; sub?: string; size?: 'sm' | 'md' }
export declare function CinemaLogo(props: CinemaLogoProps): React.ReactElement;

export interface ShowtimeGroup { label: string; times: ShowtimeChipProps[] }
export interface MovieCardProps { title: string; rating?: Rating; genre?: string; duration?: number; durationStyle?: 'short' | 'long'; poster?: string; hue?: number; art?: 0 | 1 | 2 | 3; href?: string; badge?: React.ReactNode; showtimes?: ShowtimeGroup[]; selectedTime?: string; onShowtimeClick?: (t: ShowtimeChipProps, g: ShowtimeGroup) => void; layout?: 'row' | 'poster' }
export declare function MovieCard(props: MovieCardProps): React.ReactElement;

export interface SeatData { id: string; row?: string; number: number | string; type?: SeatType; status?: SeatStatus; heldBy?: 'online' | 'counter'; col?: number; span?: 1 | 2 }
export interface SeatProps { seat: SeatData; price?: number; size?: 'sm' | 'md' | 'lg'; mode?: 'customer' | 'cashier' | 'editor'; flash?: boolean; shake?: boolean; selected?: boolean; onClick?: () => void; label?: string }
export declare function Seat(props: SeatProps): React.ReactElement;

export interface Prices { standard: number; vip: number; couple: number }
export interface SeatLegendProps { prices?: Prices; types?: SeatType[]; states?: SeatStatus[]; mode?: 'customer' | 'cashier'; stack?: boolean }
export declare function SeatLegend(props: SeatLegendProps): React.ReactElement;

export interface Room { name: string; cols: number; rows: { label: string; cells: SeatData[] }[] }
export interface SeatMapProps {
  room: Room; state?: Record<string, SeatStatus | { status: SeatStatus; heldBy?: 'online' | 'counter' }>; prices?: Prices;
  mode?: 'customer' | 'cashier' | 'editor'; maxSeats?: number; connection?: Connection; showLive?: boolean; legend?: boolean;
  height?: number; maxHeight?: number; minHeight?: number;
  onToggle?: (seat: SeatData, on: boolean) => void; onSelectMany?: (seats: SeatData[]) => void; onLimit?: (seat?: SeatData) => void;
  onBlocked?: (seat: SeatData, reason: SeatStatus | 'offline') => void; onPaint?: (cells: { row: string; col: number; seatId?: string }[]) => void;
  selection?: Set<string>; shake?: { id: string; key: unknown }; announcement?: string; label?: string;
}
export declare function SeatMap(props: SeatMapProps): React.ReactElement;

export interface HoldTimerProps { seconds?: number; expiresAt?: number; warnAt?: number; criticalAt?: number; label?: string; size?: 'md' | 'lg'; onExpire?: () => void; vibrate?: boolean }
export declare function HoldTimer(props: HoldTimerProps): React.ReactElement;

export interface SummaryBarProps { seats: (string | SeatData)[]; total: number; timer?: React.ReactNode; actionLabel?: string; onAction?: () => void; /** nút Tiếp tục thành liên kết */ actionHref?: string; actionDisabled?: boolean; loading?: boolean; floating?: boolean; emptyText?: string }
export declare function SummaryBar(props: SummaryBarProps): React.ReactElement;

export interface LiveIndicatorProps { status?: Connection; variant?: 'pill' | 'banner'; message?: string }
export declare function LiveIndicator(props: LiveIndicatorProps): React.ReactElement | null;

export interface TicketCardProps { variant?: 'digital' | 'print'; cinema: string; cluster?: string; movie: string; rating?: Rating; format?: string; room: string; seats: string[]; date: string; time: string; total: number; code: string; qrValue?: string; page?: number; pages?: number; onSave?: () => void; address?: string; printedAt?: string }
export declare function TicketCard(props: TicketCardProps): React.ReactElement;

export interface BottomSheetProps { open?: boolean; title: string; children?: React.ReactNode; footer?: React.ReactNode; onClose?: () => void; contained?: boolean }
export declare function BottomSheet(props: BottomSheetProps): React.ReactElement | null;

export interface DialogProps { open?: boolean; tone?: Tone; icon?: IconName; title: string; description?: string; children?: React.ReactNode; actions?: React.ReactNode; onClose?: () => void; dismissible?: boolean; contained?: boolean }
export declare function Dialog(props: DialogProps): React.ReactElement | null;

export interface DrawerProps { open?: boolean; title: string; subtitle?: string; children?: React.ReactNode; footer?: React.ReactNode; onClose?: () => void; contained?: boolean; width?: number | string }
export declare function Drawer(props: DrawerProps): React.ReactElement | null;

export interface ToastProps { tone?: Tone; icon?: IconName; title?: string; message?: string; action?: string; onAction?: () => void; onClose?: () => void; duration?: number }
export declare function Toast(props: ToastProps): React.ReactElement;

export interface Column<T> { key: string; header: React.ReactNode; align?: 'left' | 'right'; mono?: boolean; muted?: boolean; width?: number | string; render?: (row: T) => React.ReactNode }
export interface DataTableProps<T = any> { columns: Column<T>[]; rows: T[]; rowKey?: string; toolbar?: React.ReactNode; loading?: boolean; empty?: React.ReactNode; page?: number; pageSize?: number; total?: number; onPageChange?: (p: number) => void; onRowClick?: (row: T) => void; selectedId?: string; caption?: string }
export declare function DataTable<T>(props: DataTableProps<T>): React.ReactElement;

export interface StatusBadgeProps { status?: string; tone?: Tone; icon?: IconName | null; children?: React.ReactNode; size?: 'md' | 'lg' }
export declare function StatusBadge(props: StatusBadgeProps): React.ReactElement;

export interface StatCardProps { label: string; icon?: IconName; value: React.ReactNode; delta?: { value: string; direction?: 'up' | 'down' }; hint?: string; parts?: { label: string; value: React.ReactNode; series?: 'online' | 'counter' }[] }
export declare function StatCard(props: StatCardProps): React.ReactElement;

export interface BarChartProps { data: ({ label: string } & Record<string, number | string>)[]; series?: string[]; title?: string; height?: number; format?: (n: number) => string; formatFull?: (n: number) => string }
export declare function BarChart(props: BarChartProps): React.ReactElement;

export interface OccupancyBarProps { sold: number; held?: number; capacity: number; size?: 'md' | 'lg'; showText?: boolean }
export declare function OccupancyBar(props: OccupancyBarProps): React.ReactElement;

export interface TimelineShowtime { id: string; roomId: string; title: string; start: string; duration: number; movieIndex?: 1 | 2 | 3 | 4 | 5 | 6; status?: 'draft' | 'on_sale' | 'closed' | 'cancelled'; format?: string }
export interface ScheduleTimelineProps { rooms: { id: string; name: string; sub?: string }[]; showtimes: TimelineShowtime[]; startHour?: number; endHour?: number; cleanup?: number; hourWidth?: number; now?: string; selected?: string[]; onSelect?: (s: TimelineShowtime, multi: boolean) => void; onCreate?: (roomId: string, time: string) => void }
export declare function ScheduleTimeline(props: ScheduleTimelineProps): React.ReactElement;

export interface EmptyStateProps { icon?: IconName; title: string; description?: string; actions?: React.ReactNode; compact?: boolean }
export declare function EmptyState(props: EmptyStateProps): React.ReactElement;
export interface SkeletonProps { shape?: 'text' | 'rect' | 'circle'; width?: number | string; height?: number | string; lines?: number; radius?: string }
export declare function Skeleton(props: SkeletonProps): React.ReactElement;
export interface ErrorStateProps { kind?: 'error' | 'offline' | 'forbidden' | 'session' | 'notfound'; icon?: IconName; title?: string; description?: string; actions?: React.ReactNode; onRetry?: () => void; retryLabel?: string; compact?: boolean }
export declare function ErrorState(props: ErrorStateProps): React.ReactElement;

export interface BrandScopeProps { color: string; mode?: 'dark' | 'light'; as?: string; children?: React.ReactNode }
export declare function BrandScope(props: BrandScopeProps): React.ReactElement;

/** Tiện ích */
export interface BrandTokens { brand: string; 'brand-hover': string; 'on-brand': string; 'brand-soft': string; 'brand-ink': string; 'focus-ring': string }
export declare function deriveBrand(hex: string, mode?: 'dark' | 'light'): BrandTokens;
export declare function applyBrand(hex: string, mode?: 'dark' | 'light', el?: HTMLElement): BrandTokens;
export declare function formatVND(n: number, opts?: { unit?: boolean }): string;
export declare function formatDuration(min: number, style?: 'short' | 'long'): string;
export declare function formatDayLabel(d: Date, today?: Date): { dow: string; day: string; full: string };
export declare function makeRoom(opts: { name?: string; rows?: number; seatsPerRow?: number; aisleAfter?: number[]; vip?: { rows: string[]; from: number; to: number }; coupleRows?: string[]; numbering?: 'ltr' | 'rtl' }): Room;

declare global { interface Window { Cinema: Record<string, unknown> } }
