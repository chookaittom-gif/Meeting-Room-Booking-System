export type BookingStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type MeetingType = 'seminar' | 'small_group' | 'wedding' | 'internal';

export type TableLayout = 'theater' | 'classroom' | 'cluster' | 'ushape' | 'boardroom' | 'hollow_square';

export interface TableLayoutMeta {
  id: TableLayout;
  name: string;
  desc: string;
}

export const TABLE_LAYOUT_CATALOG: readonly TableLayoutMeta[] = [
  { id: 'theater', name: 'Theater (แบบโรงละคร)', desc: 'ปฐมนิเทศ บรรยายพิเศษ เสวนา (ไม่มีโต๊ะ)' },
  { id: 'classroom', name: 'Classroom (แบบห้องเรียน)', desc: 'อบรมซอฟต์แวร์ สัมมนาวิชาการ บรรยายจดบันทึก' },
  { id: 'cluster', name: 'Cluster / Group (จัดกลุ่ม 4–6 คน)', desc: 'Active Learning, Workshop, ระดมสมอง' },
  { id: 'ushape', name: 'U-Shape (รูปตัว U)', desc: 'ประชุมเชิงปฏิบัติการ สัมมนาแลกเปลี่ยน อบรมบุคลากร' },
  { id: 'boardroom', name: 'Boardroom (โต๊ะประชุมยาว/วงรี)', desc: 'ประชุมผู้บริหาร คณะ/สาขา สอบโครงร่าง' },
  { id: 'hollow_square', name: 'Hollow Square (โต๊ะสี่เหลี่ยมล้อมวง)', desc: 'ประชุมร่วมหลายหน่วยงาน ตัวแทนนักศึกษา/สโมสร' },
];

/** Thai name of a stored table layout id */
export function tableLayoutName(id: string): string {
  return TABLE_LAYOUT_CATALOG.find((l) => l.id === id)?.name ?? id;
}

export interface Room {
  id: string;
  name: string;
  capacity_max: number;
  created_at: number;
}

export type RoomId = 'floor2' | 'floor7' | 'hybridLearning' | 'owlActivity' | 'aviation4' | 'teak';

export interface RoomInfo {
  id: RoomId;
  name: string;
  shortLabel: string;
  capacity: number;
  layoutCapacities: Record<TableLayout, number>;
  /** When set, the room only supports this table layout. */
  fixedLayout?: TableLayout;
}

export const ROOM_CATALOG: Record<RoomId, RoomInfo> = {
  floor2: {
    id: 'floor2',
    name: 'ห้องประชุมอาคารปฏิบัติการอาหารนานาชาติ ชั้น 2',
    shortLabel: 'อาหาร ช.2',
    capacity: 300,
    layoutCapacities: { theater: 300, classroom: 180, cluster: 100, ushape: 60, boardroom: 40, hollow_square: 70 },
  },
  floor7: {
    id: 'floor7',
    name: 'ห้องประชุมอาคารประถมศึกษา ชั้น 7',
    shortLabel: 'ประถม ช.7',
    capacity: 500,
    layoutCapacities: { theater: 500, classroom: 280, cluster: 160, ushape: 90, boardroom: 50, hollow_square: 90 },
  },
  hybridLearning: {
    id: 'hybridLearning',
    name: 'ห้องประชุม Hybrid Learning Room',
    shortLabel: 'Hybrid',
    capacity: 40,
    layoutCapacities: { theater: 40, classroom: 40, cluster: 40, ushape: 40, boardroom: 40, hollow_square: 40 },
    fixedLayout: 'boardroom',
  },
  owlActivity: {
    id: 'owlActivity',
    name: 'ห้องกิจกรรม OWL ลานทางเชื่อม',
    shortLabel: 'OWL กิจกรรม',
    capacity: 100,
    layoutCapacities: { theater: 100, classroom: 60, cluster: 48, ushape: 35, boardroom: 30, hollow_square: 40 },
  },
  aviation4: {
    id: 'aviation4',
    name: 'ห้องประชุมอาคารปฏิบัติการการบริการการบิน ชั้น 4',
    shortLabel: 'บิน ช.4',
    capacity: 40,
    layoutCapacities: { theater: 40, classroom: 40, cluster: 40, ushape: 40, boardroom: 40, hollow_square: 40 },
    fixedLayout: 'boardroom',
  },
  teak: {
    id: 'teak',
    name: 'ห้องประชุมไม้สัก อาคารศูนย์ปฏิบัติการเรียนรู้นอกห้องเรียนฯ',
    shortLabel: 'ไม้สัก',
    capacity: 20,
    layoutCapacities: { theater: 20, classroom: 20, cluster: 20, ushape: 20, boardroom: 20, hollow_square: 20 },
    fixedLayout: 'boardroom',
  },
};

