// Bổ sung kiểu cho các biến secret (.dev.vars / wrangler secret put)
// giữ đồng bộ với file worker-configuration.d.ts do `wrangler types` sinh ra.
interface Env {
  SMARTTHINGS_PAT?: string;
  WORKER_SECRET?: string;
}
