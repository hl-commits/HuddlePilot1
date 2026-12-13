'use client';

import React, { useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { VoiceOverlay } from '@/components/voice/VoiceOverlay';
import { GlobalRecordingBar } from '@/components/meetings/GlobalRecordingBar';
import { Toaster } from '@/components/ui/Toast';
import { useHuddleStore } from '@/lib/store';
import { getAccessToken } from '@/lib/api/client';
import { HuddleWebSocketClient } from '@/lib/websocket';

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAuthenticated = useHuddleStore((s) => s.isAuthenticated);
  const hydrateFromBackend = useHuddleStore((s) => s.hydrateFromBackend);
  const refreshNotifications = useHuddleStore((s) => s.refreshNotifications);
  const addToast = useHuddleStore((s) => s.addToast);

  useEffect(() => {
    if (getAccessToken()) {
      hydrateFromBackend();
    }
  }, [hydrateFromBackend]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const ws = new HuddleWebSocketClient('/ws/notifications', (evt) => {
      if (evt.event === 'meeting.scheduled') {
        addToast({
          title: 'New meeting scheduled',
          description: String(evt.title || ''),
          variant: 'info',
        });
        hydrateFromBackend();
      } else if (evt.event !== 'NOTIFICATIONS_SUBSCRIBED') {
        refreshNotifications();
      }
    });
    ws.connect();
    return () => ws.disconnect();
  }, [isAuthenticated, addToast, hydrateFromBackend, refreshNotifications]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="md:pl-[72px] xl:pl-[248px] flex flex-col min-h-screen">
        <Header onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-6 md:px-10 pt-7 pb-10 max-w-[1600px] w-full">
          <div className="animate-page-enter">{children}</div>
        </main>
      </div>

      <VoiceOverlay />
      <GlobalRecordingBar />
      <Toaster />
    </div>
  );
}