export const ROOM_LIST: RoomInfo[] = [ROOM_CATALOG.floor7, ROOM_CATALOG.floor2, ROOM_CATALOG.owlActivity, ROOM_CATALOG.hybridLearning, ROOM_CATALOG.aviation4, ROOM_CATALOG.teak];
export const WEDDING_ALLOWED_ROOMS: readonly RoomId[] = ['floor7', 'floor2'];
export function isMeetingTypeAllowedForRoom(roomId: string, meetingType: MeetingType): boolean {
  if (meetingType !== 'wedding') return true;
  return (WEDDING_ALLOWED_ROOMS as readonly string[]).includes(roomId);
}
export function getRoomFixedLayout(roomId: string): TableLayout | undefined { return ROOM_CATALOG[roomId as RoomId]?.fixedLayout; }
export function isRoomId(id: string): id is RoomId { return Object.prototype.hasOwnProperty.call(ROOM_CATALOG, id); }
/** Legacy room ids kept only so old links (e.g. ?room=room2205) still resolve. */
const LEGACY_ROOM_ID_ALIASES: Record<string, RoomId> = { room2205: 'hybridLearning' };
export function normalizeRoomId(id: string): string { return LEGACY_ROOM_ID_ALIASES[id] ?? id; }
export function getRoomName(roomId: string): string { return ROOM_CATALOG[roomId as RoomId]?.name ?? roomId; }
export function getRoomShortLabel(roomId: string): string { return ROOM_CATALOG[roomId as RoomId]?.shortLabel ?? roomId; }
export function getRoomCapacity(roomId: string): number { return ROOM_CATALOG[roomId as RoomId]?.capacity ?? 300; }
export function getLayoutCapacity(roomId: string, layout: TableLayout): number | undefined {
  return ROOM_CATALOG[roomId as RoomId]?.layoutCapacities[layout];
}

export interface FoodItemCatalog {
  code: string;
  name: string;
  category: 'lunch' | 'snack';
  unit: string;
  unitPrice: number;
  description?: string;
}

export const FOOD_CATALOG: Record<string, FoodItemCatalog> = {
  lunch_set: {
    code: 'lunch_set',
    name: 'ชุดสำหรับ 1 ท่าน (ข้าว + อาหาร 3 อย่าง + ผลไม้/ของหวาน)',
    category: 'lunch',
    unit: 'ท่าน',
    unitPrice: 150,
  },
  buffet150: {
    code: 'buffet150',
    name: 'บุฟเฟ่ต์ 150 (ข้าว + อาหาร 3 อย่าง + ผลไม้ + ของหวาน)',
    category: 'lunch',
    unit: 'ท่าน',
    unitPrice: 150,
  },
  buffet200: {
    code: 'buffet200',
    name: 'บุฟเฟ่ต์ 200 (รายการบุฟเฟ่ต์ 150 + น้ำพริก + เครื่องเคียง)',
    category: 'lunch',
    unit: 'ท่าน',
    unitPrice: 200,
  },
  boxed: {
    code: 'boxed',
    name: 'อาหารกล่อง (ข้าว + อาหาร 2 อย่าง + ผลไม้/ขนม)',
    category: 'lunch',
    unit: 'ชุด',
    unitPrice: 80,
  },
  chinese_table: {
    code: 'chinese_table',
    name: 'โต๊ะจีน (8 ที่นั่ง/โต๊ะ)',
    category: 'lunch',
    unit: 'โต๊ะ',
    unitPrice: 1800,
  },
  food_booth: {
    code: 'food_booth',
    name: 'บูธอาหารจานเดียว (50 ชุด/บูธ)',
    category: 'lunch',
    unit: 'บูธ',
    unitPrice: 4000,
  },
  tea1: {
    code: 'tea1',
    name: 'ชา/กาแฟ/เครื่องดื่มร้อน + อาหารว่าง 1 อย่าง',
    category: 'snack',
    unit: 'ชุด',
    unitPrice: 50,
  },
  tea2: {
    code: 'tea2',
    name: 'ชา/กาแฟ/เครื่องดื่มร้อน + อาหารว่าง 2 อย่าง',
    category: 'snack',
    unit: 'ชุด',
    unitPrice: 60,
  },
  water350: {
    code: 'water350',
    name: 'น้ำเปล่า 350 mL',
    category: 'snack',
    unit: 'ขวด',
    unitPrice: 5,
  },
  water600: {
    code: 'water600',
    name: 'น้ำเปล่า 600 mL',
    category: 'snack',
    unit: 'ขวด',
    unitPrice: 7,
  },
  juice: {
    code: 'juice',
    name: 'น้ำผลไม้',
    category: 'snack',
    unit: 'ชุด',
    unitPrice: 40,
  },
  afternoon_tea: {
    code: 'afternoon_tea',
    name: 'Afternoon Tea',
    category: 'snack',
    unit: 'ชุด',
    unitPrice: 600,
  },
};

