import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  DailyUsageRow,
  HouseholdConfig,
  TimetableDay,
  TimetableRow,
  TvCommandRow,
  TvCommandType,
  WhitelistChannelRow,
} from '../types/tv';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
// Chuẩn hóa bỏ đuôi /rest/v1 hoặc dấu / thừa để tránh lỗi /rest/v1/rest/v1 khi dùng @supabase/supabase-js
const supabaseUrl = rawSupabaseUrl
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('YOUR_PROJECT_REF') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY'),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

function requireClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong apps/web/.env.',
    );
  }
  return supabase;
}

export function generateRandomPairingCode(): string {
  const bytes = new Uint32Array(1);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
    return String(100000 + (bytes[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function createNewHousehold(): Promise<HouseholdConfig> {
  const client = requireClient();

  // Thử tối đa 5 lần để tránh hiếm gặp trùng mã 6 số
  for (let attempt = 0; attempt < 5; attempt++) {
    const pairingCode = generateRandomPairingCode();
    const { data, error } = await client
      .from('households')
      .insert({
        pairing_code: pairingCode,
        family_name: 'Nhà của bé',
        pin_code: '1234',
        daily_limit_minutes: 60,
        soft_warn_interval_minutes: 30,
      })
      .select('*')
      .single();

    if (!error && data) {
      return data as HouseholdConfig;
    }

    // Nếu lỗi trùng unique pairing_code (23505) thì thử mã khác
    if (error && error.code !== '23505') {
      throw new Error(error.message);
    }
  }

  throw new Error('Không thể tạo mã ghép đôi 6 số mới. Vui lòng thử lại.');
}

export async function fetchHouseholdById(
  householdId: string,
): Promise<HouseholdConfig | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('households')
    .select('*')
    .eq('id', householdId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as HouseholdConfig | null) ?? null;
}

export async function fetchHouseholdByPairingCode(
  pairingCode: string,
): Promise<HouseholdConfig | null> {
  const client = requireClient();
  const cleanCode = pairingCode.replace(/\D/g, '').slice(0, 6);
  const { data, error } = await client
    .from('households')
    .select('*')
    .eq('pairing_code', cleanCode)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as HouseholdConfig | null) ?? null;
}

export class HouseholdNotFoundError extends Error {
  constructor(
    message = 'Phiên TV này không còn tồn tại (mã TV cũ hoặc đã bị xóa). Vui lòng bấm "Đổi TV" để ghép đôi lại với mã 6 số đang hiện trên TV.',
  ) {
    super(message);
    this.name = 'HouseholdNotFoundError';
  }
}

export async function updateHousehold(
  householdId: string,
  patch: Partial<
    Pick<
      HouseholdConfig,
      | 'family_name'
      | 'pin_code'
      | 'daily_limit_minutes'
      | 'soft_warn_interval_minutes'
      | 'school_name'
      | 'class_name'
      | 'duty_note'
      | 'smartthings_device_id'
      | 'smartthings_pat'
      | 'current_video_title'
      | 'last_active_at'
      | 'media_server_url'
      | 'media_server_token'
      | 'library_only_mode'
      | 'quiet_hours_enabled'
      | 'quiet_start_time'
      | 'quiet_end_time'
      | 'quiet_label'
    >
  >,
): Promise<HouseholdConfig> {
  const client = requireClient();
  const { data, error } = await client
    .from('households')
    .update(patch)
    .eq('id', householdId)
    .select('*')
    .maybeSingle();

  if (error) {
    if (error.code === 'PGRST116') {
      throw new HouseholdNotFoundError();
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new HouseholdNotFoundError();
  }
  return data as HouseholdConfig;
}

export async function fetchWhitelistChannels(
  householdId: string,
  activeOnly = false,
): Promise<WhitelistChannelRow[]> {
  const client = requireClient();
  let query = client
    .from('whitelist_channels')
    .select('*')
    .eq('household_id', householdId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data as WhitelistChannelRow[] | null) ?? [];
}

export async function addWhitelistChannel(input: {
  household_id: string;
  channel_id: string;
  channel_handle: string | null;
  title: string;
  avatar_url: string | null;
  category: string;
  sort_order?: number;
}): Promise<WhitelistChannelRow> {
  const client = requireClient();
  const { data, error } = await client
    .from('whitelist_channels')
    .upsert(
      {
        household_id: input.household_id,
        channel_id: input.channel_id,
        channel_handle: input.channel_handle,
        title: input.title,
        avatar_url: input.avatar_url,
        category: input.category || 'Tổng hợp',
        is_active: true,
        sort_order: input.sort_order ?? 0,
      },
      { onConflict: 'household_id,channel_id' },
    )
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as WhitelistChannelRow;
}

export async function toggleWhitelistChannel(
  id: string,
  isActive: boolean,
): Promise<WhitelistChannelRow> {
  const client = requireClient();
  const { data, error } = await client
    .from('whitelist_channels')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as WhitelistChannelRow;
}

export async function deleteWhitelistChannel(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('whitelist_channels').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchDailyUsage(
  householdId: string,
  usageDate: string,
): Promise<DailyUsageRow | null> {
  const client = requireClient();
  const { data, error } = await client
    .from('daily_usage')
    .select('*')
    .eq('household_id', householdId)
    .eq('usage_date', usageDate)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as DailyUsageRow | null) ?? null;
}

export async function callIncrementWatchTime(params: {
  householdId: string;
  usageDate: string;
  deltaSeconds: number;
  videoTitle?: string;
}): Promise<DailyUsageRow> {
  const client = requireClient();
  const { data, error } = await client.rpc('increment_watch_time', {
    p_household_id: params.householdId,
    p_usage_date: params.usageDate,
    p_delta_seconds: Math.max(0, Math.floor(params.deltaSeconds)),
    p_video_title: params.videoTitle ?? null,
  });

  if (error) throw new Error(error.message);
  return data as DailyUsageRow;
}

export async function callAddBonusMinutes(params: {
  householdId: string;
  usageDate: string;
  minutes: number;
}): Promise<DailyUsageRow> {
  const client = requireClient();
  const { data, error } = await client.rpc('add_bonus_minutes', {
    p_household_id: params.householdId,
    p_usage_date: params.usageDate,
    p_minutes: Math.max(0, Math.floor(params.minutes)),
  });

  if (error) throw new Error(error.message);
  return data as DailyUsageRow;
}

export async function resetDailyUsageRow(
  householdId: string,
  usageDate: string,
): Promise<void> {
  const client = requireClient();
  const { error } = await client
    .from('daily_usage')
    .upsert(
      {
        household_id: householdId,
        usage_date: usageDate,
        watched_seconds: 0,
        bonus_minutes: 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'household_id,usage_date' },
    );

  if (error) throw new Error(error.message);
}

export async function fetchTimetables(
  householdId: string,
): Promise<TimetableRow[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('timetables')
    .select('*')
    .eq('household_id', householdId)
    .order('day_of_week', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as TimetableRow[] | null) ?? [];
}

export async function upsertTimetables(
  householdId: string,
  days: TimetableDay[],
): Promise<void> {
  const client = requireClient();
  const payload = days.map((day) => ({
    household_id: householdId,
    day_of_week: day.dayOfWeek,
    morning_subjects: day.morningSubjects,
    afternoon_subjects: day.afternoonSubjects,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await client
    .from('timetables')
    .upsert(payload, { onConflict: 'household_id,day_of_week' });

  if (error) throw new Error(error.message);
}

export async function sendTvCommand(
  householdId: string,
  commandType: TvCommandType,
  payload: Record<string, unknown> = {},
): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('tv_commands').insert({
    household_id: householdId,
    command_type: commandType,
    payload,
  });

  if (error) throw new Error(error.message);
}

export async function acknowledgeTvCommand(commandId: string): Promise<void> {
  const client = requireClient();
  await client
    .from('tv_commands')
    .update({ acknowledged_at: new Date().toISOString() })
    .eq('id', commandId);
}

/** Kéo bù các lệnh chưa được TV xác nhận (dùng khi TV vừa có mạng trở lại sau lúc mất Wi-Fi) */
export async function fetchPendingTvCommands(
  householdId: string,
  sinceIso: string,
): Promise<TvCommandRow[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('tv_commands')
    .select('*')
    .eq('household_id', householdId)
    .is('acknowledged_at', null)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: true })
    .limit(10);

  if (error) return [];
  return (data as TvCommandRow[] | null) ?? [];
}
