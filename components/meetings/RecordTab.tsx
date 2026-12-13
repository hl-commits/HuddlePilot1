'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Mic,
  Monitor,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { useHuddleStore } from '@/lib/store';
import {
  runMeetingProcessingPipeline,
  startMeetingRecording,
  stopMeetingRecording,
} from '@/lib/recording-controller';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Waveform } from './Waveform';

const SAMPLE_OPTIONS = [
  'Backend & UI Sprint Alignment (English)',
  'Sprint Kickoff & API Alignment',
  'Kannada-English Standup (Mixed)',
  'Hindi HR Sync (Mixed)',
];

const PIPELINE_STEPS = [
  'Transcribing',
  'Identifying speakers',
  'Extracting tasks',
];

export function RecordTab({
  onMeetingCreated,
}: {
  onMeetingCreated: (meetingId: string) => void;
}) {
  const addToast = useHuddleStore((s) => s.addToast);
  const recorder = useHuddleStore((s) => s.meetingRecorder);
  const setMeetingRecorder = useHuddleStore((s) => s.setMeetingRecorder);

  const [consent, setConsent] = useState(true);
  const [consentError, setConsentError] = useState(false);
  const [sampleName, setSampleName] = useState(SAMPLE_OPTIONS[0]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const mode = recorder.mode;
  const title = recorder.title;
  const language = recorder.language;
  const recording = recorder.status === 'recording';
  const starting = recorder.status === 'starting';
  const seconds = recorder.seconds;
  const pipelineStep = recorder.pipelineStep;

  useEffect(() => {
    setMeetingRecorder({ onMeetingCreated });
  }, [onMeetingCreated, setMeetingRecorder]);

  const handleStartRecording = async () => {
    if (!consent) {
      setConsentError(true);
      addToast({
        title: 'Please confirm participant consent first.',
        variant: 'warning',
      });
      return;
    }
    setConsentError(false);
    await startMeetingRecording({
      mode,
      title: title.trim() || 'New Meeting',
      language,
      onMeetingCreated,
    });
  };

  const handleStopRecording = async () => {
    await stopMeetingRecording();
  };

  const handleUploadClick = () => {
    if (!consent) {
      setConsentError(true);
      addToast({
        title: 'Please confirm participant consent first.',
        variant: 'warning',
      });
      return;
    }
    setConsentError(false);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
    await runMeetingProcessingPipeline({
      title: title === 'New Meeting' ? cleanTitle : title,
      mode,
      language,
      file,
      filename: file.name,
      onMeetingCreated,
    });
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <Card className="p-6 md:p-7 space-y-6">
      {/* Card Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-[18px] font-medium text-[#0F172A]">
            Capture a meeting
          </h2>
          <p className="text-[14px] text-[#64748B] mt-0.5">
            Record or upload audio. HuddlePilot transcribes it, identifies speakers, and extracts tasks.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[13px] font-medium border ${
              recording
                ? 'bg-red-50 border-red-200 text-[#C81E1E]'
                : 'bg-slate-50 border-[#E2E8F0] text-[#475569]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                recording ? 'bg-[#EF4444] animate-pulse' : 'bg-[#94A3B8]'
              }`}
            />
            {recording ? 'Recording' : 'Ready'}
          </span>

          <span className="font-mono font-bold text-[18px] text-[#0F172A] tabular-nums">
            {mm}:{ss}
          </span>
        </div>
      </div>

      {/* Recording Mode */}
      <div className="space-y-2.5">
        <label className="block text-[14px] font-medium text-[#0F172A]">
          Meeting Recording Mode
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setMeetingRecorder({ mode: 'offline' })}
            disabled={recording || starting || pipelineStep !== null}
            className={`text-left p-4 rounded-xl transition-colors cursor-pointer flex items-start gap-3.5 ${
              mode === 'offline'
                ? 'border-2 border-[#0B65C2] bg-[#EFF6FF]'
                : 'border border-[#E2E8F0] bg-white hover:bg-slate-50'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                mode === 'offline'
                  ? 'bg-[#0B65C2] text-white'
                  : 'bg-[#F1F5F9] text-[#475569]'
              }`}
            >
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-[#0F172A]">
                Offline Meeting – Microphone
              </div>
              <div className="text-[13px] text-[#64748B] mt-0.5 leading-snug">
                In-person or room conversation captured via laptop microphone.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMeetingRecorder({ mode: 'online' })}
            disabled={recording || starting || pipelineStep !== null}
            className={`text-left p-4 rounded-xl transition-colors cursor-pointer flex items-start gap-3.5 ${
              mode === 'online'
                ? 'border-2 border-[#0B65C2] bg-[#EFF6FF]'
                : 'border border-[#E2E8F0] bg-white hover:bg-slate-50'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                mode === 'online'
                  ? 'bg-[#0B65C2] text-white'
                  : 'bg-[#F1F5F9] text-[#475569]'
              }`}
            >
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-[#0F172A]">
                Online Meeting – System, Window &amp; Tab Audio
              </div>
              <div className="text-[13px] text-[#64748B] mt-0.5 leading-snug">
                Record Zoom, Microsoft Teams, Google Meet, or any browser tab / desktop window via system audio + microphone.
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Title & Language */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_280px] gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="meeting-title-input"
            className="block text-[14px] font-medium text-[#0F172A]"
          >
            Meeting Title
          </label>
          <input
            id="meeting-title-input"
            type="text"
            value={title}
            onChange={(e) => setMeetingRecorder({ title: e.target.value })}
            className="w-full h-10 px-3.5 rounded-lg border border-[#E2E8F0] text-[15px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0B65C2]"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="meeting-lang-select"
            className="block text-[14px] font-medium text-[#0F172A]"
          >
            Meeting Language
          </label>
          <select
            id="meeting-lang-select"
            value={language}
            onChange={(e) => setMeetingRecorder({ language: e.target.value })}
            className="w-full h-10 px-3.5 rounded-lg border border-[#E2E8F0] bg-white text-[15px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0B65C2]"
          >
            <option>Auto / Mixed Multilingual</option>
            <option>English</option>
            <option>Kannada</option>
            <option>Hindi</option>
            <option>Tamil</option>
            <option>Telugu</option>
          </select>
        </div>
      </div>

      {/* Consent Box */}
      <div
        className={`rounded-lg border p-4 flex items-start gap-3 ${
          consentError
            ? 'bg-red-50/70 border-red-300'
            : 'bg-[#F8FAFC] border-[#E2E8F0]'
        }`}
      >
        <input
          id="consent-checkbox"
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            if (e.target.checked) setConsentError(false);
          }}
          className="mt-1 w-4 h-4 accent-[#0B65C2] rounded cursor-pointer"
        />
        <label htmlFor="consent-checkbox" className="cursor-pointer flex-1">
          <div className="flex items-center gap-1.5 text-[14px] font-semibold text-[#0F172A]">
            <ShieldCheck className="w-4 h-4 text-[#0B65C2]" />
            <span>Participant Consent Confirmed</span>
          </div>
          <p className="text-[13px] text-[#64748B] mt-0.5">
            All meeting participants have been informed and agreed to audio recording and AI task extraction.
          </p>
          {consentError && (
            <p className="text-[13px] text-[#C81E1E] font-medium mt-1">
              Please confirm participant consent first.
            </p>
          )}
        </label>
      </div>

      {/* Live Waveform while recording */}
      {recording && <Waveform active={recording} />}

      {/* 3-step pipeline progress */}
      {pipelineStep !== null && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg p-4 flex flex-wrap items-center gap-6">
          {PIPELINE_STEPS.map((stepLabel, idx) => {
            const done = idx < pipelineStep;
            const current = idx === pipelineStep;
            return (
              <div key={stepLabel} className="flex items-center gap-2 text-[14px]">
                {done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#047857]" />
                ) : current ? (
                  <Loader2 className="w-4 h-4 text-[#0B65C2] animate-spin" />
                ) : (
                  <span className="w-4 h-4 rounded-full border border-[#CBD5E1]" />
                )}
                <span
                  className={
                    current
                      ? 'font-semibold text-[#0B65C2]'
                      : done
                      ? 'font-medium text-[#047857]'
                      : 'text-[#64748B]'
                  }
                >
                  {stepLabel}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-3">
        {!recording ? (
          <Button
            variant="primary"
            onClick={handleStartRecording}
            disabled={starting || pipelineStep !== null}
          >
            {starting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
            <span>{starting ? 'Starting…' : 'Start Recording'}</span>
          </Button>
        ) : (
          <Button variant="danger" onClick={handleStopRecording}>
            <Square className="w-4 h-4 fill-current" />
            <span>Stop Recording</span>
          </Button>
        )}

        <Button
          variant="outline"
          onClick={handleUploadClick}
          disabled={recording || pipelineStep !== null}
        >
          <Upload className="w-4 h-4" />
          <span>Upload Audio</span>
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {/* Divider + Demo Sample Mode */}
      <div className="border-t border-[#E2E8F0] pt-5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 text-[14px]">
          <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0" />
          <span className="font-semibold text-[#0F172A]">Demo Sample Mode</span>
          <span className="text-[#64748B]">(no mic or paid API key required):</span>
        </div>

        <select
          aria-label="Demo Sample Meeting"
          value={sampleName}
          onChange={(e) => setSampleName(e.target.value)}
          disabled={recording || pipelineStep !== null}
          className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-white text-[14px] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0B65C2]"
        >
          {SAMPLE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <Button
          variant="outline"
          size="sm"
          className="border-[#0B65C2] text-[#0B65C2] hover:bg-[#EFF6FF] h-9 px-3.5"
          disabled={recording || starting || pipelineStep !== null}
          onClick={() =>
            runMeetingProcessingPipeline({
              title: sampleName,
              mode,
              language,
              sampleName,
              onMeetingCreated,
            })
          }
        >
          Run Sample Meeting
        </Button>
      </div>
    </Card>
  );
}