export const LUNCH_ITEM_CODES = ['lunch_set', 'buffet150', 'buffet200', 'boxed', 'chinese_table', 'food_booth'] as const;
export const SNACK_SET_CODES = ['tea1', 'tea2', 'afternoon_tea'] as const;
export const SNACK_DRINK_CODES = ['water350', 'water600', 'juice'] as const;

export function lunchHeadcountForItem(code: string, qty: number): number {
  if (!qty || qty <= 0) return 0;
  const item = FOOD_CATALOG[code];
  if (!item || item.category !== 'lunch') return 0;
  if (code === 'chinese_table') return qty * 8;
  if (code === 'food_booth') return qty * 50;
  return qty;
}

export function calculateLunchDietBreakdown(
  lunchHeadcount: number,
  diet?: { halal?: number; vegetarian?: number; jay?: number; allergy?: number } | null
): { totalSpecial: number; normalCount: number; totalHeadcount: number; exceeds: boolean } {
  const totalSpecial =
    (diet?.halal || 0) +
    (diet?.vegetarian || 0) +
    (diet?.jay || 0) +
    (diet?.allergy || 0);
  const totalHeadcount = Math.max(0, lunchHeadcount);
  const exceeds = totalHeadcount > 0 && totalSpecial > totalHeadcount;
  const normalCount = Math.max(0, totalHeadcount - totalSpecial);
  return { totalSpecial, normalCount, totalHeadcount, exceeds };
}

export type RoomRateTier = 'half_day' | 'full_day';
export const HALF_DAY_MAX_SECONDS = 4 * 3600;

export function resolveRoomRateTier(durationSeconds: number): RoomRateTier {
  return durationSeconds <= HALF_DAY_MAX_SECONDS ? 'half_day' : 'full_day';
}

export interface RoomFeeInfo {
  dailyRate: number;
  halfDayRate: number;
  deposit: number;
  categoryLabel: string;
}

export const ROOM_FEE_CATALOG: Record<string, Record<MeetingType, RoomFeeInfo>> = {
  floor2: {
    seminar: { dailyRate: 15000, halfDayRate: 7500, deposit: 7500, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 15000, halfDayRate: 7500, deposit: 7500, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 20000, halfDayRate: 10000, deposit: 10000, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 15000, halfDayRate: 7500, deposit: 7500, categoryLabel: 'ประชุมภายในองค์กร' },
  },
  floor7: {
    seminar: { dailyRate: 30000, halfDayRate: 15000, deposit: 15000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 30000, halfDayRate: 15000, deposit: 15000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 35000, halfDayRate: 17500, deposit: 17500, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 30000, halfDayRate: 15000, deposit: 15000, categoryLabel: 'ประชุมภายในองค์กร' },
  },
  hybridLearning: {
    seminar: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'ประชุมภายในองค์กร' },
  },
  owlActivity: {
    seminar: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'ประชุมภายในองค์กร' },
  },
  aviation4: {
    seminar: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'ประชุมภายในองค์กร' },
  },
  teak: {
    seminar: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    small_group: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'อบรมสัมมนาทั่วไป' },
    wedding: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'จัดเลี้ยงและงานแต่งงาน' },
    internal: { dailyRate: 8000, halfDayRate: 4000, deposit: 4000, categoryLabel: 'ประชุมภายในองค์กร' },
  },
};

