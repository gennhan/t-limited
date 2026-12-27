import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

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

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/tv" element={<TvShell />} />
          <Route path="/parent" element={<ParentLayout />} />
          <Route path="*" element={<Navigate to="/tv" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
