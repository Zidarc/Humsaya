// Voice in: record the mic as 16 kHz mono WAV (a format Gemini always accepts, unlike browser webm).
// Voice out: Cloud Text-to-Speech from the server, falling back to the browser's own voice.

const RATE = 16000
const SILENCE_MS = 1500 // stop after this much quiet once speech started (spec S2 step 3)
const MAX_MS = 20000

export type Recording = { stop: () => void; done: Promise<Blob> }

export async function record(onLevel?: (level: number) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const ctx = new AudioContext()
  const source = ctx.createMediaStreamSource(stream)
  // shortcut: ScriptProcessorNode is deprecated but works everywhere; move to an AudioWorklet if it is removed.
  const proc = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  let heard = false
  let quietSince = performance.now()
  const started = performance.now()
  let resolve!: (b: Blob) => void
  const done = new Promise<Blob>(r => (resolve = r))
  let stopped = false

  const stop = () => {
    if (stopped) return
    stopped = true
    proc.disconnect()
    source.disconnect()
    stream.getTracks().forEach(t => t.stop())
    const rate = ctx.sampleRate
    void ctx.close()
    resolve(toWav(chunks, rate))
  }

  proc.onaudioprocess = e => {
    const data = e.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(data))
    let sum = 0
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i]
    const rms = Math.sqrt(sum / data.length)
    onLevel?.(rms)
    const now = performance.now()
    if (rms > 0.02) { heard = true; quietSince = now }
    if ((heard && now - quietSince > SILENCE_MS) || now - started > MAX_MS) stop()
  }
  source.connect(proc)
  proc.connect(ctx.destination)
  return { stop, done }
}

function toWav(chunks: Float32Array[], inRate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const ratio = inRate / RATE
  const outLen = Math.floor(total / ratio)
  const pcm = new Int16Array(outLen)
  const flat = new Float32Array(total)
  let off = 0
  for (const c of chunks) { flat.set(c, off); off += c.length }
  for (let i = 0; i < outLen; i++) {
    const s = Math.max(-1, Math.min(1, flat[Math.floor(i * ratio)]))
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  const buf = new ArrayBuffer(44 + pcm.byteLength)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); str(8, 'WAVE')
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, pcm.byteLength, true)
  new Int16Array(buf, 44).set(pcm)
  return new Blob([buf], { type: 'audio/wav' })
}

// Live speech-to-text in the browser (Chrome, Edge, Safari): words show while you speak and no upload is needed.
// Where it's missing or fails, fall back to recording a WAV that the server transcribes with Gemini.
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
const SRClass = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition
let liveBroken = !SRClass

export type Heard = { text?: string; audio?: Blob }
export type Listening = { stop: () => void; done: Promise<Heard> }

/** Listen once. `onWords` gets the live transcript (live mode only). Resolves with text, or audio to upload. */
export async function listen(lang: 'ur' | 'en', onWords: (text: string) => void): Promise<Listening> {
  if (liveBroken) {
    const r = await record()
    return { stop: r.stop, done: r.done.then(audio => ({ audio })) }
  }
  // Ask for the mic first so a "denied" shows the same way in both modes.
  (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop())
  const sr = new SRClass!()
  sr.lang = lang === 'ur' ? 'ur-PK' : 'en-PK'
  sr.interimResults = true
  sr.continuous = false // stops by itself after a pause
  let text = ''
  let fallback: Listening | null = null
  let resolve!: (h: Heard) => void
  const done = new Promise<Heard>(r => (resolve = r))
  sr.onresult = e => {
    text = Array.from(e.results, r => r[0].transcript).join(' ').trim()
    onWords(text)
  }
  sr.onerror = async e => {
    if (e.error === 'no-speech' || e.error === 'aborted') return
    liveBroken = true // e.g. 'network' or 'language-not-supported': use the recorder from now on
    if (!text) { fallback = await listen(lang, onWords); resolve(await fallback.done) }
  }
  sr.onend = () => { if (!fallback && (text || !liveBroken)) resolve({ text }) }
  sr.start()
  return { stop: () => (fallback ? fallback.stop() : sr.stop()), done }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

let current: HTMLAudioElement | null = null

export function stopSpeaking() {
  current?.pause()
  current = null
  speechSynthesis?.cancel()
}

/** Speak text; resolves when finished or stopped. */
export async function speak(text: string, lang: 'ur' | 'en'): Promise<void> {
  stopSpeaking()
  try {
    const res = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) })
    if (!res.ok) throw new Error(`tts ${res.status}`)
    const url = URL.createObjectURL(await res.blob())
    const audio = new Audio(url)
    current = audio
    await new Promise<void>(resolve => {
      audio.onended = audio.onpause = audio.onerror = () => resolve()
      audio.play().catch(() => resolve())
    })
    URL.revokeObjectURL(url)
  } catch {
    if (!('speechSynthesis' in window)) return
    const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang))
    if (!voice) return // no voice for this language: the text is already on screen
    await new Promise<void>(resolve => {
      const u = new SpeechSynthesisUtterance(text)
      u.voice = voice
      u.lang = voice.lang
      u.onend = u.onerror = () => resolve()
      setTimeout(resolve, 2000 + text.length * 150) // some browsers never fire onend
      speechSynthesis.speak(u)
    })
  }
}
