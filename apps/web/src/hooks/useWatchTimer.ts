import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getVietnamDateKey } from '../data/mockData';
import {
  callAddBonusMinutes,
  callIncrementWatchTime,
  isSupabaseConfigured,
  resetDailyUsageRow,
} from '../lib/supabase';
import type {
  DailyUsageStorage,
  HardLockReason,
  SoftWarnReason,
} from '../types/tv';

const STORAGE_KEY_PREFIX = 'kidsafe_tv_daily_usage_v1';
const REMOTE_LOCK_KEY_PREFIX = 'kidsafe_tv_remote_lock_v1';
const RPC_HEARTBEAT_SECONDS = 30;

function getStorageKey(householdId: string | null): string {
  return householdId ? `${STORAGE_KEY_PREFIX}_${householdId}` : STORAGE_KEY_PREFIX;
}

function getRemoteLockKey(householdId: string | null): string {
  return householdId
    ? `${REMOTE_LOCK_KEY_PREFIX}_${householdId}`
    : REMOTE_LOCK_KEY_PREFIX;
}

function readStoredRemoteLock(householdId: string | null): boolean {
  const today = getVietnamDateKey();
  try {
    return window.localStorage.getItem(getRemoteLockKey(householdId)) === today;
  } catch {
    return false;
  }
}

