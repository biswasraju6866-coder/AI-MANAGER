import type {
  ActivityLog,
  AgentRecord,
  AppLanguage,
  ConnectionMode,
  ToolActionSummary,
} from '../types/agent';

export type LiveConnectionState =
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'paused'
  | 'needs_tap'
  | 'error';

export interface LiveVoiceCallbacks {
  onStateChange: (state: LiveConnectionState) => void;
  onMicLevel: (level: number) => void;
  onOutputLevel: (level: number) => void;
  onInputTranscript: (chunk: string) => void;
  onOutputTranscript: (chunk: string) => void;
  onTurnComplete: () => void;
  onAction: (action: ToolActionSummary) => void;
  onError: (message: string) => void;
}

function floatTo16BitPCMBase64(float32: Float32Array): string {
  const len = float32.length;
  const bytes = new Uint8Array(len * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64PCM16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 3.8);
}

export class LiveVoiceClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentGain: GainNode | null = null;

  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private nextStartTime = 0;
  private muted = false;
  private destroyed = false;
  private ready = false;
  private callbacks: LiveVoiceCallbacks;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.callbacks.onMicLevel(0);
      this.callbacks.onStateChange('paused');
    } else if (this.ready) {
      this.callbacks.onStateChange(this.activeSources.size > 0 ? 'speaking' : 'listening');
    }
  }

  public async start(initData: {
    agents: AgentRecord[];
    logs: ActivityLog[];
    connectionMode: ConnectionMode;
    language: AppLanguage;
  }): Promise<void> {
    this.destroyed = false;
    this.ready = false;
    this.callbacks.onStateChange('connecting');

    try {
      // Request microphone stream with echo cancellation for crisp hands-free barge-in
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });

      this.inputCtx = new AudioContext({ sampleRate: 16000 });
      this.outputCtx = new AudioContext({ sampleRate: 24000 });

      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => {});
      }
      if (this.outputCtx.state === 'suspended') {
        await this.outputCtx.resume().catch(() => {});
      }

      if (this.outputCtx.state === 'suspended' || this.inputCtx.state === 'suspended') {
        this.callbacks.onStateChange('needs_tap');
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/live`;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.destroyed) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'init',
            agents: initData.agents,
            logs: initData.logs.slice(0, 15),
            connectionMode: initData.connectionMode,
            language: initData.language,
          })
        );
      };

      ws.onmessage = (event) => {
        if (this.destroyed) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
            action?: ToolActionSummary;
          };

          if (msg.type === 'ready') {
            this.ready = true;
            this.startMicStreaming();
            if (this.outputCtx?.state === 'suspended') {
              this.callbacks.onStateChange('needs_tap');
            } else {
              this.callbacks.onStateChange(this.muted ? 'paused' : 'listening');
            }
          } else if (msg.type === 'audio' && msg.data) {
            this.enqueueOutputAudio(msg.data);
          } else if (msg.type === 'interrupted') {
            this.stopOutputPlayback();
          } else if (msg.type === 'input_transcript' && msg.text) {
            this.callbacks.onInputTranscript(msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            this.callbacks.onOutputTranscript(msg.text);
          } else if (msg.type === 'turn_complete') {
            this.callbacks.onTurnComplete();
          } else if (msg.type === 'action' && msg.action) {
            this.callbacks.onAction(msg.action);
          } else if (msg.type === 'error' && msg.message) {
            this.callbacks.onError(msg.message);
            this.callbacks.onStateChange('error');
          } else if (msg.type === 'closed') {
            if (!this.destroyed) {
              this.callbacks.onStateChange('paused');
            }
          }
        } catch {
          // ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        if (!this.destroyed) {
          this.callbacks.onError('লাইভ ভয়েস কানেকশন বিচ্ছিন্ন হয়েছে।');
          this.callbacks.onStateChange('error');
        }
      };

      ws.onclose = () => {
        if (!this.destroyed && this.ready) {
          this.ready = false;
          this.callbacks.onStateChange('paused');
        }
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('notallowed') || msg.toLowerCase().includes('permission')) {
        this.callbacks.onStateChange('needs_tap');
      } else {
        this.callbacks.onError(
          'মাইক্রোফোন চালু করা যায়নি। স্ক্রিনে ট্যাপ করে অনুমতি দিন।'
        );
        this.callbacks.onStateChange('needs_tap');
      }
    }
  }

  public async unlockAudio(): Promise<void> {
    if (this.inputCtx && this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume();
    }
    if (this.outputCtx && this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume();
    }
    if (this.ready && !this.muted) {
      this.callbacks.onStateChange(this.activeSources.size > 0 ? 'speaking' : 'listening');
    }
  }

  public updateContext(data: {
    agents?: AgentRecord[];
    logs?: ActivityLog[];
    connectionMode?: ConnectionMode;
    language?: AppLanguage;
  }): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'context_update',
          agents: data.agents,
          logs: data.logs?.slice(0, 15),
          connectionMode: data.connectionMode,
          language: data.language,
        })
      );
    }
  }

  private startMicStreaming(): void {
    if (!this.inputCtx || !this.mediaStream || this.processor) return;

    this.sourceNode = this.inputCtx.createMediaStreamSource(this.mediaStream);
    // 2048 samples @ 16kHz = 128ms chunks for ultra-low latency
    this.processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
    this.silentGain = this.inputCtx.createGain();
    this.silentGain.gain.value = 0;

    this.processor.onaudioprocess = (event) => {
      if (this.destroyed || this.muted || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      const samples = event.inputBuffer.getChannelData(0);
      const rms = computeRms(samples);
      this.callbacks.onMicLevel(rms);

      const base64 = floatTo16BitPCMBase64(samples);
      this.ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
    };

    this.sourceNode.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.inputCtx.destination);
  }

  private enqueueOutputAudio(base64Pcm: string): void {
    if (!this.outputCtx || this.destroyed) return;

    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const float32 = base64PCM16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const rms = computeRms(float32);
    this.callbacks.onOutputLevel(rms);

    const buffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    this.callbacks.onStateChange('speaking');

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.destroyed) {
        this.callbacks.onOutputLevel(0);
        this.callbacks.onStateChange(this.muted ? 'paused' : 'listening');
      }
    };

    source.start(startAt);
  }

  public stopOutputPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
    this.callbacks.onOutputLevel(0);
    if (!this.destroyed && this.ready) {
      this.callbacks.onStateChange(this.muted ? 'paused' : 'listening');
    }
  }

  public stop(): void {
    this.destroyed = true;
    this.ready = false;
    this.stopOutputPlayback();

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.callbacks.onMicLevel(0);
    this.callbacks.onOutputLevel(0);
  }
}
