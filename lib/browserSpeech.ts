// Keep the utterance alive until completion (some browsers otherwise stop early).
let activeSpeech: { utterance: SpeechSynthesisUtterance; cancel: () => void } | null = null;

export function speakWithDevice(text: string, voice: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abortError = () => new DOMException("발음 재생이 중지되었습니다.", "AbortError");
    if (signal?.aborted) return reject(abortError());
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return reject(new Error("기기 기본 음성을 지원하지 않는 브라우저입니다."));
    }
    activeSpeech?.cancel();
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.split("-").slice(0, 2).join("-");
    utterance.rate = 0.92;
    const voices = synth.getVoices();
    utterance.voice = voices.find((item) => item.lang === utterance.lang)
      ?? voices.find((item) => item.lang.split("-")[0] === utterance.lang.split("-")[0])
      ?? null;
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", cancel);
      if (activeSpeech?.utterance === utterance) activeSpeech = null;
      utterance.onend = null;
      utterance.onerror = null;
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => {
      finish(abortError());
      synth.cancel();
    };
    utterance.onend = () => finish();
    utterance.onerror = (event) => finish(new Error(
      event.error === "not-allowed"
        ? "기기 음성을 재생하려면 발음 버튼을 다시 눌러 주세요."
        : "기기 기본 음성을 재생하지 못했습니다. 기기의 음성 설정을 확인해 주세요.",
    ));
    activeSpeech = { utterance, cancel };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      synth.speak(utterance);
    } catch (error) {
      finish(error instanceof Error ? error : new Error("기기 음성을 재생하지 못했습니다."));
    }
  });
}

// A brief backoff also lets the next tap start device speech within the user gesture.
let retryCloudAfter = 0;
export async function withSpeechFallback(
  text: string,
  voice: string,
  playCloud: () => Promise<void>,
  signal?: AbortSignal,
) {
  if (signal?.aborted) throw new DOMException("발음 재생이 중지되었습니다.", "AbortError");
  if (Date.now() >= retryCloudAfter) {
    try {
      await playCloud();
      return;
    } catch (error) {
      if (signal?.aborted || (error as Error).name === "AbortError") throw error;
      console.warn("Cloud pronunciation unavailable; using device speech.", error);
      retryCloudAfter = Date.now() + 60_000;
    }
  }
  await speakWithDevice(text, voice, signal);
}
