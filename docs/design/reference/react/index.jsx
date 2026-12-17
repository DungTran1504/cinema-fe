import { Icon, iconNames } from './Icon.jsx';
import { Button, Kbd, TextField, Select, Switch, Tabs } from './controls.jsx';
import { DateChip, DateStrip, ShowtimeChip, AgeRating, RATINGS, Poster, PosterArt, CinemaLogo, MovieCard, availabilityOf } from './browse.jsx';
import { Seat, SeatLegend, SeatMap, makeRoom, ROOMS, PRICES, sampleState, seatAriaLabel, SEAT_TYPES } from './seat.jsx';
import { LiveIndicator, HoldTimer, useCountdown, SummaryBar, TicketCard, QRCode } from './booking.jsx';
import { BottomSheet, Dialog, Drawer, Toast, ToastRegion } from './overlay.jsx';
import { DataTable, Pagination, FilterChip, StatusBadge, STATUSES, StatCard, BarChart, OccupancyBar, ScheduleTimeline, findConflicts, formatCompactVND, toMin, fromMin } from './admin.jsx';
import { EmptyState, Skeleton, ErrorState, ERROR_KINDS } from './states.jsx';
import { formatVND, speakVND, formatDuration, formatDayLabel, nextDays, formatClock } from './util.js';
import { deriveBrand, applyBrand, contrast } from './color.js';
import { BrandScope, useThemeMode, themeMode } from './brand.jsx';

const demo = {
  cinemas: { mayxanh: { name: 'Rạp Mây Xanh', color: '#2f80ed', clusters: ['Mây Xanh Quận 1', 'Mây Xanh Thủ Đức'] }, haidang: { name: 'Rạp Hải Đăng', color: '#f2542d', clusters: ['Hải Đăng Nha Trang'] } },
  movies: [
    { id: 'htcc', title: 'Hành Tinh Cuối Cùng', genre: 'Khoa học viễn tưởng', duration: 128, rating: 'T13', art: 0, hue: 205, movieIndex: 1 },
    { id: 'mhopc', title: 'Mùa Hè Ở Phố Cũ', genre: 'Tâm lý, gia đình', duration: 105, rating: 'P', art: 1, hue: 75, movieIndex: 5 },
    { id: 'bdtb', title: 'Bóng Đêm Thứ Bảy', genre: 'Kinh dị', duration: 98, rating: 'T18', art: 3, hue: 15, movieIndex: 4 },
    { id: 'bdmm', title: 'Biệt Đội Mèo Mây', genre: 'Hoạt hình', duration: 92, rating: 'P', art: 2, hue: 330, movieIndex: 6 },
    { id: 'cdcn', title: 'Cuộc Đua Cuối Năm', genre: 'Hành động', duration: 115, rating: 'T16', art: 3, hue: 40, movieIndex: 2 },
  ],
  prices: PRICES,
  rooms: ROOMS,
};

const Cinema = {
  Icon, Button, Kbd, TextField, Select, Switch, Tabs,
  DateChip, DateStrip, ShowtimeChip, AgeRating, Poster, PosterArt, CinemaLogo, MovieCard,
  Seat, SeatLegend, SeatMap, HoldTimer, SummaryBar, LiveIndicator, TicketCard, QRCode,
  BottomSheet, Dialog, Drawer, Toast, ToastRegion,
  DataTable, Pagination, FilterChip, StatusBadge, StatCard, BarChart, OccupancyBar, ScheduleTimeline,
  EmptyState, Skeleton, ErrorState, BrandScope,
  // tiện ích
  formatVND, speakVND, formatDuration, formatDayLabel, nextDays, formatClock, formatCompactVND, toMin, fromMin, findConflicts,
  deriveBrand, applyBrand, contrast, useThemeMode, themeMode, makeRoom, sampleState, seatAriaLabel, availabilityOf, useCountdown,
  RATINGS, STATUSES, SEAT_TYPES, ERROR_KINDS, iconNames, demo,
};
window.Cinema = Object.assign(window.Cinema || {}, Cinema);
