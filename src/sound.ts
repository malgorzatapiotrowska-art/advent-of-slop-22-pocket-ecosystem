// A chord that rises for ever: seven octaves of each note, fading in at the bottom and out at the top as you fall.
// Over it, one soft note for each event in the world around you.
const notes = [0, 3, 5, 7, 10];

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private hall!: ConvolverNode;
  private voices: { tone: OscillatorNode; gain: GainNode; place: number; base: number }[] = [];
  private last = 0;
  on = true;

  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.linearRampToValueAtTime(this.on ? 0.7 : 0, ctx.currentTime + 2);
    const limit = ctx.createDynamicsCompressor();
    this.out.connect(limit).connect(ctx.destination);
    this.hall = ctx.createConvolver();
    const long = ctx.sampleRate * 3, room = ctx.createBuffer(2, long, ctx.sampleRate);
    for (let side = 0; side < 2; side++) { const data = room.getChannelData(side); let low = 0; for (let i = 0; i < long; i++) { low = low * 0.7 + (Math.random() * 2 - 1) * 0.3; data[i] = low * (1 - i / long) ** 3; } }
    this.hall.buffer = room;
    this.hall.connect(this.out);
    const soft = ctx.createBiquadFilter();
    soft.frequency.value = 1500;
    soft.connect(this.out);
    soft.connect(this.hall);
    for (const base of [32.7, 49]) for (let place = 0; place < 7; place++) {
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      tone.type = 'triangle';
      gain.gain.value = 0;
      tone.connect(gain).connect(soft);
      tone.start();
      this.voices.push({ tone, gain, place, base });
    }
  }

  // One level down is one octave up, so every world begins on the same chord.
  fall(depth: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const { tone, gain, place, base } of this.voices) {
      const at = (((place + depth) % 7) + 7) % 7;
      tone.frequency.setTargetAtTime(base * 2 ** at, ctx.currentTime, at < 0.05 || at > 6.95 ? 0.001 : 0.05);
      gain.gain.setTargetAtTime(0.055 * Math.exp(-(((at - 2.6) / 1.35) ** 2)), ctx.currentTime, 0.08);
    }
  }

  pluck(note: number, octave: number, level: number, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || ctx.currentTime - this.last < 0.09) return;
    const at = (this.last = ctx.currentTime), hz = 130.8 * 2 ** (octave + notes[((note % 5) + 5) % 5]! / 12);
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    place.connect(this.hall);
    place.connect(this.out);
    for (const [ratio, part, hold] of [[1, 1, 1.4], [3.01, 0.22, 0.35], [6.2, 0.07, 0.12]] as const) {
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      tone.frequency.value = hz * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * part, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + hold);
      tone.connect(gain).connect(place);
      tone.start(at);
      tone.stop(at + hold + 0.05);
    }
  }

  turn(on: boolean): void {
    this.on = on;
    if (this.ctx) { this.out.gain.cancelScheduledValues(this.ctx.currentTime); this.out.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.15); }
  }
}
