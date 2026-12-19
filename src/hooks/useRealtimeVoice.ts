import { brainLinked } from "@/lib/brainLinked";
import { evidenceAvailable, localReviewStream, watchEvidence } from "@/lib/evidenceRefresh";
import { containsContact, voiceSearchOutput } from "@/lib/voiceSearch";
import { useCallback, useEffect, useRef, useState } from "react";
import { beginVoiceRecording } from "@/lib/voiceRecording";
import type { VoiceDraft } from "@/lib/voiceRecording";

const CONNECT_URL =
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.
    VITE_REALTIME_CONNECT_URL || "/.netlify/functions/openai-realtime-connect";
const CONNECT_TIMEOUT_MS = 15_000;

export type RealtimeState =
  | "idle"
  | "connecting"
  | "connected"
  | "listening"
  | "speaking"
  | "error"
  | "unavailable";

interface RealtimeOptions {
  onSearchQuery: (query: string) => Promise<Record<string, unknown>>;
}

export function useRealtimeVoice({ onSearchQuery }: RealtimeOptions) {
  const [state, setState] = useState<RealtimeState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [transcript, setTranscript] = useState("");
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null);
  const recordingRef = useRef<ReturnType<typeof beginVoiceRecording> | null>(null);
  // No time limit on the call; the bar shows how long it has been running.
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const sessionStartedAtRef = useRef(0);
  const sessionTimerRef = useRef<number | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const connectingRef = useRef(false);
  const generationRef = useRef(0);
  const speechTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const handledCallsRef = useRef(new Set<string>());
  const sessionIdentityRef = useRef("");
  const startupStartedRef = useRef(0);
  const firstTranscriptRef = useRef(false);
  const firstPlaybackRef = useRef(false);

  const cleanup = useCallback(() => {
    generationRef.current += 1;
    recordingRef.current?.stop();
    recordingRef.current = null;
    if (sessionTimerRef.current !== null) window.clearInterval(sessionTimerRef.current);
    sessionTimerRef.current = null;
    sessionStartedAtRef.current = 0;
    abortRef.current?.abort();
    abortRef.current = null;
    connectingRef.current = false;
    if (speechTimerRef.current !== null) window.clearTimeout(speechTimerRef.current);
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    speechTimerRef.current = null;
    closeTimerRef.current = null;
    handledCallsRef.current.clear();
    sessionIdentityRef.current = "";
    firstTranscriptRef.current = false;
    firstPlaybackRef.current = false;

    try {
      dcRef.current?.close();
      pcRef.current?.close();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.srcObject = null;
      }
    } catch {
      // تجاهل أخطاء الإغلاق
    }

    dcRef.current = null;
    pcRef.current = null;
    streamRef.current = null;
    audioRef.current = null;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  // Loopback review only. The provider has already seen the previous
  // instructions and possibly a price. An invalidated transport cannot be
  // repaired by clearing the transcript. Close locally and never redial.
  useEffect(() => {
    if (!localReviewStream) return;
    return watchEvidence(() => {
      if (!connectingRef.current && !pcRef.current) return;
      recordingRef.current?.stop(true);
      recordingRef.current = null;
      cleanup();
      setTranscript("");
      setState("unavailable");
      setErrorMsg(evidenceAvailable()
        ? "اتغيّرت بيانات المراجعة. ابدأ جلسة جديدة علشان تستخدم التحديث."
        : "اتصال المراجعة انقطع. استنى رجوع التحقق قبل بدء جلسة جديدة.");
    });
  }, [cleanup]);

  const endImmediately = useCallback(() => {
    try {
      if (dcRef.current?.readyState === "open") dcRef.current.send(JSON.stringify({ type: "session.close", event_id: crypto.randomUUID() }));
    } finally {
      cleanup();
      setState("idle");
      setTranscript("");
    }
  }, [cleanup]);

  useEffect(() => {
    const closeOnLeave = () => endImmediately();
    // Background tabs on mobile can suspend timers. Close instead of leaving a paid session open.
    const closeWhenHidden = () => { if (document.hidden) closeOnLeave(); };
    window.addEventListener("pagehide", closeOnLeave);
    document.addEventListener("visibilitychange", closeWhenHidden);
    return () => {
      window.removeEventListener("pagehide", closeOnLeave);
      document.removeEventListener("visibilitychange", closeWhenHidden);
    };
  }, [endImmediately]);

  const sendFunctionOutput = useCallback(
    (dc: RTCDataChannel, callId: string, output: Record<string, unknown>) => {
      if (dc.readyState !== "open") return;
      dc.send(
        JSON.stringify({
          type: "response.item.create",
          event_id: crypto.randomUUID(),
          item: {
            type: "function_call_output",
            call_id: callId,
            output: JSON.stringify(output),
          },
        }),
      );
      dc.send(JSON.stringify({ type: "response.create", event_id: crypto.randomUUID() }));
    },
    [],
  );

  const connect = useCallback(async (): Promise<boolean> => {
    if (connectingRef.current) return false;
    if (localReviewStream && !evidenceAvailable()) {
      setState("unavailable");
      setErrorMsg("التحقق من بيانات المراجعة غير متاح.");
      return false;
    }
    if (typeof window === "undefined" || !window.isSecureContext) {
      setState("unavailable");
      setErrorMsg("المحادثة الصوتية محتاجة اتصال آمن HTTPS");
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
      setState("unavailable");
      return false;
    }

    connectingRef.current = true;
    setState("connecting");
    setErrorMsg("");

    let generation = 0;
    try {
      cleanup();
      connectingRef.current = true;
      generation = generationRef.current;
      const isCurrent = () => generation === generationRef.current;
      startupStartedRef.current = performance.now();
      console.debug("[voice-timing] startup_begin", { generation });

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (generation !== generationRef.current) { stream.getTracks().forEach(track => track.stop()); return false; }
      console.debug("[voice-timing] microphone_ready", { generation, elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
      streamRef.current = stream;
      closeTimerRef.current = window.setTimeout(() => {
        if (!sessionStartedAtRef.current) { endImmediately(); setErrorMsg("الاتصال أخد وقت طويل. جرّب تاني."); }
      }, 20_000);
      recordingRef.current = beginVoiceRecording(stream, setVoiceDraft);

      const pc = new RTCPeerConnection();
      pcRef.current = pc;

      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioEl.setAttribute("playsinline", "");
      audioRef.current = audioEl;
      pc.ontrack = (event) => {
        if (!isCurrent()) return;
        audioEl.srcObject = event.streams[0] || new MediaStream([event.track]);
        recordingRef.current?.addRemote(audioEl.srcObject as MediaStream);
        void audioEl.play().then(() => {
          if (!isCurrent() || firstPlaybackRef.current) return;
          firstPlaybackRef.current = true;
          console.debug("[voice-timing] first_playback_started", { generation, elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
        }).catch((error) => {
          if (!isCurrent()) return;
          console.warn("[voice] audio_playback_rejected", error instanceof Error ? error.name : "unknown");
          setErrorMsg("تعذر تشغيل صوت المساعد. اضغط على الصفحة ثم حاول مرة أخرى.");
        });
      };
      pc.onconnectionstatechange = () => {
        if (!isCurrent() || pc !== pcRef.current) return;
        if (["failed", "disconnected", "closed"].includes(pc.connectionState)) {
          cleanup();
          setState(pc.connectionState === "closed" ? "idle" : "unavailable");
        }
      };

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const dc = pc.createDataChannel("oai-events");
      dcRef.current = dc;
      dc.onopen = () => undefined;
      dc.onclose = () => { if (isCurrent() && dc === dcRef.current) setState((current) => (current === "idle" ? current : "unavailable")); };
      dc.onerror = () => {
        if (!isCurrent() || dc !== dcRef.current) return;
        setErrorMsg("حصلت مشكلة في الاتصال الصوتي");
        setState("error");
      };

      dc.onmessage = (event) => {
        if (!isCurrent() || dc !== dcRef.current) return;
        try {
          const msg = JSON.parse(event.data);

          const scheduleConnectedState = () => {
            if (speechTimerRef.current !== null) window.clearTimeout(speechTimerRef.current);
            speechTimerRef.current = window.setTimeout(() => {
              setState((current) => (current === "speaking" || current === "listening" ? "connected" : current));
            }, 900);
          };

          const handleFunctionCall = async (item: Record<string, unknown>) => {
            const callId = typeof item.call_id === "string" ? item.call_id : "";
            if (!callId) return;
            const callKey = `${sessionIdentityRef.current || generation}:${callId}`;
            if (handledCallsRef.current.has(callKey)) return;
            handledCallsRef.current.add(callKey);
            if (item.type === "function_call" && item.name === "prepare_lead_summary" && typeof item.call_id === "string") {
              try {
                recordingRef.current?.qualify(JSON.parse(String(item.arguments || "{}")));
                sendFunctionOutput(dc, item.call_id, { prepared: true, saved: false, next_step: "Client must review and submit the contact form after ending the call. Nothing has been sent." });
              } catch { sendFunctionOutput(dc, item.call_id, { error: "invalid_arguments" }); }
              return;
            }
            if (item.type !== "function_call" || item.name !== "search_properties") return;
            let args: Record<string, unknown> = {};
            try {
              args = JSON.parse(typeof item.arguments === "string" ? item.arguments : "{}");
            } catch {
              sendFunctionOutput(dc, callId, { ok: false, error: "invalid_arguments" });
              return;
            }

            const query = typeof args.query === "string" ? args.query.trim() : "";
            if (!query) {
              sendFunctionOutput(dc, callId, { ok: false, error: "missing_query" });
              return;
            }

            if (containsContact(query)) {
              sendFunctionOutput(dc, callId, {
                ok: false, error: "contact_in_query",
                instruction: "أعيدي البحث بمعايير العقار فقط من غير بيانات التواصل.",
              });
              return;
            }
            try {
              const payload = await onSearchQuery(query);
              if (!isCurrent() || dc !== dcRef.current) return;
              sendFunctionOutput(dc, callId, voiceSearchOutput(payload));
            } catch {
              if (!isCurrent() || dc !== dcRef.current) return;
              sendFunctionOutput(dc, callId, {
                ok: false,
                error: "inventory_unavailable",
                instruction: "تعذر تحميل المخزون الآن. قل للعميل إن البيانات غير متاحة مؤقتًا من غير ذكر مشاريع أو أسعار.",
              });
            }
          };

          switch (msg.type) {
            case "session.started":
              sessionIdentityRef.current = typeof msg.session_id === "string" ? msg.session_id : `generation:${generation}`;
              console.debug("[voice-timing] session_started", { generation, elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
              if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
              closeTimerRef.current = null;
              connectingRef.current = false;
              setState("connected");
              if (!sessionStartedAtRef.current) {
                sessionStartedAtRef.current = Date.now();
                setElapsedSeconds(0);
                sessionTimerRef.current = window.setInterval(() => {
                  setElapsedSeconds(Math.floor((Date.now() - sessionStartedAtRef.current) / 1000));
                }, 500);
              }
              break;
            case "session.input_transcript.delta":
              if (!firstTranscriptRef.current) {
                firstTranscriptRef.current = true;
                console.debug("[voice-timing] first_transcript_received", { generation, direction: "input", elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
              }
              if (typeof msg.delta === "string") recordingRef.current?.append("client",msg.delta);
              setState("listening");
              if (typeof msg.delta === "string") setTranscript(msg.delta);
              scheduleConnectedState();
              break;
            case "session.output_transcript.delta":
              if (!firstTranscriptRef.current) {
                firstTranscriptRef.current = true;
                console.debug("[voice-timing] first_transcript_received", { generation, direction: "output", elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
              }
              if (typeof msg.delta === "string") recordingRef.current?.append("assistant",msg.delta);
              setState("speaking");
              if (typeof msg.delta === "string") setTranscript(msg.delta);
              scheduleConnectedState();
              break;
            case "session.closed":
              cleanup();
              setState("idle");
              break;
            case "response.event": {
              const nested = msg.event;
              if (nested?.type === "response.output_item.done" && nested.item) {
                void handleFunctionCall(nested.item);
              }
              break;
            }
            case "error":
              setErrorMsg("حصلت مشكلة في المحادثة — جرّب تاني");
              setState("error");
              break;
          }
        } catch {
          // رسالة غير JSON
        }
      };

      const offer = await pc.createOffer();
      if (!isCurrent()) return false;
      await pc.setLocalDescription(offer);
      if (!isCurrent()) return false;

      await new Promise<void>((resolve) => {
        if (pc.iceGatheringState === "complete") return resolve();
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          pc.removeEventListener("icegatheringstatechange", onChange);
          resolve();
        };
        const onChange = () => {
          if (pc.iceGatheringState === "complete") finish();
        };
        pc.addEventListener("icegatheringstatechange", onChange);
        window.setTimeout(finish, 3_000);
      });
      if (!isCurrent()) return false;
      console.debug("[voice-timing] ice_ready", { generation, elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });

      const sdpOffer = pc.localDescription?.sdp;
      if (!sdpOffer) throw new Error("no-sdp");

      const controller = new AbortController();
      abortRef.current = controller;
      const timeout = window.setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
      const response = await fetch(CONNECT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: sdpOffer,
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeout));
      if (!isCurrent()) return false;

      const responseText = await response.text();
      if (!isCurrent()) return false;
      if (!response.ok) throw new Error(`connect ${response.status}: ${responseText.slice(0, 120)}`);
      if (brainLinked && !["X-Brain-Version", "X-Brain-Sequence"].every(header => {
        const value = response.headers.get(header);
        return value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
      })) throw new Error("missing brain activation");
      const result = JSON.parse(responseText);
      const answerSdp = result?.transport?.sdp;
      if (typeof answerSdp !== "string" || !answerSdp.trimStart().startsWith("v=0")) {
        throw new Error("bad-answer");
      }

      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
      if (!isCurrent()) return false;
      console.debug("[voice-timing] remote_description_ready", { generation, elapsed_ms: Math.round(performance.now() - startupStartedRef.current) });
      return true;
    } catch (error: unknown) {
      if (generation !== generationRef.current) return false;
      cleanup();
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setState("error");
        setErrorMsg("اسمح بالمايكروفون من إعدادات المتصفح الأول");
      } else if (name === "NotFoundError") {
        setState("error");
        setErrorMsg("مفيش مايكروفون متاح على الجهاز");
      } else {
        setState("unavailable");
      }
      return false;
    }
  }, [cleanup, endImmediately, onSearchQuery, sendFunctionOutput]);

  return { state, errorMsg, transcript, elapsedSeconds, voiceDraft, clearVoiceDraft: () => setVoiceDraft(null), connect, disconnect: endImmediately };
}
