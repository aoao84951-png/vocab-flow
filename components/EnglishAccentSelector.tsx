"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, LoaderCircle, Play, Square, X } from "lucide-react";
import {
  ACCENT_LABELS, ENGLISH_VOICES, getSelectedEnglishAccent, getVoiceForAccent,
  saveEnglishAccent, saveEnglishVoice, type EnglishAccent,
} from "@/lib/englishVoices";

export { getSelectedEnglishAccent, getSelectedEnglishVoice } from "@/lib/englishVoices";
export type { EnglishAccent } from "@/lib/englishVoices";

const PREVIEW_TEXT = "Hello! Let's learn something new today.";
const previewBlobs = new Map<string, Blob>();

export default function EnglishAccentSelector({ className = "" }: { className?: string }) {
  const [accent, setAccent] = useState<EnglishAccent>("US");
  const [selected, setSelected] = useState(ENGLISH_VOICES.US[0].id);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const playbackRef = useRef<{ controller: AbortController; audio: HTMLAudioElement; url?: string } | null>(null);

  const stopPreview = () => {
    const playback = playbackRef.current;
    playbackRef.current = null;
    if (!playback) return;
    playback.controller.abort();
    playback.audio.onended = null;
    playback.audio.onerror = null;
    playback.audio.pause();
    playback.audio.removeAttribute("src");
    playback.audio.load();
    if (playback.url) URL.revokeObjectURL(playback.url);
  };

  useEffect(() => {
    const sync = () => {
      const value = getSelectedEnglishAccent();
      setAccent(value);
      setSelected(getVoiceForAccent(value).id);
    };
    // Load persisted preferences after hydration, and follow changes in other tabs.
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("storage", sync);
    return () => { window.clearTimeout(timer); window.removeEventListener("storage", sync); stopPreview(); };
  }, []);

  useEffect(() => { if (open) dialogRef.current?.showModal(); }, [open]);

  const close = () => {
    stopPreview();
    setPreview(null);
    setLoading(false);
    setError("");
    dialogRef.current?.close();
    setOpen(false);
    triggerRef.current?.focus();
  };

  const playPreview = async (voice: string) => {
    const wasPlaying = preview === voice;
    stopPreview();
    setError("");
    if (wasPlaying) { setPreview(null); setLoading(false); return; }
    const playback = { controller: new AbortController(), audio: new Audio(), url: undefined as string | undefined };
    playbackRef.current = playback;
    setPreview(voice);
    setLoading(true);
    try {
      let blob = previewBlobs.get(voice);
      if (!blob) {
        const response = await fetch("/api/tts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: PREVIEW_TEXT, voice }), signal: playback.controller.signal,
        });
        if (!response.ok) throw new Error("preview failed");
        blob = await response.blob();
        previewBlobs.set(voice, blob);
      }
      if (playback.controller.signal.aborted) return;
      playback.url = URL.createObjectURL(blob);
      playback.audio.src = playback.url;
      const finish = () => {
        if (playbackRef.current !== playback) return;
        stopPreview(); setPreview(null); setLoading(false);
      };
      playback.audio.onended = finish;
      playback.audio.onerror = () => { finish(); setError("미리 듣기를 재생하지 못했어요. 다시 눌러 주세요."); };
      await playback.audio.play();
      if (playbackRef.current === playback) setLoading(false);
    } catch {
      if (playbackRef.current !== playback) return;
      stopPreview(); setPreview(null); setLoading(false);
      setError("미리 듣기를 재생하지 못했어요. 다시 눌러 주세요.");
    }
  };

  return (
    <>
      <button
        ref={triggerRef} type="button" aria-haspopup="dialog" aria-expanded={open}
        aria-label={`발음 설정: ${ACCENT_LABELS[accent]}`}
        className={`inline-flex items-center gap-1.5 rounded-full border border-[#d7ddea] bg-white/95 px-2.5 py-1.5 shadow-[0_5px_16px_rgba(15,42,95,0.12)] backdrop-blur ${className}`}
        onClick={(event) => { event.stopPropagation(); setOpen(true); }}
        onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}
      >
        <span className="text-[10px] font-bold text-[#8a94a6]">발음</span>
        <span className="text-[11px] font-bold text-[#303236]">{ACCENT_LABELS[accent]}</span>
        <ChevronDown size={12} className="text-[#8a94a6]" />
      </button>
      {open && createPortal(
        <dialog ref={dialogRef} aria-labelledby="voice-settings-title"
          className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border-0 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#303236] shadow-2xl backdrop:bg-slate-900/25 sm:inset-0 sm:m-auto sm:h-fit sm:w-[340px] sm:rounded-3xl sm:p-5"
          onCancel={(event) => { event.preventDefault(); close(); }}
          onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) close(); }}
          onKeyDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}
        >
          <div onClick={(event) => event.stopPropagation()}>
            <div className="mb-5 flex items-center justify-between">
              <h2 id="voice-settings-title" className="text-base font-bold">발음 설정</h2>
              <button type="button" aria-label="발음 설정 닫기" onClick={close} className="rounded-full p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div role="group" aria-label="영어 발음 지역" className="mb-5 flex rounded-xl bg-[#f1f4f9] p-1">
              {(["US", "UK", "AU"] as const).map((value) => (
                <button key={value} type="button" aria-pressed={accent === value}
                  onClick={() => { stopPreview(); setPreview(null); setLoading(false); setError(""); setAccent(value); saveEnglishAccent(value); setSelected(getVoiceForAccent(value).id); }}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${accent === value ? "bg-white text-[#205cd4] shadow-sm" : "text-slate-500"}`}
                >{ACCENT_LABELS[value]}</button>
              ))}
            </div>
            <p className="mb-2 text-xs text-slate-500">들어보고 마음에 드는 목소리를 골라보세요.</p>
            <div role="group" aria-label={`${ACCENT_LABELS[accent]} 목소리`} className="space-y-2">
              {ENGLISH_VOICES[accent].map((voice) => (
                <div key={voice.id} className={`flex items-center rounded-xl border ${selected === voice.id ? "border-[#bad0fa] bg-[#f1f6ff]" : "border-slate-100 bg-white"}`}>
                  <button type="button" aria-pressed={selected === voice.id}
                    onClick={() => { setSelected(voice.id); saveEnglishVoice(accent, voice.id); }}
                    className="flex min-h-12 flex-1 items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold"
                  >
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full ${selected === voice.id ? "bg-[#3372e8] text-white" : "border border-slate-300"}`}>
                      {selected === voice.id && <Check size={11} />}
                    </span>{voice.label}
                  </button>
                  <button type="button" aria-label={`${voice.label} ${preview === voice.id ? "미리 듣기 중지" : "미리 듣기"}`}
                    onClick={() => void playPreview(voice.id)}
                    className="mr-1 flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs text-slate-500 hover:bg-white"
                  >
                    {preview === voice.id ? loading ? <LoaderCircle size={14} className="animate-spin" /> : <Square size={12} /> : <Play size={14} />}
                    {preview === voice.id ? loading ? "불러오는 중" : "중지" : "미리 듣기"}
                  </button>
                </div>
              ))}
            </div>
            {error && <p role="alert" className="mt-3 text-xs text-red-600">{error}</p>}
            <p className="mt-4 text-center text-[11px] text-slate-400">선택한 목소리는 나라별로 자동 저장돼요.</p>
          </div>
        </dialog>, document.body,
      )}
    </>
  );
}
