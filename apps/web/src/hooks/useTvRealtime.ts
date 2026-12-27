import { useEffect, useRef } from 'react';
import {
  acknowledgeTvCommand,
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

  useEffect(() => {
    const { householdId, enabled } = options;
    if (!enabled || !householdId || !isSupabaseConfigured || !supabase) {
      return;
    }

    const channel = supabase
      .channel(`kidsafe-tv-${householdId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'tv_commands',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => {
          const cmd = payload.new as TvCommandRow | undefined;
          if (!cmd?.id) return;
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
                typeof cmdPayload.text === 'string'
                  ? cmdPayload.text.trim()
                  : '';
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
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [options.householdId, options.enabled]);
}
