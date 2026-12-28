import { useEffect, useRef, useState } from 'react';
import {
  acknowledgeTvCommand,
  fetchHouseholdById,
  fetchPendingTvCommands,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';
import type {
  DailyUsageRow,
  HouseholdConfig,
  TvCommandRow,
} from '../types/tv';

export interface UseTvRealtimeOptions {
  householdId: string | null;
  enabled: boolean;
  onMessage: (text: string) => void;
  onLockNow: () => void;
  onUnlock: () => void;
  onAddBonus: (minutes: number) => void;
  onPowerOff: () => void;
  onRefreshFeed: () => void;
  onHouseholdUpdated: (household: HouseholdConfig) => void;
  onChannelsChanged: () => void;
  onUsageChanged: (usage: DailyUsageRow) => void;
  onTimetablesChanged: () => void;
}

export function useTvRealtime(options: UseTvRealtimeOptions): void {
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const processedCmdIdsRef = useRef<Set<string>>(new Set());
  // Tăng epoch mỗi khi mạng vừa khôi phục (`online`) để tái kết nối WebSocket Realtime ngay lập tức
  const [reconnectEpoch, setReconnectEpoch] = useState(0);

  useEffect(() => {
    if (!options.enabled || !options.householdId || !isSupabaseConfigured) {
      return;
    }

    let reconnectTimer: number | null = null;

    const handleOnline = () => {
      try {
        supabase?.realtime?.disconnect();
      } catch {
        // Bỏ qua
      }
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => {
        try {
          supabase?.realtime?.connect();
        } catch {
          // Bỏ qua
        }
        setReconnectEpoch((prev) => prev + 1);
      }, 350);
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
    };
  }, [options.householdId, options.enabled]);

  useEffect(() => {
    const { householdId, enabled } = options;
    if (!enabled || !householdId || !isSupabaseConfigured || !supabase) {
      return;
    }

    let disposed = false;

    const dispatchCommand = (cmd: TvCommandRow | undefined) => {
      if (!cmd?.id || disposed) return;
      if (processedCmdIdsRef.current.has(cmd.id)) return;
      processedCmdIdsRef.current.add(cmd.id);

      // Giữ kích thước set chống trùng ở mức gọn nhẹ
      if (processedCmdIdsRef.current.size > 100) {
        const first = processedCmdIdsRef.current.values().next().value;
        if (first) processedCmdIdsRef.current.delete(first);
      }

      void acknowledgeTvCommand(cmd.id).catch(() => undefined);

      const cbs = callbacksRef.current;
      const cmdPayload = cmd.payload ?? {};

      switch (cmd.command_type) {
        case 'message': {
          const text =
            typeof cmdPayload.text === 'string' ? cmdPayload.text.trim() : '';
          if (text) cbs.onMessage(text);
          break;
        }
        case 'lock_now':
          cbs.onLockNow();
          break;
        case 'unlock':
          cbs.onUnlock();
          break;
        case 'add_bonus': {
          const mins = Number(cmdPayload.minutes ?? 15);
          cbs.onAddBonus(Number.isFinite(mins) && mins > 0 ? mins : 15);
          break;
        }
        case 'power_off':
          cbs.onPowerOff();
          break;
        case 'refresh_feed':
          cbs.onRefreshFeed();
          break;
        default:
          break;
      }
    };

    // Kéo bù các lệnh phát sinh trong lúc Wi-Fi bị chập chờn hoặc WebSocket đang nối lại
    const catchUpPendingCommands = async () => {
      if (disposed) return;
      try {
        const sinceIso = new Date(Date.now() - 2 * 60_000).toISOString();
        const pending = await fetchPendingTvCommands(householdId, sinceIso);
        for (const cmd of pending) {
          dispatchCommand(cmd);
        }
      } catch {
        // Bỏ qua nếu đang mất mạng tạm thời
      }
    };

    // Khi vừa nối mạng trở lại (`reconnectEpoch > 0`), đồng bộ nhanh cả cấu hình hộ gia đình + lệnh còn tồn
    if (reconnectEpoch > 0) {
      void fetchHouseholdById(householdId)
        .then((latest) => {
          if (!disposed && latest) {
            callbacksRef.current.onHouseholdUpdated(latest);
          }
        })
        .catch(() => undefined);
      void catchUpPendingCommands();
    }

    const channel = supabase
      .channel(`kidsafe-tv-${householdId}-${reconnectEpoch}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'tv_commands',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => {
          dispatchCommand(payload.new as TvCommandRow | undefined);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'households',
          filter: `id=eq.${householdId}`,
        },
        (payload) => {
          const updated = payload.new as HouseholdConfig | undefined;
          if (updated?.id) {
            callbacksRef.current.onHouseholdUpdated(updated);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'whitelist_channels',
          filter: `household_id=eq.${householdId}`,
        },
        () => {
          callbacksRef.current.onChannelsChanged();
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'daily_usage',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => {
          const updated = payload.new as DailyUsageRow | undefined;
          if (updated?.usage_date) {
            callbacksRef.current.onUsageChanged(updated);
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'timetables',
          filter: `household_id=eq.${householdId}`,
        },
        () => {
          callbacksRef.current.onTimetablesChanged();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void catchUpPendingCommands();
        } else if (
          !disposed &&
          (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
        ) {
          window.setTimeout(() => {
            if (!disposed) {
              setReconnectEpoch((prev) => prev + 1);
            }
          }, 1500);
        }
      });

    // Polling dự phòng nhẹ mỗi 5 giây đề phòng tường lửa/NAT router ngắt ngầm WebSocket
    const fallbackPollId = window.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void catchUpPendingCommands();
      }
    }, 5_000);

    return () => {
      disposed = true;
      window.clearInterval(fallbackPollId);
      void supabase?.removeChannel(channel);
    };
  }, [options.householdId, options.enabled, reconnectEpoch]);
}
