'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { useHuddleStore } from '@/lib/store';
import { TRY_SAYING_CHIPS } from '@/lib/mock-data';
import { evaluateAssistantCommand } from '@/lib/assistant-rules';
import {
  startMeetingRecording,
  stopMeetingRecording,
} from '@/lib/recording-controller';
import { useVoiceHotkey } from '@/hooks/useVoiceHotkey';
import { useMicLevel } from '@/hooks/useMicLevel';
import { playToneCue, speakText } from '@/hooks/useSpeech';
import { KeycapGroup } from '@/components/ui/Keycap';

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceOverlay() {
  const pathname = usePathname();
  const settings = useHuddleStore((s) => s.settings);
  const voiceOverlay = useHuddleStore((s) => s.voiceOverlay);
  const setVoiceOverlay = useHuddleStore((s) => s.setVoiceOverlay);
  const personaId = useHuddleStore((s) => s.personaId);
  const team = useHuddleStore((s) => s.team);
  const tasks = useHuddleStore((s) => s.tasks);
  const events = useHuddleStore((s) => s.events);
  const addMessage = useHuddleStore((s) => s.addMessage);
  const addEvent = useHuddleStore((s) => s.addEvent);
  const addTask = useHuddleStore((s) => s.addTask);
  const setComposerDraft = useHuddleStore((s) => s.setComposerDraft);
  const addToast = useHuddleStore((s) => s.addToast);

  const [elapsedSec, setElapsedSec] = useState(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptRef = useRef('');

  const isListening = voiceOverlay.isOpen && voiceOverlay.status === 'listening';
  const { levels, hasRealMic, permissionDenied } = useMicLevel(isListening, 7);

  useEffect(() => {
    if (permissionDenied && isListening) {
      setVoiceOverlay({
        status: 'error',
        errorMessage: 'Microphone access is blocked. Allow it in your browser settings.',
      });
    }
  }, [permissionDenied, isListening, setVoiceOverlay]);

  useEffect(() => {
    if (!isListening) {
      setElapsedSec(0);
      return;
    }
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isListening]);

  const startListening = useCallback(() => {
    transcriptRef.current = '';
    if (settings.shortcut.soundCue) {
      playToneCue('start');
    }
    setVoiceOverlay({
      isOpen: true,
      status: 'listening',
      interimText: '',
      errorMessage: undefined,
    });

    if (typeof window !== 'undefined') {
      const SR =
        (window as unknown as Record<string, new () => SpeechRecognitionInstance>)
          .webkitSpeechRecognition ||
        (window as unknown as Record<string, new () => SpeechRecognitionInstance>)
          .SpeechRecognition;
      if (SR) {
        try {
          const rec = new SR();
          rec.lang = settings.preferredLanguage || 'en-IN';
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (event) => {
            let text = '';
            for (let i = 0; i < event.results.length; i++) {
              text += event.results[i][0]?.transcript || '';
            }
            transcriptRef.current = text.trim();
            setVoiceOverlay({ interimText: text.trim() });
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        } catch {
          // Fallback to mock transcript
        }
      }
    }
  }, [settings.preferredLanguage, settings.shortcut.soundCue, setVoiceOverlay]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }

    if (settings.shortcut.soundCue) {
      playToneCue('stop');
    }

    setVoiceOverlay({ status: 'processing' });

    const captured =
      transcriptRef.current ||
      TRY_SAYING_CHIPS[Math.floor(Math.random() * TRY_SAYING_CHIPS.length)];

    const activePersona = team.find((m) => m.id === personaId) || team[0];
    const result = evaluateAssistantCommand(captured, {
      personaId,
      personaName: activePersona.name,
      tasks,
      events,
    });

    // Trigger recording immediately on keyup/click to preserve browser user-gesture activation for getDisplayMedia
    if (result.recordingCommand) {
      if (result.recordingCommand.action === 'start') {
        void startMeetingRecording({
          mode: result.recordingCommand.mode,
          title: result.recordingCommand.title,
        });
      } else {
        void stopMeetingRecording();
      }
    }

    setTimeout(() => {
      setVoiceOverlay({ isOpen: false, status: 'idle', interimText: '' });

      if (pathname === '/assistant' && !settings.shortcut.autoSend && !result.recordingCommand) {
        setComposerDraft(captured);
        addToast({
          title: 'Transcript ready in composer',
          description: 'Review and press Send when ready.',
          variant: 'info',
        });
        return;
      }

      addMessage({ role: 'user', content: captured });

      if (result.createdEvent) {
        addEvent(result.createdEvent);
      }
      if (result.createdTask) {
        addTask(result.createdTask);
      }

      addMessage({
        role: 'assistant',
        content: result.reply,
        language: result.language,
        actionCard: result.actionCard,
      });

      if (settings.enableSpokenReminders) {
        speakText(result.reply, result.language, settings.voiceVolume);
      }

      if (pathname !== '/assistant' && !result.recordingCommand) {
        const shortReply =
          result.reply.length > 90
            ? result.reply.slice(0, 87) + '…'
            : result.reply;
        addToast({
          title: `HuddlePilot: ${shortReply}`,
          variant: 'info',
          actionLabel: 'Open in Assistant',
          href: '/assistant',
        });
      }
    }, result.recordingCommand ? 150 : 600);
  }, [
    addEvent,
    addMessage,
    addTask,
    addToast,
    events,
    pathname,
    personaId,
    setComposerDraft,
    setVoiceOverlay,
    settings.enableSpokenReminders,
    settings.shortcut.autoSend,
    settings.shortcut.soundCue,
    settings.voiceVolume,
    tasks,
    team,
  ]);

  const cancelListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    setVoiceOverlay({ isOpen: false, status: 'idle', interimText: '', errorMessage: undefined });
    addToast({ title: 'Cancelled', variant: 'info' });
  }, [addToast, setVoiceOverlay]);

  useVoiceHotkey({
    shortcut: settings.shortcut,
    isListening,
    isOpen: voiceOverlay.isOpen,
    onStart: startListening,
    onStop: stopListening,
    onCancel: cancelListening,
  });

  if (!voiceOverlay.isOpen) return null;
  if (!settings.shortcut.showFloatingRecorder && voiceOverlay.status === 'listening') {
    return null;
  }

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="fixed bottom-8 left-1/2 z-50 animate-slide-up-fade flex flex-col items-center gap-2 max-w-[92vw]">
      <div className="bg-[#0B1A33] text-white rounded-full shadow-xl border border-white/15 px-5 py-3 flex items-center gap-4 min-w-[420px] max-w-full">
        {voiceOverlay.status === 'error' ? (
          <>
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span className="text-[13px] text-red-200 flex-1">
              {voiceOverlay.errorMessage}
            </span>
            <button
              type="button"
              onClick={cancelListening}
              aria-label="Close voice overlay"
              className="text-slate-300 hover:text-white p-1 rounded-full cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </>
        ) : voiceOverlay.status === 'processing' ? (
          <div className="flex items-center justify-center gap-2.5 w-full py-0.5">
            <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
            <span className="text-[14px] font-medium">Processing…</span>
          </div>
        ) : (
          <>
            <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] animate-pulse shrink-0" />
            <span className="text-[14px] font-medium whitespace-nowrap">
              HuddlePilot is listening…
            </span>

            {/* 7-bar waveform */}
            <div className="flex items-center gap-1 h-5 px-1">
              {levels.map((lvl, idx) => (
                <span
                  key={idx}
                  className={`w-1 rounded-full bg-[#60A5FA] transition-all duration-75 ${
                    !hasRealMic ? 'animate-wave-bar' : ''
                  }`}
                  style={{
                    height: hasRealMic ? `${Math.round(lvl * 18)}px` : '16px',
                    animationDelay: !hasRealMic ? `${idx * 110}ms` : undefined,
                  }}
                />
              ))}
            </div>

            <span className="text-[13px] font-mono text-slate-300 tabular-nums">
              {mm}:{ss}
            </span>

            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-300 border-l border-white/15 pl-3">
              <span>
                {settings.shortcut.mode === 'hold' ? 'Release' : 'Press'}
              </span>
              <KeycapGroup keys={settings.shortcut.keys} dark />
              <span>
                {settings.shortcut.mode === 'hold' ? 'to send' : 'again'}
              </span>
              <span className="text-slate-500 ml-1">· Esc</span>
            </div>

            <button
              type="button"
              onClick={stopListening}
              className="ml-auto text-[12px] font-medium bg-[#0B65C2] hover:bg-[#0A58A8] px-2.5 py-1 rounded-full cursor-pointer sm:hidden"
            >
              Send
            </button>
          </>
        )}
      </div>

      {voiceOverlay.interimText && voiceOverlay.status === 'listening' && (
        <div className="bg-[#0B1A33]/95 text-slate-100 text-[13px] px-4 py-1.5 rounded-full shadow-md border border-white/10 max-w-md truncate">
          {voiceOverlay.interimText}
        </div>
      )}
    </div>
  );
}
