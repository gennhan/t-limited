import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Moon,
  Plus,
  Power,
  Save,
  ShieldCheck,
  Sun,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { EMPTY_TIMETABLE_TEMPLATE } from '../../data/mockData';
import {
  checkMediaServerHealthApi,
  normalizeMediaServerUrl,
  triggerLanTvPowerOffApi,
} from '../../lib/mediaApi';
import {
  HouseholdNotFoundError,
  updateHousehold,
  upsertTimetables,
} from '../../lib/supabase';
import type { HouseholdConfig, TimetableDay } from '../../types/tv';

interface SettingsTabProps {
  household: HouseholdConfig;
  timetable: TimetableDay[];
  isDemoMode?: boolean;
  onHouseholdUpdated: (household: HouseholdConfig) => void;
  onTimetableUpdated: (timetable: TimetableDay[]) => void;
  onNotify: (message: string, isError?: boolean) => void;
  onSessionInvalidated?: () => void;
}

const DAILY_LIMIT_PRESETS = [30, 45, 60, 90, 120];
const WARN_INTERVAL_PRESETS = [15, 20, 30, 45];
const QUIET_PRESETS = [
  {
    name: 'Ngủ tối (21:30–06:30)',
    start: '21:30',
    end: '06:30',
    label: 'Đến giờ đi ngủ rồi!',
  },
  {
    name: 'Học tối (19:30–20:30)',
    start: '19:30',
    end: '20:30',
    label: 'Đến giờ học bài buổi tối rồi!',
  },
  {
    name: 'Nghỉ trưa (12:30–14:00)',
    start: '12:30',
    end: '14:00',
    label: 'Đến giờ nghỉ trưa rồi!',
  },
];