export function getRoomFee(roomId: string, meetingType: MeetingType): RoomFeeInfo | undefined {
  return ROOM_FEE_CATALOG[roomId]?.[meetingType];
}

export interface EquipmentSelection {
  items: string[];
  other?: string;
  notes?: string;
}

export interface BookingInputItem {
  item_code: string;
  quantity: number;
}

export interface CreateBookingPayload {
  request_key: string;
  room_id: string;
  activity_name: string;
  project_name?: string;
  coordinator_name: string;
  coordinator_phone: string;
  coordinator_line_id?: string;
  meeting_type: MeetingType;
  attendees_count: number;
  staff_count: number;
  table_layout: TableLayout;
  vvip_seats: number;
  vip_seats: number;
  equipment_needed?: string;
  starts_at: number; // UTC epoch seconds
  ends_at: number;   // UTC epoch seconds
  days?: number;     // consecutive days (same time window each day); default 1
  items: BookingInputItem[];
  /** Optional per-day menus for multi-day bookings (length must equal `days`). When absent, `items` is used for every day. */
  items_by_day?: BookingInputItem[][];
  /** Booking organization / unit. Required by the public POST /api/bookings route. */
  organization_name?: string;
  coordinator_email?: string;
  /** Present when the booker wants a receipt/invoice issued to the organization. */
  invoice?: BookingInvoiceInput | null;
  /** Setup / rehearsal start (UTC epoch seconds, same day, before starts_at). Holds the room from this time. */
  setup_starts_at?: number | null;
  extra_details?: BookingExtraDetails | null;
  payment_method?: PaymentMethod | null; // NULL = transfer
  /** Sent by the public form: must be `true` (terms + PDPA accepted). Checked by POST /api/bookings. */
  accept_terms?: boolean;
  /** Set by the server (never trusted from the client): when / which terms version was accepted. */
  terms_accepted_at?: number | null;
  terms_version?: string | null;
}

export interface BookingInvoiceInput {
  name: string;
  address: string;
  tax_id: string; // 13 digits
  branch?: string | null; // "สำนักงานใหญ่" or branch number; empty/null = organization has no branch
}

export type PaymentMethod = 'transfer' | 'cash';
export const CASH_PAYMENT_INFO = 'ชำระเงินสดด้วยตนเองที่สำนักงานการบิน ชั้น 1 กับคุณนาถลดา ศรียะพันธ์ เปิดทุกวัน 08:30–16:30 น.';
export type PaymentStatus = 'unpaid' | 'submitted' | 'verified' | 'rejected';

export interface LayoutImageAttachment {
  file_id: string;
  file_url: string;
  name: string;
}

export const MAX_LAYOUT_IMAGES = 3;

/** Stored as JSON in bookings.extra_details */
/** Who the lunch / snack order is for; absent = everyone (participants + organizers). */
export const FOOD_GROUPS = ['participants', 'organizers', 'speakers'] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];
/** 'all', one group (also the shape of old bookings), or several groups. */
export type FoodAudience = 'all' | FoodGroup | FoodGroup[];
export const FOOD_AUDIENCE_LABELS: Record<'all' | FoodGroup, string> = {
  all: 'ทั้งหมด',
  participants: 'เฉพาะผู้เข้าร่วมทั่วไป',
  organizers: 'เฉพาะผู้จัดงาน',
  speakers: 'เฉพาะวิทยากร',
};

/** Checkbox names for the meal groups: several can be ticked, so none says "only". */
export const FOOD_CHIP_LABELS: Record<FoodGroup, string> = {
  participants: 'ผู้เข้าร่วมทั่วไป',
  organizers: 'ผู้จัดงาน/เจ้าหน้าที่',
  speakers: 'วิทยากร',
};

export interface BookingExtraDetails {
  food_audience?: { lunch?: FoodAudience; snack?: FoodAudience };
  /** Speakers are part of the attendee count. */
  speaker_count?: number;
  diet?: { halal?: number; vegetarian?: number; jay?: number; allergy?: number; allergy_note?: string };
  snack_times?: { morning?: string; afternoon?: string }; // "HH:MM"
  online_meeting?: OnlineMeetingDetails;
  layout_images?: LayoutImageAttachment[];
}

