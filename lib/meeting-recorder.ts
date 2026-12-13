'use client';

export type RecordingMode = 'offline' | 'online';

export interface StartedCaptureInfo {
  hasSystemAudio: boolean;
  hasMicAudio: boolean;
  mimeType: string;
}

export interface RecordedAudioResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4')) return 'm4a';
  return 'webm';
}

class MeetingAudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private displayStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private mimeType = 'audio/webm';
  private stopResolver: ((result: RecordedAudioResult) => void) | null = null;

  isActive(): boolean {
    return this.mediaRecorder !== null && this.mediaRecorder.state !== 'inactive';
  }

  async start(
    mode: RecordingMode,
    onExternalStop?: () => void
  ): Promise<StartedCaptureInfo> {
    if (this.isActive()) {
      throw new Error('A recording is already in progress.');
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      throw new Error('Media recording is not supported in this browser.');
    }

    this.chunks = [];
    this.cleanupStreams();

    let hasSystemAudio = false;
    let hasMicAudio = false;

    try {
      if (mode === 'online') {
        const displayConstraints = {
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          systemAudio: 'include',
          surfaceSwitching: 'include',
          selfBrowserSurface: 'exclude',
          monitorTypeSurfaces: 'include',
        } as DisplayMediaStreamOptions;

        this.displayStream = await navigator.mediaDevices.getDisplayMedia(
          displayConstraints
        );

        const displayAudioTracks = this.displayStream.getAudioTracks();
        if (displayAudioTracks.length === 0) {
          this.cleanupStreams();
          throw new Error(
            'No system or tab audio was shared. In the picker, choose Entire Screen (or a Tab/Window) and enable "Share system audio" / "Share tab audio".'
          );
        }

        hasSystemAudio = true;

        // If user clicks "Stop sharing" in browser chrome, trigger external stop
        displayAudioTracks[0].addEventListener('ended', () => {
          if (this.isActive() && onExternalStop) {
            onExternalStop();
          }
        });

        // Also capture microphone so user's own voice is included with Zoom/Teams/Meet audio
        try {
          this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          hasMicAudio = this.micStream.getAudioTracks().length > 0;
        } catch {
          // Proceed with system/tab audio only if mic is unavailable/denied
          hasMicAudio = false;
        }
      } else {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        hasMicAudio = this.micStream.getAudioTracks().length > 0;
      }

      const finalStream = this.buildMixedAudioStream();
      this.mimeType = pickSupportedMimeType() || 'audio/webm';
      const options: MediaRecorderOptions = this.mimeType
        ? { mimeType: this.mimeType }
        : {};

      const recorder = new MediaRecorder(finalStream, options);
      this.mediaRecorder = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.chunks.push(e.data);
        }
      };

      recorder.onstop = () => {
        const effectiveType = recorder.mimeType || this.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type: effectiveType });
        const ext = extensionForMimeType(effectiveType);
        const filename = `meeting-${Date.now()}.${ext}`;
        this.chunks = [];
        this.cleanupStreams();
        this.mediaRecorder = null;

        if (this.stopResolver) {
          const resolve = this.stopResolver;
          this.stopResolver = null;
          resolve({ blob, filename, mimeType: effectiveType });
        }
      };

      recorder.start(1000);

      return {
        hasSystemAudio,
        hasMicAudio,
        mimeType: this.mimeType,
      };
    } catch (err) {
      this.cleanupStreams();
      this.mediaRecorder = null;
      throw err;
    }
  }

  private buildMixedAudioStream(): MediaStream {
    const displayAudio = this.displayStream?.getAudioTracks() || [];
    const micAudio = this.micStream?.getAudioTracks() || [];

    // Single source: no AudioContext mixing needed
    if (displayAudio.length > 0 && micAudio.length === 0) {
      return new MediaStream(displayAudio);
    }
    if (micAudio.length > 0 && displayAudio.length === 0) {
      return new MediaStream(micAudio);
    }

    // Mix system/tab audio + microphone into one mono/stereo stream
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    this.audioContext = ctx;
    const destination = ctx.createMediaStreamDestination();

    if (displayAudio.length > 0) {
      const sysSource = ctx.createMediaStreamSource(new MediaStream(displayAudio));
      sysSource.connect(destination);
    }
    if (micAudio.length > 0) {
      const micSource = ctx.createMediaStreamSource(new MediaStream(micAudio));
      micSource.connect(destination);
    }

    return destination.stream;
  }

  stop(): Promise<RecordedAudioResult> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        this.cleanupStreams();
        reject(new Error('No active recording to stop.'));
        return;
      }
      this.stopResolver = resolve;
      this.mediaRecorder.stop();
    });
  }

  cancel(): void {
    this.stopResolver = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {}
    }
    this.mediaRecorder = null;
    this.chunks = [];
    this.cleanupStreams();
  }

  private cleanupStreams(): void {
    if (this.displayStream) {
      this.displayStream.getTracks().forEach((t) => t.stop());
      this.displayStream = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}

export const meetingRecorder = new MeetingAudioRecorder();