export function SettingsTab({
  household,
  timetable,
  isDemoMode = false,
  onHouseholdUpdated,
  onTimetableUpdated,
  onNotify,
  onSessionInvalidated,
}: SettingsTabProps) {
  // Form 0: Thư viện Video nội bộ & Điều khiển LAN
  const [mediaServerUrl, setMediaServerUrl] = useState(
    household.media_server_url || '',
  );
  const [mediaServerToken, setMediaServerToken] = useState(
    household.media_server_token || '',
  );
  const [showMediaToken, setShowMediaToken] = useState(false);
  const [libraryOnlyMode, setLibraryOnlyMode] = useState(
    Boolean(household.library_only_mode),
  );
  const [savingLibrary, setSavingLibrary] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthBanner, setHealthBanner] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [testingLanPower, setTestingLanPower] = useState(false);
  const [confirmLanPower, setConfirmLanPower] = useState(false);

  // Form 0.5: Khung giờ cấm xem tự động (Giờ học / Giờ đi ngủ)
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(
    Boolean(household.quiet_hours_enabled),
  );
  const [quietStartTime, setQuietStartTime] = useState(
    household.quiet_start_time || '21:30',
  );
  const [quietEndTime, setQuietEndTime] = useState(
    household.quiet_end_time || '06:30',
  );
  const [quietLabel, setQuietLabel] = useState(
    household.quiet_label || 'Đến giờ đi ngủ rồi!',
  );
  const [savingQuiet, setSavingQuiet] = useState(false);

  // Form 1: Cài đặt chung & Bảo mật
  const [familyName, setFamilyName] = useState(household.family_name);
  const [dailyLimit, setDailyLimit] = useState(household.daily_limit_minutes);
  const [softWarnInterval, setSoftWarnInterval] = useState(
    household.soft_warn_interval_minutes,
  );
  const [pinCode, setPinCode] = useState(household.pin_code);
  const [smartThingsDeviceId, setSmartThingsDeviceId] = useState(
    household.smartthings_device_id || '',
  );
  const [smartThingsPat, setSmartThingsPat] = useState(
    household.smartthings_pat || '',
  );
  const [showSmartThingsPat, setShowSmartThingsPat] = useState(false);
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Form 2: Thông tin lớp & Thời khóa biểu Thứ 2 – Thứ 7
  const [schoolName, setSchoolName] = useState(household.school_name || '');
  const [className, setClassName] = useState(household.class_name || '');
  const [dutyNote, setDutyNote] = useState(household.duty_note || '');
  const [draftDays, setDraftDays] = useState<TimetableDay[]>(() =>
    timetable.length === 6 ? timetable : EMPTY_TIMETABLE_TEMPLATE,
  );
  const [activeDay, setActiveDay] = useState<2 | 3 | 4 | 5 | 6 | 7>(2);
  const [morningInput, setMorningInput] = useState('');
  const [afternoonInput, setAfternoonInput] = useState('');
  const [savingTimetable, setSavingTimetable] = useState(false);

  // Đồng bộ từng nhóm cấu hình độc lập theo đúng cột dữ liệu — tuyệt đối KHÔNG ghi đè form đang nhập khi có heartbeat `last_active_at` hoặc `current_video_title`
  useEffect(() => {
    setMediaServerUrl(household.media_server_url || '');
    setMediaServerToken(household.media_server_token || '');
    setLibraryOnlyMode(Boolean(household.library_only_mode));
  }, [
    household.id,
    household.media_server_url,
    household.media_server_token,
    household.library_only_mode,
  ]);

  useEffect(() => {
    setQuietHoursEnabled(Boolean(household.quiet_hours_enabled));
    setQuietStartTime(household.quiet_start_time || '21:30');
    setQuietEndTime(household.quiet_end_time || '06:30');
    setQuietLabel(household.quiet_label || 'Đến giờ đi ngủ rồi!');
  }, [
    household.id,
    household.quiet_hours_enabled,
    household.quiet_start_time,
    household.quiet_end_time,
    household.quiet_label,
  ]);

  useEffect(() => {
    setFamilyName(household.family_name);
    setDailyLimit(household.daily_limit_minutes);
    setSoftWarnInterval(household.soft_warn_interval_minutes);
    setPinCode(household.pin_code);
    setSmartThingsDeviceId(household.smartthings_device_id || '');
    setSmartThingsPat(household.smartthings_pat || '');
  }, [
    household.id,
    household.family_name,
    household.daily_limit_minutes,
    household.soft_warn_interval_minutes,
    household.pin_code,
    household.smartthings_device_id,
    household.smartthings_pat,
  ]);

  useEffect(() => {
    setSchoolName(household.school_name || '');
    setClassName(household.class_name || '');
    setDutyNote(household.duty_note || '');
  }, [
    household.id,
    household.school_name,
    household.class_name,
    household.duty_note,
  ]);

  useEffect(() => {
    if (timetable.length === 6) {
      setDraftDays(timetable);
    }
  }, [timetable]);

  const currentDay =
    draftDays.find((d) => d.dayOfWeek === activeDay) ?? draftDays[0];

  const handleSaveMediaConfig = async (event: FormEvent) => {
    event.preventDefault();
    const normalizedUrl = normalizeMediaServerUrl(mediaServerUrl);
    const trimmedToken = mediaServerToken.trim();
    if (normalizedUrl !== mediaServerUrl) {
      setMediaServerUrl(normalizedUrl);
    }

    if (isDemoMode) {
      onHouseholdUpdated({
        ...household,
        media_server_url: normalizedUrl,
        media_server_token: trimmedToken,
        library_only_mode: libraryOnlyMode,
      });
      setHealthBanner({
        ok: true,
        text: '[Demo] Đã lưu cấu hình Thư viện & LAN!',
      });
      onNotify('[Demo] Đã lưu cấu hình Thư viện & LAN!');
      return;
    }
    setSavingLibrary(true);
    try {
      const updated = await updateHousehold(household.id, {
        media_server_url: normalizedUrl,
        media_server_token: trimmedToken,
        library_only_mode: libraryOnlyMode,
      });
      onHouseholdUpdated(updated);
      const okMsg = libraryOnlyMode
        ? 'Đã lưu cấu hình! TV đang bật chế độ CHỈ THƯ VIỆN (ẩn hoàn toàn YouTube).'
        : 'Đã lưu cấu hình Thư viện Video nội bộ & Điều khiển LAN!';
      setHealthBanner({ ok: true, text: okMsg });
      onNotify(okMsg);
    } catch (error) {
      const errMsg =
        error instanceof Error
          ? error.message
          : 'Không lưu được cấu hình Media Server (kiểm tra đã chạy migration 002).';
      setHealthBanner({ ok: false, text: errMsg });
      onNotify(errMsg, true);
      if (error instanceof HouseholdNotFoundError) {
        onSessionInvalidated?.();
      }
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleCheckHealth = async () => {
    if (!mediaServerUrl.trim()) {
      onNotify('Vui lòng nhập Media Server URL trước khi kiểm tra.', true);
      return;
    }
    setCheckingHealth(true);
    setHealthBanner(null);
    try {
      const res = await checkMediaServerHealthApi(
        mediaServerUrl,
        mediaServerToken,
      );
      const roleLabel =
        res.role === 'admin'
          ? 'Quyền Admin (Xem + Điều khiển TV LAN)'
          : res.role === 'viewer'
            ? 'Quyền Viewer (Chỉ xem Little Fox — an toàn cho nhà anh em)'
            : res.tvConfigured
              ? 'TV LAN: Đã cấu hình IP TV'
              : 'TV LAN: Chưa điền SAMSUNG_TV_IP';
      const summary = `Kết nối thành công! Phát hiện ${res.levelsCount} Level • ${roleLabel}`;
      setHealthBanner({ ok: true, text: summary });
      onNotify('Kết nối Ubuntu Media Server thành công!');
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Không thể kết nối tới Media Server.';
      setHealthBanner({ ok: false, text: `Lỗi kết nối: ${msg}` });
      onNotify(msg, true);
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleTestLanPowerOff = async () => {
    if (!mediaServerUrl.trim()) {
      onNotify('Vui lòng nhập Media Server URL trước.', true);
      return;
    }
    if (!confirmLanPower) {
      setConfirmLanPower(true);
      window.setTimeout(() => setConfirmLanPower(false), 5000);
      return;
    }

    setConfirmLanPower(false);
    setTestingLanPower(true);
    try {
      const res = await triggerLanTvPowerOffApi(
        mediaServerUrl,
        mediaServerToken,
      );
      onNotify(
        res.message || 'Đã gửi lệnh tắt nguồn (KEY_POWER) tới TV qua mạng LAN!',
      );
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Gửi lệnh tắt TV qua LAN thất bại.',
        true,
      );
    } finally {
      setTestingLanPower(false);
    }
  };

  const handleSaveQuietHours = async (event: FormEvent) => {
    event.preventDefault();
    if (isDemoMode) {
      onHouseholdUpdated({
        ...household,
        quiet_hours_enabled: quietHoursEnabled,
        quiet_start_time: quietStartTime,
        quiet_end_time: quietEndTime,
        quiet_label: quietLabel.trim() || 'Đến giờ nghỉ ngơi rồi!',
      });
      onNotify('[Demo] Đã lưu Khung giờ cấm xem tự động!');
      return;
    }

    setSavingQuiet(true);
    try {
      const updated = await updateHousehold(household.id, {
        quiet_hours_enabled: quietHoursEnabled,
        quiet_start_time: quietStartTime,
        quiet_end_time: quietEndTime,
        quiet_label: quietLabel.trim() || 'Đến giờ nghỉ ngơi rồi!',
      });
      onHouseholdUpdated(updated);
      onNotify(
        quietHoursEnabled
          ? `Đã bật khóa tự động từ ${quietStartTime} đến ${quietEndTime}!`
          : 'Đã tắt khung giờ cấm xem tự động.',
      );
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Lưu khung giờ thất bại (kiểm tra đã chạy migration 004_quiet_hours.sql).',
        true,
      );
      if (error instanceof HouseholdNotFoundError) {
        onSessionInvalidated?.();
      }
    } finally {
      setSavingQuiet(false);
    }
  };

  const handleSaveGeneral = async (event: FormEvent) => {
    event.preventDefault();
    const cleanPin = pinCode.replace(/\D/g, '');
    if (cleanPin.length !== 4) {
      onNotify('Mã PIN phụ huynh phải gồm đúng 4 chữ số.', true);
      return;
    }

    const safeLimit = Math.max(1, Math.min(600, Math.floor(dailyLimit) || 60));
    const safeWarn = Math.max(
      1,
      Math.min(180, Math.floor(softWarnInterval) || 30),
    );

    if (isDemoMode) {
      onHouseholdUpdated({
        ...household,
        family_name: familyName.trim() || 'Nhà của bé',
        daily_limit_minutes: safeLimit,
        soft_warn_interval_minutes: safeWarn,
        pin_code: cleanPin,
        smartthings_device_id: smartThingsDeviceId.trim(),
        smartthings_pat: smartThingsPat.trim(),
      });
      onNotify('[Demo] Đã lưu cài đặt thời gian & bảo mật!');
      return;
    }

    setSavingGeneral(true);
    try {
      const updated = await updateHousehold(household.id, {
        family_name: familyName.trim() || 'Nhà của bé',
        daily_limit_minutes: safeLimit,
        soft_warn_interval_minutes: safeWarn,
        pin_code: cleanPin,
        smartthings_device_id: smartThingsDeviceId.trim(),
        smartthings_pat: smartThingsPat.trim(),
      });
      onHouseholdUpdated(updated);
      onNotify('Đã lưu cài đặt thời gian & bảo mật lên TV!');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Lưu cài đặt thất bại.',
        true,
      );
      if (error instanceof HouseholdNotFoundError) {
        onSessionInvalidated?.();
      }
    } finally {
      setSavingGeneral(false);
    }
  };

  const addSubjectToCurrentDay = (session: 'morning' | 'afternoon') => {
    const raw = session === 'morning' ? morningInput : afternoonInput;
    const items = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) return;

    setDraftDays((prev) =>
      prev.map((day) => {
        if (day.dayOfWeek !== activeDay) return day;
        return session === 'morning'
          ? { ...day, morningSubjects: [...day.morningSubjects, ...items] }
          : { ...day, afternoonSubjects: [...day.afternoonSubjects, ...items] };
      }),
    );

    if (session === 'morning') setMorningInput('');
    else setAfternoonInput('');
  };

  const removeSubject = (
    dayOfWeek: number,
    session: 'morning' | 'afternoon',
    index: number,
  ) => {
    setDraftDays((prev) =>
      prev.map((day) => {
        if (day.dayOfWeek !== dayOfWeek) return day;
        return session === 'morning'
          ? {
              ...day,
              morningSubjects: day.morningSubjects.filter((_, i) => i !== index),
            }
          : {
              ...day,
              afternoonSubjects: day.afternoonSubjects.filter(
                (_, i) => i !== index,
              ),
            };
      }),
    );
  };

  const handleSaveTimetable = async (event: FormEvent) => {
    event.preventDefault();
    if (isDemoMode) {
      onHouseholdUpdated({
        ...household,
        school_name: schoolName.trim(),
        class_name: className.trim(),
        duty_note: dutyNote.trim(),
      });
      onTimetableUpdated(draftDays);
      onNotify('[Demo] Đã lưu Thời khóa biểu Thứ 2 – Thứ 7!');
      return;
    }
    setSavingTimetable(true);
    try {
      const [updatedHousehold] = await Promise.all([
        updateHousehold(household.id, {
          school_name: schoolName.trim(),
          class_name: className.trim(),
          duty_note: dutyNote.trim(),
        }),
        upsertTimetables(household.id, draftDays),
      ]);
      onHouseholdUpdated(updatedHousehold);
      onTimetableUpdated(draftDays);
      onNotify('Đã lưu Thời khóa biểu & thông tin lớp học lên TV!');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Lưu thời khóa biểu thất bại.',
        true,
      );
      if (error instanceof HouseholdNotFoundError) {
        onSessionInvalidated?.();
      }
    } finally {
      setSavingTimetable(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* PHẦN 0: THƯ VIỆN VIDEO NỘI BỘ (LITTLE FOX) & ĐIỀU KHIỂN LAN */}
      <form
        noValidate
        onSubmit={handleSaveMediaConfig}
        className="rounded-3xl bg-white border-2 border-[#bfdbfe] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-4"
      >
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-[#2563eb]" />
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Thư viện Video nội bộ &amp; Điều khiển LAN
          </h2>
        </div>

        {/* Công tắc nổi bật: Chỉ cho xem Thư viện (Ẩn hoàn toàn YouTube) */}
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 transition ${
            libraryOnlyMode
              ? 'bg-emerald-50 border-emerald-300'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="space-y-0.5 pr-2">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Chỉ cho xem Thư viện (Ẩn hoàn toàn YouTube)</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mở app trên TV Samsung sẽ vào thẳng kho Little Fox Level 2–5, ẩn
              tuyệt đối YouTube Whitelist.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={libraryOnlyMode}
            onClick={() => setLibraryOnlyMode((prev) => !prev)}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              libraryOnlyMode ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                libraryOnlyMode ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Ô nhập Media Server URL */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Media Server URL (Cloudflare Tunnel HTTPS)
          </label>
          <input
            type="url"
            value={mediaServerUrl}
            onChange={(e) => setMediaServerUrl(e.target.value)}
            placeholder="https://media.nhanai-openclaw.xyz"
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15"
          />
        </div>

        {/* Ô nhập Media Token */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Media Token (MEDIA_TOKEN trên Ubuntu Server)
          </label>
          <div className="relative">
            <input
              type={showMediaToken ? 'text' : 'password'}
              value={mediaServerToken}
              onChange={(e) => setMediaServerToken(e.target.value)}
              placeholder="Nhập chuỗi MEDIA_TOKEN bảo mật"
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 pr-12 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15"
            />
            <button
              type="button"
              onClick={() => setShowMediaToken((v) => !v)}
              aria-label={showMediaToken ? 'Ẩn token' : 'Hiện token'}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-xl p-1.5 text-slate-500 hover:bg-slate-200"
            >
              {showMediaToken ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Phản hồi kiểm tra kết nối */}
        {healthBanner && (
          <div
            className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
              healthBanner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {healthBanner.ok && (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            )}
            <span>{healthBanner.text}</span>
          </div>
        )}

        {/* Hai nút test nhanh: Kiểm tra kết nối & Test tắt TV qua LAN */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={checkingHealth || !mediaServerUrl.trim()}
            onClick={() => void handleCheckHealth()}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-sky-50 hover:bg-sky-100 border border-sky-200 disabled:opacity-50 py-3 px-3 text-xs font-extrabold text-sky-800 transition"
          >
            {checkingHealth ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wifi className="h-4 w-4 text-sky-600" />
            )}
            <span>Kiểm tra kết nối</span>
          </button>

          <button
            type="button"
            disabled={testingLanPower || !mediaServerUrl.trim()}
            onClick={() => void handleTestLanPowerOff()}
            className={`flex items-center justify-center gap-1.5 rounded-2xl border disabled:opacity-50 py-3 px-3 text-xs font-extrabold transition ${
              confirmLanPower
                ? 'bg-red-600 border-red-700 text-white'
                : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800'
            }`}
          >
            {testingLanPower ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Power
                className={`h-4 w-4 ${
                  confirmLanPower ? 'text-white' : 'text-rose-600'
                }`}
              />
            )}
            <span>
              {confirmLanPower ? 'Bấm lại để tắt TV!' : 'Test tắt TV qua LAN'}
            </span>
          </button>
        </div>

        <button
          type="submit"
          disabled={savingLibrary}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 disabled:opacity-50 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm transition"
        >
          {savingLibrary ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Save className="h-5 w-5" />
          )}
          <span>Lưu cấu hình Thư viện &amp; LAN</span>
        </button>
      </form>

      {/* PHẦN 0.5: KHUNG GIỜ CẤM XEM TỰ ĐỘNG (GIỜ NGỦ / GIỜ HỌC) */}
      <form
        onSubmit={handleSaveQuietHours}
        className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-[#ff4d8d]" />
            <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
              Khung giờ cấm xem tự động
            </h2>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={quietHoursEnabled}
            onClick={() => setQuietHoursEnabled((prev) => !prev)}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
              quietHoursEnabled ? 'bg-indigo-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                quietHoursEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Khi bật, TV sẽ tự động phủ màn hình đỏ khóa cứng trong khung giờ này
          (kể cả khi bé vẫn còn phút xem hôm nay). Hỗ trợ khung giờ qua đêm như
          21:30 → 06:30.
        </p>

        {/* Chọn nhanh khung giờ mẫu */}
        <div className="flex flex-wrap gap-2">
          {QUIET_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => {
                setQuietHoursEnabled(true);
                setQuietStartTime(preset.start);
                setQuietEndTime(preset.end);
                setQuietLabel(preset.label);
              }}
              className="min-h-[40px] rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-2 text-xs font-bold text-indigo-800 transition"
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Bắt đầu khóa (VN)
            </label>
            <input
              type="time"
              value={quietStartTime}
              onChange={(e) => setQuietStartTime(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-base font-extrabold text-slate-900 focus:border-indigo-500 focus:bg-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Mở lại lúc (VN)
            </label>
            <input
              type="time"
              value={quietEndTime}
              onChange={(e) => setQuietEndTime(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-base font-extrabold text-slate-900 focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Thông điệp hiện trên màn hình khóa TV
          </label>
          <input
            type="text"
            value={quietLabel}
            onChange={(e) => setQuietLabel(e.target.value)}
            placeholder="Ví dụ: Đến giờ đi ngủ rồi!"
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white"
          />
        </div>

        <button
          type="submit"
          disabled={savingQuiet}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 disabled:opacity-50 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm transition"
        >
          {savingQuiet ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Save className="h-5 w-5" />
          )}
          <span>Lưu khung giờ cấm xem</span>
        </button>
      </form>

      {/* PHẦN 1: CÀI ĐẶT THỜI GIAN, PIN & SMARTTHINGS */}
      <form
        noValidate
        onSubmit={handleSaveGeneral}
        className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-5"
      >
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-[#2563eb]" />
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Hạn mức thời gian &amp; Bảo mật
          </h2>
        </div>

        {/* Tên gia đình / bé */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Tên hiển thị trên TV
          </label>
          <input
            type="text"
            value={familyName}
            onChange={(e) => setFamilyName(e.target.value)}
            placeholder="Ví dụ: Gia đình Bé Thóc"
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
          />
        </div>

        {/* Hạn mức phút/ngày */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Hạn mức xem mỗi ngày (phút)
            </label>
            <span className="text-sm font-extrabold text-indigo-700">
              {dailyLimit} phút / ngày
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAILY_LIMIT_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setDailyLimit(mins)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                  dailyLimit === mins
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {mins}p
              </button>
            ))}
          </div>
          <input
            type="number"
            min={1}
            max={600}
            value={dailyLimit}
            onChange={(e) => setDailyLimit(Number(e.target.value))}
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white"
          />
        </div>

        {/* Chu kỳ nhắc màn hình xanh */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Chu kỳ nhắc nghỉ mắt (màn hình xanh)
            </label>
            <span className="text-sm font-extrabold text-sky-700">
              Mỗi {softWarnInterval} phút
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {WARN_INTERVAL_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setSoftWarnInterval(mins)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                  softWarnInterval === mins
                    ? 'bg-sky-600 border-sky-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                {mins}p
              </button>
            ))}
          </div>
        </div>

        {/* Đổi mã PIN 4 số */}
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
            <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
            <span>Mã PIN Phụ huynh (4 số)</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={pinCode}
            onChange={(e) =>
              setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4))
            }
            placeholder="1234"
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-base font-extrabold tracking-[0.25em] text-slate-900 focus:border-indigo-500 focus:bg-white"
          />
        </div>

        {/* SmartThings riêng từng hộ gia đình (tắt TV không cần Ubuntu Server) */}
        <div className="space-y-3 rounded-2xl bg-slate-50 border border-slate-200 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
            <Tv className="h-4 w-4 text-indigo-600" />
            <span>Tắt TV Samsung qua SmartThings Cloud (tùy chọn từng nhà)</span>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500">
              SmartThings Device ID
            </label>
            <input
              type="text"
              value={smartThingsDeviceId}
              onChange={(e) => setSmartThingsDeviceId(e.target.value)}
              placeholder="Ví dụ: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500">
              SmartThings Personal Access Token (PAT riêng của gia đình)
            </label>
            <div className="relative">
              <input
                type={showSmartThingsPat ? 'text' : 'password'}
                value={smartThingsPat}
                onChange={(e) => setSmartThingsPat(e.target.value)}
                placeholder="Để trống nếu dùng tắt TV LAN hoặc Android Kiosk"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setShowSmartThingsPat((v) => !v)}
                aria-label={showSmartThingsPat ? 'Ẩn PAT' : 'Hiện PAT'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                {showSmartThingsPat ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Dùng cho nhà anh em không có máy chủ Ubuntu mà vẫn muốn tắt nguồn TV
            Samsung từ xa qua Cloud (hoặc dùng Android TV Box Kiosk sẽ tự tắt TV
            qua HDMI-CEC mà không cần điền mục này).
          </p>
        </div>

        <button
          type="submit"
          disabled={savingGeneral}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 disabled:opacity-50 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm transition"
        >
          {savingGeneral ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Save className="h-5 w-5" />
          )}
          <span>Lưu cài đặt chung</span>
        </button>
      </form>

      {/* PHẦN 2: TRÌNH CHỈNH SỬA THỜI KHÓA BIỂU (THỨ 2 – THỨ 7) */}
      <form
        onSubmit={handleSaveTimetable}
        className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-5"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#ff4d8d]" />
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Thời khóa biểu &amp; Thông tin trường lớp
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Tên trường
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="Trường Tiểu học..."
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:bg-white"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Tên lớp
            </label>
            <input
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="Lớp 3A2"
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Ghi chú trực nhật &amp; nhắc việc
          </label>
          <textarea
            rows={2}
            value={dutyNote}
            onChange={(e) => setDutyNote(e.target.value)}
            placeholder="Ví dụ: Thứ 4 trực nhật bảng • Chiều Thứ 5 mang hộp màu..."
            className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:bg-white"
          />
        </div>

        {/* Thanh chọn Thứ 2 -> Thứ 7 */}
        <div className="space-y-3">
          <div className="grid grid-cols-6 gap-1.5">
            {draftDays.map((day) => {
              const selected = day.dayOfWeek === activeDay;
              const count =
                day.morningSubjects.length + day.afternoonSubjects.length;
              return (
                <button
                  key={day.dayOfWeek}
                  type="button"
                  onClick={() => setActiveDay(day.dayOfWeek)}
                  className={`flex flex-col items-center rounded-2xl py-2.5 border text-xs font-extrabold transition ${
                    selected
                      ? 'bg-gradient-to-br from-[#2563eb] to-[#ff4d8d] border-transparent text-white shadow-sm'
                      : 'bg-[#f6f8ff] border-[#dbe4ff] text-slate-700'
                  }`}
                >
                  <span>{day.shortLabel}</span>
                  <span
                    className={`text-[10px] font-semibold mt-0.5 ${
                      selected ? 'text-indigo-100' : 'text-slate-400'
                    }`}
                  >
                    {count} môn
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-4">
            <div className="text-sm font-extrabold text-slate-900">
              {currentDay.dayLabel}
            </div>

            {/* Buổi Sáng */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-700">
                <Sun className="h-4 w-4 text-amber-500" />
                <span>Buổi Sáng</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {currentDay.morningSubjects.length === 0 ? (
                  <span className="text-xs italic text-slate-400">
                    Chưa có môn buổi sáng
                  </span>
                ) : (
                  currentDay.morningSubjects.map((subj, idx) => (
                    <span
                      key={`m-${idx}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-100 text-amber-950 px-2.5 py-1 text-xs font-bold"
                    >
                      <span>{subj}</span>
                      <button
                        type="button"
                        onClick={() =>
                          removeSubject(currentDay.dayOfWeek, 'morning', idx)
                        }
                        aria-label={`Xóa môn ${subj}`}
                        className="rounded-full p-0.5 hover:bg-amber-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={morningInput}
                  onChange={(e) => setMorningInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSubjectToCurrentDay('morning');
                    }
                  }}
                  placeholder="Thêm môn sáng (VD: Toán, Tiếng Việt)"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => addSubjectToCurrentDay('morning')}
                  className="flex items-center gap-1 rounded-xl bg-amber-500 hover:bg-amber-600 px-3 py-2 text-xs font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm</span>
                </button>
              </div>
            </div>

            {/* Buổi Chiều */}
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-indigo-700">
                <Moon className="h-4 w-4 text-indigo-500" />
                <span>Buổi Chiều</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {currentDay.afternoonSubjects.length === 0 ? (
                  <span className="text-xs italic text-slate-400">
                    Chưa có môn buổi chiều
                  </span>
                ) : (
                  currentDay.afternoonSubjects.map((subj, idx) => (
                    <span
                      key={`a-${idx}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-100 text-indigo-950 px-2.5 py-1 text-xs font-bold"
                    >
                      <span>{subj}</span>
                      <button
                        type="button"
                        onClick={() =>
                          removeSubject(currentDay.dayOfWeek, 'afternoon', idx)
                        }
                        aria-label={`Xóa môn ${subj}`}
                        className="rounded-full p-0.5 hover:bg-indigo-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={afternoonInput}
                  onChange={(e) => setAfternoonInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSubjectToCurrentDay('afternoon');
                    }
                  }}
                  placeholder="Thêm môn chiều (VD: Tiếng Anh, Mỹ thuật)"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => addSubjectToCurrentDay('afternoon')}
                  className="flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-2 text-xs font-extrabold text-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingTimetable}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 disabled:opacity-50 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm transition"
        >
          {savingTimetable ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Save className="h-5 w-5" />
          )}
          <span>Lưu Thời khóa biểu</span>
        </button>
      </form>
    </div>
  );
}
