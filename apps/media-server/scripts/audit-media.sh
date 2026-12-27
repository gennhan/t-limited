#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# KidSafe TV — Script kiểm tra & chuẩn hóa video cho Samsung Q60B (Tizen 6.5)
# Yêu cầu codec chuẩn phần cứng TV: H.264 (yuv420p) + AAC + MP4 faststart
#
# Cách dùng:
#   ./scripts/audit-media.sh                 # Quét báo cáo tại /srv/kidsafe-media
#   ./scripts/audit-media.sh --fix           # Tự động chuẩn hóa các file chưa đạt
#   ./scripts/audit-media.sh /path/to/media --fix
# ==============================================================================

MEDIA_DIR="/srv/kidsafe-media"
DO_FIX=false

for arg in "$@"; do
  if [[ "$arg" == "--fix" ]]; then
    DO_FIX=true
  else
    MEDIA_DIR="$arg"
  fi
done

if ! command -v ffprobe >/dev/null 2>&1 || ! command -v ffmpeg >/dev/null 2>&1; then
  echo "[LỖI] Chưa cài ffmpeg/ffprobe. Hãy chạy: sudo apt update && sudo apt install -y ffmpeg"
  exit 1
fi

if [[ ! -d "$MEDIA_DIR" ]]; then
  echo "[LỖI] Không tìm thấy thư mục: $MEDIA_DIR"
  exit 1
fi

# Kiểm tra atom 'moov' có đứng trước 'mdat' (faststart) hay không bằng ffprobe trace
check_faststart() {
  local file="$1"
  local trace
  trace="$(ffprobe -v trace -i "$file" 2>&1 | grep -m 2 -E "type:'(moov|mdat)'" || true)"
  local first_atom
  first_atom="$(printf '%s\n' "$trace" | head -n 1)"
  if [[ "$first_atom" == *"type:'moov'"* ]]; then
    return 0
  fi
  return 1
}

TOTAL=0
OK_COUNT=0
ISSUE_COUNT=0
FIXED_COUNT=0

echo "=== Đang quét thư viện video tại: $MEDIA_DIR ==="
echo "Chế độ tự sửa (--fix): $DO_FIX"
echo ""

while IFS= read -r -d '' file; do
  TOTAL=$((TOTAL + 1))

  vcodec="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=nw=1:nk=1 "$file" 2>/dev/null | head -n 1 || echo "none")"
  pixfmt="$(ffprobe -v error -select_streams v:0 -show_entries stream=pix_fmt -of default=nw=1:nk=1 "$file" 2>/dev/null | head -n 1 || echo "unknown")"
  acodec="$(ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of default=nw=1:nk=1 "$file" 2>/dev/null | head -n 1 || echo "none")"
  ext="${file##*.}"
  ext_lower="$(printf '%s' "$ext" | tr '[:upper:]' '[:lower:]')"

  reasons=()
  need_reencode=false

  if [[ "$vcodec" != "h264" ]]; then
    reasons+=("video=$vcodec (cần h264)")
    need_reencode=true
  fi

  if [[ "$pixfmt" != "yuv420p" && "$pixfmt" != "unknown" ]]; then
    reasons+=("pix_fmt=$pixfmt (cần yuv420p)")
    need_reencode=true
  fi

  if [[ "$acodec" != "aac" && "$acodec" != "none" ]]; then
    reasons+=("audio=$acodec (cần aac)")
    need_reencode=true
  fi

  if [[ "$ext_lower" != "mp4" ]]; then
    reasons+=("container=.$ext_lower (nên là .mp4)")
  fi

  if [[ "$ext_lower" == "mp4" || "$ext_lower" == "m4v" ]]; then
    if ! check_faststart "$file"; then
      reasons+=("thiếu faststart (moov cuối file)")
    fi
  fi

  if [[ ${#reasons[@]} -eq 0 ]]; then
    OK_COUNT=$((OK_COUNT + 1))
    continue
  fi

  ISSUE_COUNT=$((ISSUE_COUNT + 1))
  echo "[CẦN CHUẨN HÓA] $file"
  echo "  -> Lý do: ${reasons[*]}"

  if [[ "$DO_FIX" == true ]]; then
    dir_name="$(dirname "$file")"
    base_no_ext="$(basename "${file%.*}")"
    target_mp4="${dir_name}/${base_no_ext}.mp4"
    tmp_out="${dir_name}/.${base_no_ext}.fixing.mp4"

    if [[ "$need_reencode" == true ]]; then
      echo "  -> Đang chuyển mã sang H.264 (yuv420p) + AAC + faststart..."
      ffmpeg -nostdin -y -v error -i "$file" \
        -c:v libx264 -preset medium -crf 21 -profile:v high -level 4.1 -pix_fmt yuv420p \
        -c:a aac -b:a 128k -ac 2 \
        -movflags +faststart \
        "$tmp_out"
    else
      echo "  -> Codec đã chuẩn H.264/AAC, đang đóng gói lại -movflags +faststart (không mất chất lượng)..."
      ffmpeg -nostdin -y -v error -i "$file" \
        -c copy \
        -movflags +faststart \
        "$tmp_out"
    fi

    mv -f "$tmp_out" "$target_mp4"
    if [[ "$file" != "$target_mp4" ]]; then
      rm -f "$file"
    fi
    FIXED_COUNT=$((FIXED_COUNT + 1))
    echo "  -> [OK] Đã chuẩn hóa: $target_mp4"
  fi
done < <(find "$MEDIA_DIR" -type f ! -path '*/.*' \( -iname '*.mp4' -o -iname '*.m4v' -o -iname '*.webm' -o -iname '*.mkv' -o -iname '*.avi' \) -print0)

echo ""
echo "================ TỔNG KẾT ================"
echo "Tổng số video đã quét : $TOTAL"
echo "Đạt chuẩn Tizen 6.5   : $OK_COUNT"
echo "Chưa đạt chuẩn        : $ISSUE_COUNT"
if [[ "$DO_FIX" == true ]]; then
  echo "Đã tự động chuẩn hóa  : $FIXED_COUNT"
elif [[ "$ISSUE_COUNT" -gt 0 ]]; then
  echo "Chạy lại kèm cờ --fix để tự động chuẩn hóa toàn bộ video lỗi."
fi
