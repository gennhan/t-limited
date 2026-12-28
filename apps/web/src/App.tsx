import {
  Component,
  lazy,
  Suspense,
  useEffect,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

const CHUNK_RELOAD_GUARD_KEY = 'kidsafe_chunk_reload_at_v1';

function tryOneTimeChunkReload(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    if (Date.now() - last > 30_000) {
      window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    // Bỏ qua nếu sessionStorage bị hạn chế
  }
  return false;
}

const TvShell = lazy(() =>
  import('./pages/tv/TvShell').then((m) => ({ default: m.TvShell })),
);
const ParentLayout = lazy(() =>
  import('./pages/parent/ParentLayout').then((m) => ({
    default: m.ParentLayout,
  })),
);

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#0b1220] text-white flex items-center justify-center text-xl font-bold">
      Đang tải KidSafe TV...
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Lỗi tải giao diện ứng dụng.',
    };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    const msg = String(error?.message || '');
    if (
      msg.includes('dynamically imported module') ||
      msg.includes('Failed to fetch') ||
      msg.includes('Loading chunk')
    ) {
      tryOneTimeChunkReload();
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b1220] text-white flex flex-col items-center justify-center gap-5 p-8 text-center">
          <div className="text-3xl font-extrabold text-yellow-300">
            KidSafe TV vừa có bản cập nhật mới
          </div>
          <p className="max-w-lg text-lg text-slate-300">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-2xl bg-yellow-400 px-8 py-4 text-xl font-extrabold text-slate-950 ring-4 ring-yellow-300 cursor-pointer"
          >
            Tải lại KidSafe TV
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  useEffect(() => {
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      tryOneTimeChunkReload();
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () =>
      window.removeEventListener('vite:preloadError', handlePreloadError);
  }, []);

  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/tv" element={<TvShell />} />
            <Route path="/parent" element={<ParentLayout />} />
            <Route path="*" element={<Navigate to="/tv" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}

export default App;
