/* ============================================================================
 * GeminiLiveClient v4 — Real-Time Bilingual (English + Telugu) Voice Engine
 * - Anti-aliased 16kHz PCM capture + balanced VAD + Echo Guard
 * - Master GainNode output volume (0-100%) for instant mobile/web playback control
 * - Bilingual voice stop keywords (English + Telugu)
 * ============================================================================ */

class GeminiLiveClient {
  constructor(callbacks) {
    this.cb = callbacks || {};
    this.ws = null;
    this.audioCtx = null;
    this.outputGain = null;
    this.outputVolume = 1.0; // 0.0 to 1.0

    this.micStream = null;
    this.micSource = null;
    this.workletNode = null;
    this.fallbackNode = null;
    this.silentGain = null;

    this.isConnected = false;
    this.isSetupDone = false;
    this.micMuted = false;
    this.echoGuard = true;
    this.pushToTalk = false;
    this.pttActive = false;

    this.nextPlayTime = 0;
    this.activeSources = new Set();
    this.stopSpeakTimer = null;
    this.isModelSpeaking = false;

    this.lastConfig = null;
    this.retriedWithoutSearch = false;
  }

  unlockAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioContextClass();
      this.outputGain = this.audioCtx.createGain();
      this.outputGain.gain.value = this.outputVolume;
      this.outputGain.connect(this.audioCtx.destination);
    }
    if (!this.outputGain && this.audioCtx) {
      this.outputGain = this.audioCtx.createGain();
      this.outputGain.gain.value = this.outputVolume;
      this.outputGain.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  setOutputVolume(percent) {
    const clamped = Math.max(0, Math.min(100, Number(percent)));
    this.outputVolume = clamped / 100;
    if (this.outputGain && this.audioCtx) {
      this.outputGain.gain.setValueAtTime(this.outputVolume, this.audioCtx.currentTime);
    }
    return Math.round(clamped);
  }

  async connect(config) {
    this.disconnect();
    this.lastConfig = { ...config };
    this.echoGuard = config.echoGuard !== false;
    this.pushToTalk = !!config.pushToTalk;
    this.pttActive = false;
    this.retriedWithoutSearch = false;
    this.unlockAudio();
    await this._openSocket(this.lastConfig);
  }

  async _openSocket(config) {
    const apiKey = (config.apiKey || '').trim();
    if (!apiKey) throw new Error('Gemini API key is required for Live Voice mode.');

    const modelName = (config.model || 'gemini-live-1').replace(/^models\//, '');
    const wsUrl =
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent' +
      `?key=${encodeURIComponent(apiKey)}`;

    this.cb.onStatus?.('connecting', 'CONNECTING LIVE...');

    if (!this.micStream) {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: { ideal: 16000 }
        }
      });
    }

    const pacing = config.pacing || 'balanced';
    const vadPresets = {
      quick: { start: 'START_SENSITIVITY_LOW', end: 'END_SENSITIVITY_HIGH', prefix: 260, silence: 600 },
      balanced: { start: 'START_SENSITIVITY_LOW', end: 'END_SENSITIVITY_LOW', prefix: 320, silence: 850 },
      patient: { start: 'START_SENSITIVITY_LOW', end: 'END_SENSITIVITY_LOW', prefix: 360, silence: 1250 }
    };
    const vad = vadPresets[pacing] || vadPresets.balanced;

    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.isConnected = true;
        this.isSetupDone = false;

        const tools = [];
        if (config.enableSearch === true) {
          tools.push({ googleSearch: {} });
        }
        if (config.functionDeclarations && config.functionDeclarations.length) {
          tools.push({ functionDeclarations: config.functionDeclarations });
        }

        const setupPayload = {
          setup: {
            model: `models/${modelName}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              temperature: 0.65,
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: config.voiceName || 'Charon'
                  }
                }
              }
            },
            systemInstruction: {
              parts: [{ text: config.systemInstruction || 'You are J.A.R.V.I.S.' }]
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: {
              activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: vad.start,
                endOfSpeechSensitivity: vad.end,
                prefixPaddingMs: vad.prefix,
                silenceDurationMs: vad.silence
              }
            },
            contextWindowCompression: {
              slidingWindow: {}
            }
          }
        };

        if (tools.length) setupPayload.setup.tools = tools;
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event) => {
        try {
          let rawText = '';
          if (typeof event.data === 'string') rawText = event.data;
          else if (event.data instanceof Blob) rawText = await event.data.text();
          else if (event.data instanceof ArrayBuffer) rawText = new TextDecoder().decode(event.data);
          if (!rawText) return;
          const msg = JSON.parse(rawText);

          if (msg.setupComplete) {
            this.isSetupDone = true;
            await this._startMicCapture();
            this.cb.onStatus?.('listening', this.pushToTalk ? 'LIVE · HOLD ORB TO SPEAK' : 'LIVE · LISTENING');
            this.cb.onConnected?.();
            if (!settled) { settled = true; resolve(); }
            return;
          }

          this._handleServerMessage(msg);
        } catch (err) {
          console.warn('Live message parse error:', err);
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection failed. Verify your Gemini API key and network.'));
        }
      };

      ws.onclose = async (event) => {
        const wasSetup = this.isSetupDone;
        this.isConnected = false;
        this.isSetupDone = false;

        if (!wasSetup && !this.retriedWithoutSearch && config.enableSearch && (event.code === 1007 || event.code === 1008 || event.code === 1011)) {
          this.retriedWithoutSearch = true;
          this.cb.onLog?.('Retrying Live Voice without Live-WS Search grounding (using live_web_search tool instead)...');
          try {
            await this._openSocket({ ...config, enableSearch: false });
            if (!settled) { settled = true; resolve(); }
            return;
          } catch (retryErr) {
            if (!settled) { settled = true; reject(retryErr); }
            return;
          }
        }

        this._stopMicCapture();
        this.interruptPlayback();
        const reason = event.reason ? ` (${event.reason})` : '';
        if (!settled) {
          settled = true;
          reject(new Error(`Live session closed [code ${event.code}]${reason}. Click "Test Key" in Settings to pick an active Live model.`));
        } else {
          this.cb.onDisconnected?.(event.code, event.reason || '');
        }
      };
    });
  }

  async _startMicCapture() {
    if (!this.micStream || !this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') await this.audioCtx.resume();
    this._stopMicCapture(false);

    this.micSource = this.audioCtx.createMediaStreamSource(this.micStream);
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;

    let usedWorklet = false;
    if (this.audioCtx.audioWorklet) {
      try {
        await this.audioCtx.audioWorklet.addModule('./pcm-processor.js');
        this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-capture-processor', {
          processorOptions: { targetSampleRate: 16000, chunkSamples: 1280, noiseFloor: 0.008 }
        });
        this.workletNode.port.onmessage = (e) => {
          const { pcm, rms, active } = e.data;
          this._onMicChunk(pcm, rms, active);
        };
        this.micSource.connect(this.workletNode);
        this.workletNode.connect(this.silentGain);
        this.silentGain.connect(this.audioCtx.destination);
        usedWorklet = true;
      } catch (err) {
        console.warn('AudioWorklet fallback:', err);
      }
    }

    if (!usedWorklet) {
      const bufferSize = 2048;
      this.fallbackNode = this.audioCtx.createScriptProcessor(bufferSize, 1, 1);
      const step = Math.max(1, Math.floor(this.audioCtx.sampleRate / 16000));
      this.fallbackNode.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        const outLen = Math.floor(input.length / step);
        const pcm16 = new Int16Array(outLen);
        let sumSq = 0;
        for (let i = 0; i < outLen; i++) {
          let avg = 0;
          const base = i * step;
          for (let j = 0; j < step; j++) avg += input[base + j] || 0;
          avg /= step;
          const clamped = Math.max(-1, Math.min(1, avg));
          pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
          sumSq += clamped * clamped;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, outLen));
        this._onMicChunk(pcm16.buffer, rms, rms >= 0.008);
      };
      this.micSource.connect(this.fallbackNode);
      this.fallbackNode.connect(this.silentGain);
      this.silentGain.connect(this.audioCtx.destination);
    }
  }

  _onMicChunk(pcmArrayBuffer, rms, active) {
    if (!this.isConnected || !this.isSetupDone || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.micMuted || (this.pushToTalk && !this.pttActive)) {
      this.cb.onAudioLevel?.('mic', 0);
      return;
    }

    if (this.echoGuard && this.isModelSpeaking && rms < 0.045) {
      this.cb.onAudioLevel?.('mic', 0);
      const silent = new Int16Array(pcmArrayBuffer.byteLength / 2);
      this._sendPcmBuffer(silent.buffer);
      return;
    }

    this.cb.onAudioLevel?.('mic', active ? Math.min(1, rms * 6.5) : 0);
    this._sendPcmBuffer(pcmArrayBuffer);
  }

  _sendPcmBuffer(arrayBuffer) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: arrayBufferToBase64(arrayBuffer),
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      })
    );
  }

  setPushToTalkMode(enabled) {
    this.pushToTalk = !!enabled;
    this.pttActive = false;
    if (this.isConnected && !this.isModelSpeaking) {
      this.cb.onStatus?.('listening', this.pushToTalk ? 'LIVE · HOLD ORB TO SPEAK' : 'LIVE · LISTENING');
    }
  }

  setPushToTalkActive(active) {
    this.pttActive = !!active;
    if (this.pttActive && this.isModelSpeaking) this.interruptPlayback();
    if (this.isConnected) {
      if (this.pttActive) {
        this.cb.onStatus?.('listening', 'LIVE · SPEAK NOW');
      } else {
        const silenceBurst = new Int16Array(6400);
        this._sendPcmBuffer(silenceBurst.buffer);
        this.cb.onStatus?.('thinking', 'PROCESSING...');
      }
    }
  }

  _handleServerMessage(msg) {
    if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls)) {
      this.cb.onStatus?.('thinking', 'FETCHING LIVE DATA...');
      this.cb.onToolCalls?.(msg.toolCall.functionCalls);
      return;
    }

    if (msg.goAway) {
      this.cb.onLog?.('Session approaching server timeout; tap End & reconnect anytime.');
    }

    const sc = msg.serverContent;
    if (!sc) return;

    if (sc.interrupted) {
      this.interruptPlayback();
      this.cb.onInterrupted?.();
      this.cb.onStatus?.('listening', this.pushToTalk ? 'LIVE · HOLD ORB TO SPEAK' : 'LIVE · LISTENING');
      return;
    }

    if (sc.inputTranscription && sc.inputTranscription.text) {
      const txt = sc.inputTranscription.text;
      // English & Telugu instant voice-stop commands
      if (/^\s*(stop|quiet|silence|jarvis stop|aagu|ఆగు|ఆపు|చాలు)\s*[.!]?$/i.test(txt.trim())) {
        this.interruptPlayback();
      }
      this.cb.onInputTranscript?.(txt, !!sc.inputTranscription.finished);
    }

    if (sc.outputTranscription && sc.outputTranscription.text) {
      this.cb.onOutputTranscript?.(sc.outputTranscription.text, !!sc.outputTranscription.finished);
    }

    if (sc.modelTurn && Array.isArray(sc.modelTurn.parts)) {
      for (const part of sc.modelTurn.parts) {
        if (part.inlineData && part.inlineData.data && String(part.inlineData.mimeType || '').startsWith('audio/pcm')) {
          const rateMatch = String(part.inlineData.mimeType).match(/rate=(\d+)/);
          const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
          this._queuePcmPlayback(part.inlineData.data, sampleRate);
        } else if (part.text) {
          this.cb.onModelText?.(part.text);
        }
      }
    }

    if (sc.turnComplete) this.cb.onTurnComplete?.();
  }

  _queuePcmPlayback(base64Data, sampleRate = 24000) {
    if (!this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});

    const bytes = base64ToUint8Array(base64Data);
    const numSamples = Math.floor(bytes.byteLength / 2);
    if (!numSamples) return;

    const float32 = new Float32Array(numSamples);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let sumSq = 0;
    for (let i = 0; i < numSamples; i++) {
      const s = view.getInt16(i * 2, true) / 32768;
      float32[i] = s;
      sumSq += s * s;
    }

    const rms = Math.sqrt(sumSq / numSamples);
    this.cb.onAudioLevel?.('ai', Math.min(1, rms * 4.5));

    const audioBuffer = this.audioCtx.createBuffer(1, numSamples, sampleRate);
    audioBuffer.copyToChannel(float32, 0);

    const source = this.audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputGain || this.audioCtx.destination);

    const now = this.audioCtx.currentTime;
    const startAt = Math.max(now + 0.025, this.nextPlayTime);
    source.start(startAt);
    this.nextPlayTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    if (this.stopSpeakTimer) { clearTimeout(this.stopSpeakTimer); this.stopSpeakTimer = null; }
    if (!this.isModelSpeaking) {
      this.isModelSpeaking = true;
      this.cb.onStatus?.('speaking', 'LIVE · SPEAKING');
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.stopSpeakTimer = setTimeout(() => {
          if (this.activeSources.size === 0) {
            this.isModelSpeaking = false;
            this.cb.onAudioLevel?.('ai', 0);
            if (this.isConnected) {
              const lbl = this.micMuted ? 'LIVE · MIC MUTED'
                : this.pushToTalk ? 'LIVE · HOLD ORB TO SPEAK'
                : 'LIVE · LISTENING';
              this.cb.onStatus?.('listening', lbl);
            }
          }
        }, 320);
      }
    };
  }

  interruptPlayback() {
    for (const src of this.activeSources) {
      try { src.stop(); } catch {}
    }
    this.activeSources.clear();
    if (this.stopSpeakTimer) { clearTimeout(this.stopSpeakTimer); this.stopSpeakTimer = null; }
    if (this.audioCtx) this.nextPlayTime = this.audioCtx.currentTime;
    this.isModelSpeaking = false;
    this.cb.onAudioLevel?.('ai', 0);
  }

  sendText(text) {
    if (!this.isConnected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.interruptPlayback();
    this.ws.send(JSON.stringify({
      clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true }
    }));
    return true;
  }

  sendImage(base64, mimeType = 'image/jpeg', promptText = '') {
    if (!this.isConnected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ realtimeInput: { video: { data: base64, mimeType } } }));
    if (promptText) this.sendText(promptText);
    return true;
  }

  sendToolResponses(functionResponses) {
    if (!this.isConnected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
  }

  setMicMuted(muted) {
    this.micMuted = !!muted;
    if (this.isConnected && !this.isModelSpeaking) {
      this.cb.onStatus?.('listening', this.micMuted ? 'LIVE · MIC MUTED' : 'LIVE · LISTENING');
    }
  }

  _stopMicCapture(releaseStream = true) {
    try { this.workletNode?.disconnect(); } catch {}
    try { this.fallbackNode?.disconnect(); } catch {}
    try { this.micSource?.disconnect(); } catch {}
    try { this.silentGain?.disconnect(); } catch {}
    this.workletNode = null;
    this.fallbackNode = null;
    this.micSource = null;
    this.silentGain = null;

    if (releaseStream && this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  disconnect() {
    this.isConnected = false;
    this.isSetupDone = false;
    this.pttActive = false;
    this._stopMicCapture(true);
    this.interruptPlayback();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

window.GeminiLiveClient = GeminiLiveClient;
