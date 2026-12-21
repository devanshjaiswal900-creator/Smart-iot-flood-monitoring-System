import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useMonitoring } from '../../context/MonitoringContext';
import Sidebar from './Sidebar';
import Header from './Header';
import FloodStatusBanner from '../FloodStatusBanner';
import StorageNotices from '../StorageNotices';
import ErrorBoundary from '../ErrorBoundary';
import NotificationDetailModal from '../NotificationDetailModal';
import CloudBanner from '../cloud/CloudBanner';
import AuthGate from '../cloud/AuthGate';

export default function Layout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { ready, cloud } = useMonitoring();
  const needsSignIn = cloud.configured && cloud.mode === 'cloud' && cloud.authState === 'signed-out';
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-full">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenu={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {needsSignIn ? (
            <AuthGate />
          ) : (
            <>
          <StorageNotices />
          <CloudBanner />
          <FloodStatusBanner />
          {ready ? (
            <ErrorBoundary key={pathname}>
              <Outlet />
            </ErrorBoundary>
          ) : (
            <div className="card card-pad mx-auto mt-16 flex max-w-md items-center gap-3 text-sm text-slate-300" role="status">
              <Loader2 className="animate-spin text-sky-300" size={20} />
              Starting the simulation and waiting for the first ESP32 reading...
            </div>
          )}
            </>
          )}
        </main>
      </div>
      <NotificationDetailModal />
    </div>
  );
}
