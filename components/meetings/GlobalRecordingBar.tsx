'use client';

import React, { useEffect } from 'react';
import { Loader2, Mic, Monitor, Square, X } from 'lucide-react';
import { useHuddleStore } from '@/lib/store';
import {
  cancelMeetingRecording,
  startMeetingRecording,
  stopMeetingRecording,
} from '@/lib/recording-controller';

export function GlobalRecordingBar() {
  const recorder = useHuddleStore((s) => s.meetingRecorder);
  const setMeetingRecorder = useHuddleStore((s) => s.setMeetingRecorder);

  useEffect(() => {
    if (recorder.status !== 'recording') return;
    const id = setInterval(() => {
      const current = useHuddleStore.getState().meetingRecorder;
      if (current.status === 'recording') {
        setMeetingRecorder({ seconds: current.seconds + 1 });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [recorder.status, setMeetingRecorder]);

  if (recorder.status === 'idle') return null;

  const mm = String(Math.floor(recorder.seconds / 60)).padStart(2, '0');
  const ss = String(recorder.seconds % 60).padStart(2, '0');

  if (recorder.status === 'needs_picker') {
    return (
      <div className="fixed bottom-6 right-6 z-50 max-w-sm bg-[#0B1A33] text-white rounded-2xl shadow-2xl border border-white/15 p-4 space-y-3 animate-slide-up-fade">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0B65C2] flex items-center justify-center shrink-0">
              <Monitor className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="text-[14px] font-semibold leading-tight">
                Select Meeting Audio Source
              </div>
              <div className="text-[12px] text-slate-300 mt-0.5">
                Choose a Browser Tab (Google Meet / Teams) or Entire Screen + &ldquo;Share system audio&rdquo; (Zoom / Teams desktop).
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelMeetingRecording}
            aria-label="Cancel recording"
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              startMeetingRecording({
                mode: 'online',
                title: recorder.title,
                language: recorder.language,
              })
            }
            className="flex-1 bg-[#0B65C2] hover:bg-[#0A58A8] text-white text-[13px] font-medium py-2 px-3 rounded-lg cursor-pointer transition-colors"
          >
            Select System / Window Audio
          </button>
          <button
            type="button"
            onClick={cancelMeetingRecording}
            className="text-[13px] text-slate-300 hover:text-white px-3 py-2 rounded-lg border border-white/15 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (recorder.status === 'processing' || recorder.status === 'starting') {
    return (
      <div className="fixed bottom-6 right-6 z-50 bg-[#0B1A33] text-white rounded-full shadow-xl border border-white/15 px-4 py-2.5 flex items-center gap-2.5">
        <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
        <span className="text-[13px] font-medium">
          {recorder.status === 'starting'
            ? 'Starting meeting capture…'
            : 'Processing meeting audio…'}
        </span>
      </div>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 bg-[#0B1A33] text-white rounded-full shadow-xl border border-white/15 px-4 py-2.5 flex items-center gap-3">
      <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] animate-pulse shrink-0" />
      {recorder.mode === 'online' ? (
        <Monitor className="w-4 h-4 text-[#60A5FA] shrink-0" />
      ) : (
        <Mic className="w-4 h-4 text-[#60A5FA] shrink-0" />
      )}
      <div className="text-[13px] font-medium whitespace-nowrap">
        {recorder.mode === 'online'
          ? recorder.hasMicAudio
            ? 'Recording (System + Mic)'
            : 'Recording (System Audio)'
          : 'Recording (Mic)'}
      </div>
      <span className="text-[13px] font-mono text-slate-300 tabular-nums">
        {mm}:{ss}
      </span>
      <button
        type="button"
        onClick={() => stopMeetingRecording()}
        className="ml-1 inline-flex items-center gap-1.5 bg-[#EF4444] hover:bg-[#DC2626] text-white text-[12px] font-medium px-3 py-1 rounded-full cursor-pointer transition-colors"
      >
        <Square className="w-3 h-3 fill-current" />
        <span>Stop</span>
      </button>
    </div>
  );
}