function writeStoredRemoteLock(
  householdId: string | null,
  locked: boolean,
): void {
  try {
    const key = getRemoteLockKey(householdId);
    if (locked) {
      window.localStorage.setItem(key, getVietnamDateKey());
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

function readStoredUsage(householdId: string | null): DailyUsageStorage {
  const today = getVietnamDateKey();
  try {
    const raw = window.localStorage.getItem(getStorageKey(householdId));
    if (!raw) {
      return { usageDate: today, watchedSeconds: 0, bonusMinutes: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<DailyUsageStorage>;
    if (parsed.usageDate !== today) {
      return { usageDate: today, watchedSeconds: 0, bonusMinutes: 0 };
    }
    return {
      usageDate: today,
      watchedSeconds:
        typeof parsed.watchedSeconds === 'number' && parsed.watchedSeconds >= 0
          ? Math.floor(parsed.watchedSeconds)
          : 0,
      bonusMinutes:
        typeof parsed.bonusMinutes === 'number' && parsed.bonusMinutes >= 0
          ? Math.floor(parsed.bonusMinutes)
          : 0,
    };
  } catch {
    return { usageDate: today, watchedSeconds: 0, bonusMinutes: 0 };
  }
}

function writeStoredUsage(
  householdId: string | null,
  usage: DailyUsageStorage,
): void {
  try {
    window.localStorage.setItem(getStorageKey(householdId), JSON.stringify(usage));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export interface UseWatchTimerOptions {
  householdId: string | null;
  dailyLimitMinutes: number;
  softWarnIntervalMinutes: number;
  /** Chỉ cộng giây khi video YouTube đang thực sự phát (state === PLAYING) */
  isVideoPlaying: boolean;
  currentVideoTitle?: string;
}

export function useWatchTimer({
  householdId,
  dailyLimitMinutes,
  softWarnIntervalMinutes,
  isVideoPlaying,
  currentVideoTitle,
}: UseWatchTimerOptions) {
  const [usage, setUsage] = useState<DailyUsageStorage>(() =>
    readStoredUsage(householdId),
  );
  const usageRef = useRef<DailyUsageStorage>(usage);
  usageRef.current = usage;

  const dailyLimitRef = useRef(dailyLimitMinutes);
  dailyLimitRef.current = dailyLimitMinutes;

  const currentVideoTitleRef = useRef(currentVideoTitle);
  currentVideoTitleRef.current = currentVideoTitle;

  const pendingDeltaRef = useRef<number>(0);
  const syncingRef = useRef<boolean>(false);

  const [softWarnOpen, setSoftWarnOpen] = useState(false);
  const [softWarnReason, setSoftWarnReason] = useState<SoftWarnReason>('interval');
  const [hardLockOpen, setHardLockOpen] = useState<boolean>(() =>
    readStoredRemoteLock(householdId),
  );
  const [hardLockReason, setHardLockReason] = useState<HardLockReason>(() =>
    readStoredRemoteLock(householdId) ? 'remote' : 'limit',
  );
  const hardLockReasonRef = useRef<HardLockReason>(hardLockReason);
  hardLockReasonRef.current = hardLockReason;

  const lastFinal5WarnLimitRef = useRef<number>(-1);

  // Tải lại cache local khi đổi householdId (kèm khôi phục Khóa đỏ từ xa nếu bé cố F5 / rút điện)
  useEffect(() => {
    const stored = readStoredUsage(householdId);
    const hasRemoteLock = readStoredRemoteLock(householdId);
    usageRef.current = stored;
    setUsage(stored);
    pendingDeltaRef.current = 0;

    const limitSec = (dailyLimitRef.current + stored.bonusMinutes) * 60;
    if (hasRemoteLock) {
      setHardLockReason('remote');
      setHardLockOpen(true);
    } else if (stored.watchedSeconds >= limitSec && limitSec > 0) {
      setHardLockReason('limit');
      setHardLockOpen(true);
    } else {
      setHardLockOpen(false);
    }
  }, [householdId]);

  const totalLimitMinutes = dailyLimitMinutes + usage.bonusMinutes;
  const totalLimitSeconds = totalLimitMinutes * 60;
  const remainingSeconds = Math.max(0, totalLimitSeconds - usage.watchedSeconds);
  const progressPercent =
    totalLimitSeconds > 0
      ? Math.min(100, Math.round((usage.watchedSeconds / totalLimitSeconds) * 100))
      : 100;
  const isLimitReached =
    totalLimitSeconds > 0 && usage.watchedSeconds >= totalLimitSeconds;

  // Đồng bộ localStorage dự phòng
  useEffect(() => {
    writeStoredUsage(householdId, usage);
  }, [householdId, usage]);

  // Kiểm tra lại trạng thái khóa nếu phụ huynh đổi hạn mức dailyLimitMinutes từ xa
  useEffect(() => {
    const limitSec = (dailyLimitMinutes + usage.bonusMinutes) * 60;
    if (limitSec <= 0) return;

    if (usage.watchedSeconds >= limitSec) {
      setSoftWarnOpen(false);
      setHardLockReason((prev) => (prev === 'remote' ? 'remote' : 'limit'));
      setHardLockOpen(true);
    } else if (hardLockOpen && hardLockReason === 'limit') {
      setHardLockOpen(false);
    }
  }, [dailyLimitMinutes, usage.bonusMinutes, usage.watchedSeconds, hardLockOpen, hardLockReason]);

  // Flush số giây tích lũy lên RPC increment_watch_time của Supabase
  const flushDeltaToSupabase = useCallback(async () => {
    if (!householdId || !isSupabaseConfigured) {
      pendingDeltaRef.current = 0;
      return;
    }
    if (syncingRef.current || pendingDeltaRef.current <= 0) return;

    const delta = pendingDeltaRef.current;
    pendingDeltaRef.current = 0;
    syncingRef.current = true;

    try {
      const row = await callIncrementWatchTime({
        householdId,
        usageDate: getVietnamDateKey(),
        deltaSeconds: delta,
        videoTitle: currentVideoTitleRef.current,
      });

      const serverDate = row.usage_date || getVietnamDateKey();
      const synced: DailyUsageStorage = {
        usageDate: serverDate,
        watchedSeconds: Math.max(
          usageRef.current.watchedSeconds,
          row.watched_seconds ?? 0,
        ),
        bonusMinutes: Math.max(0, row.bonus_minutes ?? 0),
      };
      usageRef.current = synced;
      setUsage(synced);
    } catch {
      // Khôi phục delta nếu rớt mạng tạm thời để thử gửi lại ở nhịp kế tiếp
      pendingDeltaRef.current += delta;
    } finally {
      syncingRef.current = false;
    }
  }, [householdId]);

  // Khi dừng phát video hoặc overlay bật lên -> flush ngay phần giây lẻ còn tồn
  useEffect(() => {
    if (!isVideoPlaying && pendingDeltaRef.current > 0) {
      void flushDeltaToSupabase();
    }
  }, [isVideoPlaying, flushDeltaToSupabase]);

  // Kiểm tra sang ngày mới theo múi giờ Việt Nam mỗi 30 giây
  useEffect(() => {
    const checkDateTimer = window.setInterval(() => {
      const today = getVietnamDateKey();
      if (usageRef.current.usageDate === today) return;
      const fresh: DailyUsageStorage = {
        usageDate: today,
        watchedSeconds: 0,
        bonusMinutes: 0,
      };
      usageRef.current = fresh;
      pendingDeltaRef.current = 0;
      setUsage(fresh);
      writeStoredRemoteLock(householdId, false);
      setHardLockOpen(false);
      setSoftWarnOpen(false);
      lastFinal5WarnLimitRef.current = -1;
    }, 30_000);

    return () => window.clearInterval(checkDateTimer);
  }, [householdId]);

  // Đếm từng giây khi video đang phát; cứ mỗi 30 giây gọi RPC increment_watch_time lên Supabase
  useEffect(() => {
    if (!isVideoPlaying || softWarnOpen || hardLockOpen) return;

    const intervalSec = Math.max(1, softWarnIntervalMinutes) * 60;

    const timer = window.setInterval(() => {
      const today = getVietnamDateKey();
      const prev = usageRef.current;
      const base =
        prev.usageDate === today
          ? prev
          : { usageDate: today, watchedSeconds: 0, bonusMinutes: 0 };

      const nextWatched = base.watchedSeconds + 1;
      const nextUsage: DailyUsageStorage = {
        ...base,
        watchedSeconds: nextWatched,
      };
      usageRef.current = nextUsage;
      setUsage(nextUsage);

      pendingDeltaRef.current += 1;
      if (pendingDeltaRef.current >= RPC_HEARTBEAT_SECONDS) {
        void flushDeltaToSupabase();
      }

      const limitSec = (dailyLimitRef.current + nextUsage.bonusMinutes) * 60;
      const nextRemaining = Math.max(0, limitSec - nextWatched);

      if (limitSec > 0 && nextWatched >= limitSec) {
        setSoftWarnOpen(false);
        setHardLockReason('limit');
        setHardLockOpen(true);
        void flushDeltaToSupabase();
      } else if (
        nextRemaining === 300 &&
        lastFinal5WarnLimitRef.current !== limitSec
      ) {
        lastFinal5WarnLimitRef.current = limitSec;
        setSoftWarnReason('final5');
        setSoftWarnOpen(true);
      } else if (nextWatched > 0 && nextWatched % intervalSec === 0) {
        setSoftWarnReason('interval');
        setSoftWarnOpen(true);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    isVideoPlaying,
    softWarnOpen,
    hardLockOpen,
    softWarnIntervalMinutes,
    flushDeltaToSupabase,
  ]);

  /** Đồng bộ giá trị chính xác từ server (khi mới tải trang hoặc nhận Supabase Realtime) */
  const syncUsageFromServer = useCallback(
    (usageDate: string, watchedSeconds: number, bonusMinutes: number) => {
      const today = getVietnamDateKey();
      if (usageDate !== today) return;

      const next: DailyUsageStorage = {
        usageDate: today,
        watchedSeconds: Math.max(0, Math.floor(watchedSeconds)),
        bonusMinutes: Math.max(0, Math.floor(bonusMinutes)),
      };
      usageRef.current = next;
      setUsage(next);

      const limitSec = (dailyLimitRef.current + next.bonusMinutes) * 60;
      const curReason = hardLockReasonRef.current;
      if (limitSec > 0 && next.watchedSeconds >= limitSec) {
        setSoftWarnOpen(false);
        setHardLockReason((prev) =>
          prev === 'remote' || prev === 'quiet' ? prev : 'limit',
        );
        setHardLockOpen(true);
      } else {
        // Không gỡ nhầm khóa cứng do Phụ huynh bấm Khóa (remote), Giờ cấm xem (quiet) hay Dev (F3)
        const keepNonLimitLock =
          curReason === 'remote' || curReason === 'quiet' || curReason === 'dev';
        setHardLockOpen((prev) => (prev && keepNonLimitLock ? true : false));
      }
    },
    [],
  );

  const triggerSoftWarn = useCallback(() => {
    if (hardLockOpen) return;
    setSoftWarnReason('dev');
    setSoftWarnOpen(true);
  }, [hardLockOpen]);

  const dismissSoftWarn = useCallback(() => {
    setSoftWarnOpen(false);
  }, []);

  const triggerHardLock = useCallback(
    (reason: HardLockReason = 'dev') => {
      setSoftWarnOpen(false);
      setHardLockReason(reason);
      setHardLockOpen(true);
      if (reason === 'remote') {
        writeStoredRemoteLock(householdId, true);
      }
    },
    [householdId],
  );

  const unlockHardLock = useCallback(() => {
    writeStoredRemoteLock(householdId, false);
    setHardLockOpen(false);
    setSoftWarnOpen(false);
  }, [householdId]);

  const grantBonusMinutes = useCallback(
    async (minutes: number, syncServer = true) => {
      const today = getVietnamDateKey();
      const prev = usageRef.current;
      const base =
        prev.usageDate === today
          ? prev
          : { usageDate: today, watchedSeconds: 0, bonusMinutes: 0 };

      const optimistic: DailyUsageStorage = {
        ...base,
        bonusMinutes: base.bonusMinutes + minutes,
      };
      usageRef.current = optimistic;
      setUsage(optimistic);
      writeStoredRemoteLock(householdId, false);
      setHardLockOpen(false);
      setSoftWarnOpen(false);

      if (syncServer && householdId && isSupabaseConfigured) {
        try {
          const row = await callAddBonusMinutes({
            householdId,
            usageDate: today,
            minutes,
          });
          const synced: DailyUsageStorage = {
            usageDate: today,
            watchedSeconds: Math.max(
              usageRef.current.watchedSeconds,
              row.watched_seconds ?? 0,
            ),
            bonusMinutes: Math.max(0, row.bonus_minutes ?? optimistic.bonusMinutes),
          };
          usageRef.current = synced;
          setUsage(synced);
        } catch {
          // Giữ trạng thái cục bộ để không chặn phụ huynh mở khóa TV
        }
      }
    },
    [householdId],
  );

  const resetTodayUsage = useCallback(async () => {
    const today = getVietnamDateKey();
    const fresh: DailyUsageStorage = {
      usageDate: today,
      watchedSeconds: 0,
      bonusMinutes: 0,
    };
    usageRef.current = fresh;
    pendingDeltaRef.current = 0;
    setUsage(fresh);
    lastFinal5WarnLimitRef.current = -1;
    writeStoredRemoteLock(householdId, false);
    setHardLockOpen(false);
    setSoftWarnOpen(false);

    if (householdId && isSupabaseConfigured) {
      try {
        await resetDailyUsageRow(householdId, today);
      } catch {
        // Bỏ qua lỗi mạng cục bộ
      }
    }
  }, [householdId]);

  return useMemo(
    () => ({
      usageDate: usage.usageDate,
      watchedSeconds: usage.watchedSeconds,
      dailyLimitMinutes,
      bonusMinutes: usage.bonusMinutes,
      totalLimitMinutes,
      totalLimitSeconds,
      remainingSeconds,
      progressPercent,
      isLimitReached,
      softWarnOpen,
      softWarnReason,
      hardLockOpen,
      hardLockReason,
      triggerSoftWarn,
      dismissSoftWarn,
      triggerHardLock,
      unlockHardLock,
      grantBonusMinutes,
      resetTodayUsage,
      syncUsageFromServer,
    }),
    [
      usage.usageDate,
      usage.watchedSeconds,
      dailyLimitMinutes,
      usage.bonusMinutes,
      totalLimitMinutes,
      totalLimitSeconds,
      remainingSeconds,
      progressPercent,
      isLimitReached,
      softWarnOpen,
      softWarnReason,
      hardLockOpen,
      hardLockReason,
      triggerSoftWarn,
      dismissSoftWarn,
      triggerHardLock,
      unlockHardLock,
      grantBonusMinutes,
      resetTodayUsage,
      syncUsageFromServer,
    ],
  );
}
