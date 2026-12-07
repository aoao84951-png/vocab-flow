export type EnglishAccent = "US" | "UK" | "AU";
export const ACCENT_LABELS: Record<EnglishAccent, string> = { US: "미국식", UK: "영국식", AU: "호주식" };
export const ACCENT_STORAGE_KEY = "vocab-flow-english-accent";
const VOICE_STORAGE_KEY = "vocab-flow-english-voice-";

// Curated WaveNet voices; genders verified with Google's listVoices API.
// First entry preserves the voice used before voice selection was introduced.
export const ENGLISH_VOICES = {
  US: [
    { id: "en-US-Wavenet-D", label: "남자 1" },
    { id: "en-US-Wavenet-B", label: "남자 2" },
    { id: "en-US-Wavenet-C", label: "여자 1" },
    { id: "en-US-Wavenet-F", label: "여자 2" },
  ],
  UK: [
    { id: "en-GB-Wavenet-B", label: "남자 1" },
    { id: "en-GB-Wavenet-D", label: "남자 2" },
    { id: "en-GB-Wavenet-A", label: "여자 1" },
    { id: "en-GB-Wavenet-C", label: "여자 2" },
  ],
  AU: [
    { id: "en-AU-Wavenet-B", label: "남자 1" },
    { id: "en-AU-Wavenet-D", label: "남자 2" },
    { id: "en-AU-Wavenet-A", label: "여자 1" },
    { id: "en-AU-Wavenet-C", label: "여자 2" },
  ],
};

const sessionValues = new Map<string, string>();
function read(key: string) {
  if (typeof window === "undefined") return null;
  try { return window.localStorage.getItem(key) ?? sessionValues.get(key) ?? null; }
  catch { return sessionValues.get(key) ?? null; }
}
function write(key: string, value: string) {
  sessionValues.set(key, value);
  try { window.localStorage.setItem(key, value); } catch { /* Keep selection for this session. */ }
}
export function getSelectedEnglishAccent(): EnglishAccent {
  const value = read(ACCENT_STORAGE_KEY);
  return value === "UK" || value === "AU" ? value : "US";
}
export function getVoiceForAccent(accent: EnglishAccent) {
  const stored = read(VOICE_STORAGE_KEY + accent);
  return ENGLISH_VOICES[accent].find((voice) => voice.id === stored) ?? ENGLISH_VOICES[accent][0];
}
export function getSelectedEnglishVoice() {
  return getVoiceForAccent(getSelectedEnglishAccent()).id;
}
export function saveEnglishAccent(accent: EnglishAccent) { write(ACCENT_STORAGE_KEY, accent); }
export function saveEnglishVoice(accent: EnglishAccent, id: string) {
  if (ENGLISH_VOICES[accent].some((voice) => voice.id === id)) write(VOICE_STORAGE_KEY + accent, id);
}
