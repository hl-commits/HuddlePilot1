'use client';

import { useHuddleStore } from './store';
import { meetingRecorder, RecordingMode } from './meeting-recorder';
import { processMeetingAudio } from './mock-api';
import {
  createMeeting,
  getMeetingSummary,
  getMeetingTranscript,
  listReviewTasks,
  recordConsent,
  uploadMeetingAudio,
} from './api/meetings';
import { mapBackendMeeting } from './api/mappers';

export async function runMeetingProcessingPipeline(opts: {
  title: string;
  mode: RecordingMode;
  language: string;
  sampleName?: string;
  file?: Blob;
  filename?: string;
  onMeetingCreated?: (meetingId: string) => void;
}) {
  const store = useHuddleStore.getState();
  store.setMeetingRecorder({ status: 'processing', pipelineStep: 0, error: null });

  if (store.isAuthenticated && store.activeTeamId) {
    try {
      const langCode = opts.language.includes('Kannada') ? 'kn-en' : 'en';
      const createdMtg = await createMeeting({
        team_id: store.activeTeamId,
        title: opts.title,
        meeting_type: opts.mode === 'online' ? 'ONLINE' : 'OFFLINE',
        source: 'MANUAL_UPLOAD',
        language: langCode,
      });
      await recordConsent(createdMtg.id, 'GRANTED');
      useHuddleStore.getState().setMeetingRecorder({ pipelineStep: 1 });

      const audioBlob =
        opts.file ||
        new Blob([new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69])], {
          type: 'audio/wav',
        });
      await uploadMeetingAudio(
        createdMtg.id,
        audioBlob,
        opts.filename || 'recording.webm',
        true
      );
      useHuddleStore.getState().setMeetingRecorder({ pipelineStep: 2 });

      const [trRes, sumRes, revTasks] = await Promise.all([
        getMeetingTranscript(createdMtg.id),
        getMeetingSummary(createdMtg.id),
        listReviewTasks(createdMtg.id),
      ]);
      const mapped = mapBackendMeeting(
        { ...createdMtg, summary: sumRes.summary, processing_status: 'REVIEW_REQUIRED' },
        trRes.segments,
        revTasks
      );
      const latest = useHuddleStore.getState();
      latest.addMeeting(mapped);
      await latest.hydrateFromBackend();
      latest.setMeetingRecorder({
        status: 'idle',
        pipelineStep: null,
        seconds: 0,
        hasSystemAudio: false,
        hasMicAudio: false,
      });
      latest.addToast({
        title: 'Meeting processed on backend',
        description: `${revTasks.length} action items extracted for review.`,
        variant: 'success',
        actionLabel: 'View Transcript',
        href: `/meetings?tab=transcripts&id=${createdMtg.id}`,
      });
      opts.onMeetingCreated?.(createdMtg.id);
      return;
    } catch (err) {
      const latest = useHuddleStore.getState();
      latest.setMeetingRecorder({
        status: 'idle',
        pipelineStep: null,
        error: err instanceof Error ? err.message : 'Backend error',
      });
      latest.addToast({
        title: 'Meeting processing failed',
        description: err instanceof Error ? err.message : 'Backend error',
        variant: 'error',
      });
      return;
    }
  }

  // Demo / offline fallback
  await new Promise((r) => setTimeout(r, 500));
  useHuddleStore.getState().setMeetingRecorder({ pipelineStep: 1 });
  await new Promise((r) => setTimeout(r, 500));
  useHuddleStore.getState().setMeetingRecorder({ pipelineStep: 2 });

  const createdData = await processMeetingAudio({
    title: opts.title,
    language: opts.language,
    sampleName: opts.sampleName,
  });

  const latest = useHuddleStore.getState();
  const created = latest.addMeeting(createdData);
  latest.setMeetingRecorder({
    status: 'idle',
    pipelineStep: null,
    seconds: 0,
    hasSystemAudio: false,
    hasMicAudio: false,
  });
  latest.addToast({
    title: 'Meeting processed',
    description: `${created.tasksExtractedCount} action items extracted for review.`,
    variant: 'success',
    actionLabel: 'View Transcript',
    href: `/meetings?tab=transcripts&id=${created.id}`,
  });
  opts.onMeetingCreated?.(created.id);
}

