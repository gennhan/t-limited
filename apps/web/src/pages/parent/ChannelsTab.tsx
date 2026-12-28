import { useState, type FormEvent } from 'react';
import {
  Link as LinkIcon,
  Loader2,
  Plus,
  Trash2,
  Youtube,
} from 'lucide-react';
import { PRESET_CATEGORIES } from '../../data/mockData';
import { resolveYouTubeChannelApi } from '../../lib/api';
import {
  addWhitelistChannel,
  deleteWhitelistChannel,
  sendTvCommand,
  toggleWhitelistChannel,
} from '../../lib/supabase';
import type { WhitelistChannelRow } from '../../types/tv';

interface ChannelsTabProps {
  householdId: string;
  channels: WhitelistChannelRow[];
  isDemoMode?: boolean;
  onDemoChannelsChange?: (channels: WhitelistChannelRow[]) => void;
  onChannelsReload: () => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}

export function ChannelsTab({
  householdId,
  channels,
  isDemoMode = false,
  onDemoChannelsChange,
  onChannelsReload,
  onNotify,
}: ChannelsTabProps) {
  const [channelUrl, setChannelUrl] = useState('');
  const [category, setCategory] = useState<string>(PRESET_CATEGORIES[0]);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleAddChannel = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = channelUrl.trim();
    if (!trimmed) {
      onNotify('Vui lòng dán đường dẫn kênh YouTube trước khi thêm.', true);
      return;
    }

    setAdding(true);
    try {
      const resolved = await resolveYouTubeChannelApi(trimmed);

      if (isDemoMode && onDemoChannelsChange) {
        const nextRow: WhitelistChannelRow = {
          id: `demo-ch-${Date.now()}`,
          household_id: householdId,
          channel_id: resolved.channelId,
          channel_handle: resolved.handle,
          title: resolved.title,
          avatar_url: resolved.avatarUrl || null,
          category,
          is_active: true,
          sort_order: channels.length,
        };
        const withoutDup = channels.filter(
          (c) => c.channel_id !== resolved.channelId,
        );
        onDemoChannelsChange([...withoutDup, nextRow]);
        setChannelUrl('');
        onNotify(`[Demo + Worker thật] Đã tìm & thêm kênh "${resolved.title}"!`);
        return;
      }

      await addWhitelistChannel({
        household_id: householdId,
        channel_id: resolved.channelId,
        channel_handle: resolved.handle,
        title: resolved.title,
        avatar_url: resolved.avatarUrl || null,
        category,
        sort_order: channels.length,
      });

      await sendTvCommand(householdId, 'refresh_feed').catch(() => undefined);
      await onChannelsReload();
      setChannelUrl('');
      onNotify(`Đã thêm kênh "${resolved.title}" vào danh sách an toàn!`);
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Không thể lấy thông tin kênh YouTube từ Worker.',
        true,
      );
    } finally {
      setAdding(false);
    }
  };

  const handleToggle = async (channel: WhitelistChannelRow) => {
    if (isDemoMode && onDemoChannelsChange) {
      onDemoChannelsChange(
        channels.map((c) =>
          c.id === channel.id ? { ...c, is_active: !c.is_active } : c,
        ),
      );
      onNotify(
        !channel.is_active
          ? `[Demo] Đã bật kênh "${channel.title}".`
          : `[Demo] Đã tạm ẩn kênh "${channel.title}".`,
      );
      return;
    }
    setBusyId(channel.id);
    try {
      await toggleWhitelistChannel(channel.id, !channel.is_active);
      await onChannelsReload();
      onNotify(
        !channel.is_active
          ? `Đã bật hiển thị kênh "${channel.title}" trên TV.`
          : `Đã tạm ẩn kênh "${channel.title}" khỏi TV.`,
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Cập nhật kênh thất bại.',
        true,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (channel: WhitelistChannelRow) => {
    if (confirmDeleteId !== channel.id) {
      setConfirmDeleteId(channel.id);
      window.setTimeout(() => {
        setConfirmDeleteId((prev) => (prev === channel.id ? null : prev));
      }, 4000);
      return;
    }

    setConfirmDeleteId(null);
    if (isDemoMode && onDemoChannelsChange) {
      onDemoChannelsChange(channels.filter((c) => c.id !== channel.id));
      onNotify(`[Demo] Đã xóa kênh "${channel.title}".`);
      return;
    }
    setBusyId(channel.id);
    try {
      await deleteWhitelistChannel(channel.id);
      await onChannelsReload();
      onNotify(`Đã xóa kênh "${channel.title}" khỏi Whitelist.`);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Xóa kênh thất bại.',
        true,
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Form thêm kênh mới qua Worker /api/resolve-channel */}
      <form
        onSubmit={handleAddChannel}
        className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-4"
      >
        <div className="flex items-center gap-2">
          <Youtube className="h-5 w-5 text-[#ff4d8d]" />
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Thêm kênh YouTube an toàn
          </h2>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="youtube-channel-url"
            className="text-xs font-bold uppercase tracking-wide text-slate-500"
          >
            Dán đường dẫn kênh YouTube
          </label>
          <div className="relative">
            <LinkIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              id="youtube-channel-url"
              type="text"
              placeholder="https://www.youtube.com/@SuperSimpleSongs"
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 bg-slate-50 pl-10 pr-4 py-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
            />
          </div>
          <p className="text-xs text-slate-500">
            Hỗ trợ link <code className="font-mono">@handle</code>,{' '}
            <code className="font-mono">/channel/UC...</code> hoặc{' '}
            <code className="font-mono">/c/...</code>. Hệ thống tự lọc bỏ Shorts.
          </p>
        </div>

        {/* Chọn danh mục */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Phân loại danh mục trên TV
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                    selected
                      ? 'bg-gradient-to-r from-[#ff4d8d] to-[#2563eb] border-transparent text-white shadow-sm'
                      : 'bg-[#f6f8ff] border-[#dbe4ff] text-slate-700 hover:bg-[#edf2ff]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={adding || !channelUrl.trim()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#ff4d8d] hover:opacity-95 disabled:opacity-50 py-3.5 px-5 text-sm font-extrabold text-white shadow-sm transition"
        >
          {adding ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Đang trích xuất thông tin kênh...</span>
            </>
          ) : (
            <>
              <Plus className="h-5 w-5" />
              <span>Tìm & Thêm vào Whitelist</span>
            </>
          )}
        </button>
      </form>

      {/* 2. Danh sách kênh đã phê duyệt */}
      <section className="rounded-3xl bg-white border border-[#e3e8ff] p-5 shadow-[0_6px_18px_rgba(37,99,235,0.06)] space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-[#161b3d]">
            Kênh đã duyệt ({channels.length})
          </h2>
          <span className="text-xs font-semibold text-slate-500">
            Đang bật: {channels.filter((c) => c.is_active).length}
          </span>
        </div>

        {channels.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Chưa có kênh nào. Hãy dán link 1 kênh YouTube thiếu nhi/giáo dục ở
            phía trên để bắt đầu!
          </div>
        ) : (
          <ul className="space-y-3">
            {channels.map((ch) => {
              const isBusy = busyId === ch.id;
              const isConfirmingDelete = confirmDeleteId === ch.id;
              return (
                <li
                  key={ch.id}
                  className={`flex items-center gap-3 rounded-2xl border p-3.5 transition ${
                    ch.is_active
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50 border-slate-200/70 opacity-70'
                  }`}
                >
                  {ch.avatar_url ? (
                    <img
                      src={ch.avatar_url}
                      alt={ch.title}
                      className="h-12 w-12 shrink-0 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-extrabold text-indigo-700">
                      {ch.title.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      {ch.title}
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 min-w-0">
                      <span className="whitespace-nowrap shrink-0 rounded-md bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5">
                        {ch.category}
                      </span>
                      <span className="truncate min-w-0">
                        {ch.channel_handle || ch.channel_id}
                      </span>
                    </div>
                  </div>

                  {/* Nút gạt Bật / Tắt */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ch.is_active}
                    disabled={isBusy}
                    onClick={() => void handleToggle(ch)}
                    aria-label={ch.is_active ? 'Tắt kênh' : 'Bật kênh'}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                      ch.is_active
                        ? 'bg-gradient-to-r from-[#2563eb] to-[#ff4d8d]'
                        : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        ch.is_active ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>

                  {/* Nút Xóa */}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(ch)}
                    aria-label="Xóa kênh"
                    className={`shrink-0 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      isConfirmingDelete
                        ? 'bg-red-600 text-white'
                        : 'text-slate-400 hover:bg-red-50 hover:text-red-600'
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isConfirmingDelete ? (
                      <span>Xóa?</span>
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
