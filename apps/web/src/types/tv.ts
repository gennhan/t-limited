export interface HouseholdConfig {
  id: string;
  pairing_code: string;
  family_name: string;
  pin_code: string;
  daily_limit_minutes: number;
  soft_warn_interval_minutes: number;
  school_name: string;
  class_name: string;
  duty_note: string;
  smartthings_device_id: string;
  smartthings_pat?: string;
  current_video_title: string;
  last_active_at: string | null;
  media_server_url?: string;
  media_server_token?: string;
  library_only_mode?: boolean;
  quiet_hours_enabled?: boolean;
  quiet_start_time?: string;
  quiet_end_time?: string;
  quiet_label?: string;
}

export type CategoryName = string;

export interface WhitelistChannelRow {
  id: string;
  household_id: string;
  channel_id: string;
  channel_handle: string | null;
  title: string;
  avatar_url: string | null;
  category: string;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface WhitelistChannel {
  id: string;
  channel_id: string;
  channel_handle: string | null;
  title: string;
  shortName: string;
  category: string;
  avatar_url: string | null;
  is_active: boolean;
  sort_order: number;
  accentFrom: string;
  accentTo: string;
  badgeText: string;
  description: string;
}

export interface VideoItem {
  id: string; // YouTube videoId
  channelId: string; // YouTube channel_id (UC...) hoặc mock channel id
  channelTitle: string;
  category: string;
  title: string;
  durationLabel: string;
  publishedLabel: string;
  publishedAt?: string;
  thumbnailUrl: string;
}

export interface TimetableDay {
  /** 2 = Thứ Hai ... 7 = Thứ Bảy (khớp schema Supabase timetables) */
  dayOfWeek: 2 | 3 | 4 | 5 | 6 | 7;
  dayLabel: string;
  shortLabel: string;
  morningSubjects: string[];
  afternoonSubjects: string[];
}

export interface TimetableRow {
  id?: string;
  household_id: string;
  day_of_week: number;
  morning_subjects: string[];
  afternoon_subjects: string[];
  updated_at?: string;
}

export interface DailyUsageRow {
  id?: string;
  household_id: string;
  usage_date: string;
  watched_seconds: number;
  bonus_minutes: number;
  updated_at?: string;
}

export interface DailyUsageStorage {
  usageDate: string; // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  watchedSeconds: number;
  bonusMinutes: number;
}

export type TvCommandType =
  | 'message'
  | 'lock_now'
  | 'unlock'
  | 'add_bonus'
  | 'power_off'
  | 'refresh_feed';

export interface TvCommandRow {
  id: string;
  household_id: string;
  command_type: TvCommandType;
  payload: Record<string, unknown>;
  created_at: string;
  acknowledged_at: string | null;
}

export interface LibraryEpisode {
  id: string;
  title: string;
  fileName: string;
  relativePath: string;
  streamUrl: string;
  thumbUrl: string;
  subtitleUrl?: string | null;
}

export interface LibrarySeries {
  id: string;
  levelName: string;
  name: string;
  relativePath: string;
  episodeCount: number;
  coverUrl: string;
  episodes: LibraryEpisode[];
}

export interface LibraryLevel {
  id: string;
  name: string;
  relativePath: string;
  seriesCount: number;
  series: LibrarySeries[];
}

export interface LibraryResponse {
  mediaRoot: string;
  levelsCount: number;
  totalSeries: number;
  totalEpisodes: number;
  levels: LibraryLevel[];
}

export interface MediaServerHealthResponse {
  ok: boolean;
  mediaRoot: string;
  levelsCount: number;
  tvConfigured: boolean;
  role?: 'admin' | 'viewer' | 'none' | 'public';
}

export type TvView = 'home' | 'player' | 'timetable' | 'library' | 'local-player';
export type SoftWarnReason = 'interval' | 'final5' | 'dev';
export type HardLockReason = 'limit' | 'remote' | 'quiet' | 'dev';
