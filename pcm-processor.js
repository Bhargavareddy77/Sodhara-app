class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.targetSampleRate = opts.targetSampleRate || 16000;
    this.chunkSamples = opts.chunkSamples || 1280; // 80ms @ 16kHz
    this.noiseFloor = typeof opts.noiseFloor === 'number' ? opts.noiseFloor : 0.008;
    this.inBuffer = [];
    this.outSamples = [];
    this.holdFrames = 0;

    this.port.onmessage = (event) => {
      if (event.data && typeof event.data.noiseFloor === 'number') {
        this.noiseFloor = event.data.noiseFloor;
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;

    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.inBuffer.push(channel[i]);
    }

    const ratio = sampleRate / this.targetSampleRate;
    const step = Math.max(1, ratio);

    while (this.inBuffer.length >= step) {
      const count = Math.floor(step);
      let sum = 0;
      for (let i = 0; i < count; i++) sum += this.inBuffer[i];
      this.inBuffer.splice(0, count);
      const avg = sum / count;
      const clamped = Math.max(-1, Math.min(1, avg));
      const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      this.outSamples.push(int16 | 0);
    }

    while (this.outSamples.length >= this.chunkSamples) {
      const slice = this.outSamples.splice(0, this.chunkSamples);
      const pcm16 = new Int16Array(slice.length);
      let sumSq = 0;
      for (let i = 0; i < slice.length; i++) {
        const norm = slice[i] / 32768;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / slice.length);

      const isSpeech = rms >= this.noiseFloor;
      if (isSpeech) this.holdFrames = 6; // ~480ms tail hold so Telugu & English endings never clip
      else if (this.holdFrames > 0) this.holdFrames--;

      if (isSpeech || this.holdFrames > 0) {
        for (let i = 0; i < slice.length; i++) pcm16[i] = slice[i];
      } else {
        pcm16.fill(0);
      }

      this.port.postMessage({ pcm: pcm16.buffer, rms, active: isSpeech || this.holdFrames > 0 }, [pcm16.buffer]);
    }

    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