export type OnlineMeetingPlatform = 'zoom' | 'teams' | 'meet' | 'other';

export const ONLINE_MEETING_PLATFORMS: Record<OnlineMeetingPlatform, string> = {
  zoom: 'Zoom',
  teams: 'MS Teams',
  meet: 'Google Meet',
  other: 'อื่นๆ',
};

export interface OnlineMeetingDetails {
  platform: OnlineMeetingPlatform;
  platform_other?: string; // required when platform = "other"
  url?: string;            // optional, https:// only
}

export const MAX_ONLINE_PLATFORM_OTHER = 100;
export const MAX_ONLINE_MEETING_URL = 500;

/** True for an absolute https:// URL (rejects javascript:, http:, relative paths). */
export function isValidMeetingUrl(url: string): boolean {
  if (url.length > MAX_ONLINE_MEETING_URL) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !!u.hostname;
  } catch {
    return false;
  }
}

/** How many calendar days before the event day a setup/rehearsal may start. */
export const MAX_SETUP_DAYS_BEFORE = 2;

/** Thai 13-digit taxpayer / citizen ID with mod-11 check digit. */
export function isValidThaiTaxId(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(id[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function isSduEmail(email: string): boolean {
  if (!isValidEmail(email)) return false;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return domain === 'dusit.ac.th' || domain.endsWith('.dusit.ac.th');
}

export interface BookingRecord {
  id: string;
  request_key: string;
  booking_code: string;
  room_id: string;
  activity_name: string;
  project_name: string | null;
  coordinator_name: string;
  coordinator_phone: string;
  coordinator_line_id: string | null;
  meeting_type: MeetingType;
  attendees_count: number;
  staff_count: number;
  table_layout: TableLayout;
  vvip_seats: number;
  vip_seats: number;
  equipment_needed?: string | null;
  starts_at: number;
  ends_at: number;
  status: BookingStatus;
  total_price_thb: number;
  room_fee_thb?: number;
  deposit_thb?: number;
  booking_group_id?: string | null; // = id of the day-1 row for multi-day bookings
  day_index?: number;
  days_total?: number;
  organization_name?: string | null;
  coordinator_email?: string | null;
  invoice_requested?: number;
  invoice_name?: string | null;
  invoice_address?: string | null;
  invoice_tax_id?: string | null;
  invoice_branch?: string | null;
  setup_starts_at?: number | null;
  extra_details?: string | null; // JSON BookingExtraDetails
  terms_accepted_at?: number | null;
  terms_version?: string | null;
  payment_token?: string | null;
  payment_status?: PaymentStatus;
  payment_slip_file_id?: string | null;
  payment_slip_url?: string | null;
  payment_slip_uploaded_at?: number | null;
  payment_note?: string | null;
  payment_verified_at?: number | null;
  payment_verified_by?: string | null;
  payment_method?: PaymentMethod | null;
  created_at: number;
  updated_at: number;
}

export const MAX_BOOKING_DAYS = 30;

/** Multi-day rows are stored as `${code}`, `${code}-D2`, ...; show the shared base code. */
export function baseBookingCode(code: string): string {
  // Only after the 4-character random part: that part can itself read like a day suffix (BK-202612-D234)
  return code.replace(/^(BK-\d{6}-[A-Z0-9]{4})-D\d+$/i, "$1");
}

/** Allow post-login redirect only to `/admin` or `/admin?...` (blocks open redirects). */
export function safeAdminNext(raw: string | null | undefined): string {
  if (!raw || raw.startsWith("//") || /[\\\r\n]/.test(raw)) return "/admin";
  return raw === "/admin" || raw.startsWith("/admin?") ? raw : "/admin";
}

export interface PublicCalendarEvent {
  id: string;
  booking_code: string;
  room_id: string;
  room_name: string;
  activity_name: string;
  starts_at: number;
  ends_at: number;
  status: BookingStatus;
  day_index?: number;
  days_total?: number;
}

export type AdminRole = 'superadmin' | 'admin' | 'staff';

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  createdAt?: number;
}