export async function startMeetingRecording(opts?: {
  mode?: RecordingMode;
  title?: string;
  language?: string;
  onMeetingCreated?: (meetingId: string) => void;
}) {
  const store = useHuddleStore.getState();
  const current = store.meetingRecorder;

  if (current.status === 'recording' || current.status === 'processing') {
    store.addToast({
      title: 'Recording already in progress',
      variant: 'info',
    });
    return;
  }

  const mode = opts?.mode ?? current.mode;
  const title = opts?.title?.trim() || current.title || 'New Meeting';
  const language = opts?.language || current.language;

  store.setMeetingRecorder({
    status: 'starting',
    mode,
    title,
    language,
    seconds: 0,
    error: null,
    onMeetingCreated: opts?.onMeetingCreated ?? current.onMeetingCreated,
  });

  try {
    const info = await meetingRecorder.start(mode, () => {
      // Triggered if user clicks "Stop sharing" in browser chrome
      stopMeetingRecording();
    });

    useHuddleStore.getState().setMeetingRecorder({
      status: 'recording',
      hasSystemAudio: info.hasSystemAudio,
      hasMicAudio: info.hasMicAudio,
      seconds: 0,
      error: null,
    });

    useHuddleStore.getState().addToast({
      title:
        mode === 'online'
          ? 'Recording online meeting'
          : 'Recording microphone meeting',
      description:
        mode === 'online'
          ? info.hasMicAudio
            ? 'Capturing system/window audio + microphone.'
            : 'Capturing system/window audio.'
          : 'Capturing in-person audio via microphone.',
      variant: 'success',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to start recording.';
    const name = err instanceof DOMException ? err.name : '';

    // If browser requires a direct click to open getDisplayMedia picker
    if (
      mode === 'online' &&
      (name === 'NotAllowedError' ||
        msg.toLowerCase().includes('user gesture') ||
        msg.toLowerCase().includes('transient activation'))
    ) {
      // Distinguish user cancelling the picker vs missing user gesture
      const isGestureError =
        msg.toLowerCase().includes('user gesture') ||
        msg.toLowerCase().includes('transient activation');

      if (isGestureError) {
        useHuddleStore.getState().setMeetingRecorder({
          status: 'needs_picker',
          error: null,
        });
        return;
      }
    }

    useHuddleStore.getState().setMeetingRecorder({
      status: 'idle',
      error: msg,
    });
    useHuddleStore.getState().addToast({
      title: 'Could not start recording',
      description: msg,
      variant: 'error',
    });
  }
}

export async function stopMeetingRecording() {
  const store = useHuddleStore.getState();
  const { title, mode, language, onMeetingCreated, status } = store.meetingRecorder;

  if (status !== 'recording' && !meetingRecorder.isActive()) {
    return;
  }

  try {
    const result = await meetingRecorder.stop();
    await runMeetingProcessingPipeline({
      title: title.trim() || 'New Meeting',
      mode,
      language,
      file: result.blob,
      filename: result.filename,
      onMeetingCreated,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to stop recording.';
    useHuddleStore.getState().setMeetingRecorder({
      status: 'idle',
      pipelineStep: null,
      error: msg,
    });
    useHuddleStore.getState().addToast({
      title: 'Recording error',
      description: msg,
      variant: 'error',
    });
  }
}

export function cancelMeetingRecording() {
  meetingRecorder.cancel();
  useHuddleStore.getState().setMeetingRecorder({
    status: 'idle',
    seconds: 0,
    pipelineStep: null,
    hasSystemAudio: false,
    hasMicAudio: false,
    error: null,
  });
}
