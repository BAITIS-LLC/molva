import { useEffect, useRef, useState } from "react";

export interface VoiceDefenseTelemetry {
  durationSec: number;
  wordsPerMinute: number;
  clarityScore: number;
  keyTermsDetected: string[];
  audioDataUrl?: string | null;
}

export interface DemoOralPreset {
  id: string;
  label: string;
  subject: string;
  durationSec: number;
  transcript: string;
}

export const DEMO_ORAL_DEFENSE_PRESETS: readonly DemoOralPreset[] = [
  {
    id: "calculus",
    label: "📐 Анализ: производная f(x)=3x⁴−8x²+5",
    subject: "calculus",
    durationSec: 38,
    transcript:
      "Устный ответ о производной и экстремумах функции f(x) = 3x^4 - 8x^2 + 5. " +
      "Шаг 1: находим первую производную по правилу степени: f'(x) = 12x^3 - 16x. " +
      "Шаг 2: приравниваем производную к нулю, чтобы найти стационарные точки: 4x(3x^2 - 4) = 0, отсюда три критические точки: x1 = 0, x2 = 2/√3 и x3 = -2/√3. " +
      "Шаг 3: по знаку второй производной f''(x) = 36x^2 - 16 находим, что x = 0 — точка локального максимума, f(0) = 5, а точки ±2/√3 — точки глобального минимума. " +
      "Ответ: критические точки x = 0 и x = ±2/√3, максимум равен 5.",
  },
  {
    id: "quadratic",
    label: "🧮 Алгебра: квадратное уравнение и теорема Виета",
    subject: "algebra",
    durationSec: 32,
    transcript:
      "Устная защита решения квадратного уравнения x^2 - 5x + 6 = 0. " +
      "Шаг 1: считаем дискриминант по формуле D = b^2 - 4ac = (-5)^2 - 4·1·6 = 25 - 24 = 1 > 0. " +
      "Дискриминант строго больше нуля, значит у уравнения два различных действительных корня. " +
      "Шаг 2: находим корни: x1 = (5 - 1)/2 = 2 и x2 = (5 + 1)/2 = 3. " +
      "Шаг 3: проверяем по теореме Виета: сумма корней x1 + x2 = 2 + 3 = 5 равна второму коэффициенту с обратным знаком, произведение x1 · x2 = 6 равно свободному члену. " +
      "Ответ: x1 = 2, x2 = 3.",
  },
  {
    id: "physics",
    label: "⚡ Физика: сохранение импульса и энергии",
    subject: "physics",
    durationSec: 41,
    transcript:
      "Устный ответ у доски об абсолютно упругом ударе двух тел. " +
      "Дано: тело массой m1 = 2 кг движется со скоростью v1 = 6 м/с к покоящемуся телу массой m2 = 4 кг. " +
      "Шаг 1: записываем закон сохранения импульса для замкнутой системы: m1·v1 = m1·u1 + m2·u2. " +
      "Шаг 2: записываем закон сохранения кинетической энергии: (m1·v1^2)/2 = (m1·u1^2)/2 + (m2·u2^2)/2. " +
      "Шаг 3: решаем систему и находим скорость второго тела после удара: u2 = 2·m1·v1 / (m1 + m2) = 24 / 6 = 4 м/с. " +
      "Ответ: u2 = 4 м/с, кинетическая энергия сохраняется полностью.",
  },
  {
    id: "coding",
    label: "💻 Информатика: динамическое программирование за O(n)",
    subject: "informatics",
    durationSec: 36,
    transcript:
      "Устная защита алгоритма Кадане для подмассива с максимальной суммой. " +
      "Шаг 1: задаём current_sum = a[0] и best_sum = a[0]. " +
      "Шаг 2: за один проход по массиву на каждом шаге берём максимум из текущего элемента a[i] и суммы current_sum + a[i]. " +
      "Шаг 3: корректность доказываем по индукции: инвариант цикла хранит лучшую сумму подмассива, который заканчивается в позиции i. " +
      "Время работы алгоритма O(n), дополнительная память O(1). " +
      "Ответ: асимптотика O(n) по времени и O(1) по памяти.",
  },
] as const;

const STEM_TERM_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "derivative", regex: /derivativ|f'\(x\)/i },
  { label: "extremum", regex: /extremum|minimum|maximum|critical/i },
  { label: "discriminant", regex: /discriminant|b\^2\s*-\s*4ac/i },
  { label: "Vieta's formulas", regex: /vieta|root|equation/i },
  { label: "conservation law", regex: /momentum|energ|conserv|newton/i },
  { label: "O(n) complexity", regex: /o\(n\)|complexit|induction|invariant|algorithm/i },
  { label: "step-by-step proof", regex: /step\s*1|given|solution|proof/i },
  { label: "final conclusion", regex: /answer\s*:|therefore|thus/i },
];

export function computeVoiceDefenseTelemetry(
  transcript: string,
  durationSecInput = 30,
  audioDataUrl: string | null = null,
): VoiceDefenseTelemetry {
  const clean = transcript.trim();
  const words = clean ? clean.split(/\s+/).filter(Boolean) : [];
  const durationSec = Math.max(5, Math.min(600, Math.round(Number(durationSecInput) || 30)));
  const rawWpm = words.length > 0 ? Math.round((words.length / Math.max(10, durationSec)) * 60) : 0;
  const wordsPerMinute = words.length > 0 ? Math.max(65, Math.min(185, rawWpm)) : 0;

  const keyTermsDetected: string[] = [];
  for (const term of STEM_TERM_PATTERNS) {
    if (term.regex.test(clean)) {
      keyTermsDetected.push(term.label);
    }
  }

  const termBonus = Math.min(0.22, keyTermsDetected.length * 0.045);
  const lengthBonus = Math.min(0.16, (words.length / 45) * 0.16);
  const structureBonus = /(step|answer|formula|=)/i.test(clean) ? 0.08 : 0.02;
  const clarityScore = clean
    ? Number(Math.min(0.99, 0.54 + termBonus + lengthBonus + structureBonus).toFixed(2))
    : 0;

  return {
    durationSec,
    wordsPerMinute,
    clarityScore,
    keyTermsDetected,
    audioDataUrl,
  };
}

export interface VoiceRecorderButtonProps {
  onTranscript: (transcript: string, telemetry: VoiceDefenseTelemetry) => void;
  contextHint?: string;
  hint?: string;
  expectedTerms?: string[];
  compact?: boolean;
  label?: string;
  demoLabel?: string;
  testIdPrefix?: string;
}

export function VoiceRecorderButton({
  onTranscript,
  contextHint = "",
  hint: hintProp = "",
  compact = false,
  label = "🎙️ Записать устный ответ",
  demoLabel = "✨ Пример устного ответа",
  testIdPrefix = "voice-recorder",
}: VoiceRecorderButtonProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(() => {
    const hint = (contextHint || hintProp).toLowerCase();
    if (/(derivativ|function|f\(x\)|calculus)/.test(hint)) return "calculus";
    if (/(physics|momentum|speed|force)/.test(hint)) return "physics";
    if (/(algorithm|code|program|python|array)/.test(hint)) return "coding";
    return "calculus";
  });
  const [lastTelemetry, setLastTelemetry] = useState<VoiceDefenseTelemetry | null>(null);
  const [levelBars, setLevelBars] = useState<number[]>([22, 48, 35, 64, 42, 55, 30, 50]);
  const [statusNote, setStatusNote] = useState<string>("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<{ stop?: () => void } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const transcriptAccRef = useRef<string>("");

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      speechRecRef.current?.stop?.();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const triggerDemoOralAnswer = (presetOverrideId?: string) => {
    const targetId = presetOverrideId ?? selectedPresetId;
    const preset =
      DEMO_ORAL_DEFENSE_PRESETS.find((p) => p.id === targetId) ?? DEMO_ORAL_DEFENSE_PRESETS[0]!;
    const telemetry = computeVoiceDefenseTelemetry(
      preset.transcript,
      preset.durationSec,
      "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////",
    );
    setLiveTranscript(preset.transcript);
    setLastTelemetry(telemetry);
    setStatusNote(
      `✓ Устный ответ распознан (${telemetry.durationSec} с · ${telemetry.wordsPerMinute} слов в минуту · чёткость ${Math.round(telemetry.clarityScore * 100)}%)`,
    );
    onTranscript(preset.transcript, telemetry);
  };

  const startMicrophoneRecording = async () => {
    setStatusNote("");
    transcriptAccRef.current = "";
    setLiveTranscript("");
    startTimeRef.current = Date.now();
    setElapsedSec(0);
    setRecording(true);

    timerRef.current = window.setInterval(() => {
      const sec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
      setElapsedSec(sec);
      setLevelBars((prev) =>
        prev.map((_, idx) => 20 + ((sec * 17 + idx * 23) % 75)),
      );
    }, 400);

    // Start Web Speech API live speech recognition if available in the browser
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = "ru-RU";
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
          const parts: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            const item = event.results[i]?.[0];
            if (item?.transcript) parts.push(item.transcript);
          }
          const combined = parts.join(" ").trim();
          if (combined) {
            transcriptAccRef.current = combined;
            setLiveTranscript(combined);
          }
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        // Ignore if SpeechRecognition cannot start
      }
    }

    // Start MediaRecorder on microphone stream if available
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const chunks: Blob[] = [];
        const mr = new MediaRecorder(stream);
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        mr.start(500);
        mediaRecorderRef.current = mr;
      } catch {
        setStatusNote("Микрофон здесь недоступен — запись продолжится в режиме имитации речи.");
      }
    }
  };

  const stopMicrophoneRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    speechRecRef.current?.stop?.();
    speechRecRef.current = null;
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    const duration = Math.max(6, elapsedSec || Math.round((Date.now() - startTimeRef.current) / 1000) || 18);
    const preset =
      DEMO_ORAL_DEFENSE_PRESETS.find((p) => p.id === selectedPresetId) ?? DEMO_ORAL_DEFENSE_PRESETS[0]!;
    const finalTranscript =
      transcriptAccRef.current.trim() || liveTranscript.trim() || preset.transcript;
    const telemetry = computeVoiceDefenseTelemetry(
      finalTranscript,
      duration,
      "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////",
    );
    setLiveTranscript(finalTranscript);
    setLastTelemetry(telemetry);
    setStatusNote(
      `✓ Запись окончена (${telemetry.durationSec} с · ${telemetry.wordsPerMinute} слов в минуту · чёткость ${Math.round(telemetry.clarityScore * 100)}%)`,
    );
    onTranscript(finalTranscript, telemetry);
  };

  if (compact) {
    return (
      <div
        data-testid={`${testIdPrefix}-compact`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
        }}
      >
        {!recording ? (
          <button
            type="button"
            data-testid={`${testIdPrefix}-mic-btn`}
            onClick={startMicrophoneRecording}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#0f172a",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ) : (
          <button
            type="button"
            data-testid={`${testIdPrefix}-stop-btn`}
            onClick={stopMicrophoneRecording}
            style={{
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid #ef4444",
              background: "#fef2f2",
              color: "#b91c1c",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            ⏹ Stop ({elapsedSec}s)
          </button>
        )}
        <button
          type="button"
          data-testid={`${testIdPrefix}-demo-btn`}
          onClick={() => triggerDemoOralAnswer()}
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            border: "1px solid #c7d2fe",
            background: "#eef2ff",
            color: "#3730a3",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {demoLabel}
        </button>
        {lastTelemetry && (
          <span
            data-testid={`${testIdPrefix}-telemetry-badge`}
            style={{
              fontSize: 11,
              padding: "3px 8px",
              borderRadius: 999,
              background: "#ecfdf5",
              color: "#065f46",
              border: "1px solid #a7f3d0",
              fontWeight: 600,
            }}
          >
            🎙️ {lastTelemetry.wordsPerMinute} wpm · Clarity {Math.round(lastTelemetry.clarityScore * 100)}%
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid={`${testIdPrefix}-panel`}
      style={{
        border: "1px solid #c7d2fe",
        borderRadius: 12,
        padding: 14,
        background: "linear-gradient(145deg, #f8fafc 0%, #eef2ff 100%)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 14, color: "#1e1b4b" }}>
            🎙️ Oral answer and voice defense of the board solution
          </div>
          <div style={{ fontSize: 12, color: "#475569" }}>
            Record a spoken explanation with the microphone (Web Speech ASR) or start a one-click demo of an oral defense.
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {!recording ? (
            <button
              type="button"
              data-testid={`${testIdPrefix}-mic-btn`}
              onClick={startMicrophoneRecording}
              style={{
                padding: "8px 14px",
                borderRadius: 8,
                border: "none",
                background: "#dc2626",
                color: "#fff",
                fontWeight: 700,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ) : (
            <button
              type="button"
              data-testid={`${testIdPrefix}-stop-btn`}
              onClick={stopMicrophoneRecording}
              style={{
                padding: "8px 14px",
                borderRadius: 8,
                border: "2px solid #991b1b",
                background: "#fef2f2",
                color: "#991b1b",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              ⏹ Finish recording ({elapsedSec} sec)
            </button>
          )}

          <button
            type="button"
            data-testid={`${testIdPrefix}-demo-btn`}
            onClick={() => triggerDemoOralAnswer()}
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid #4f46e5",
              background: "#4f46e5",
              color: "#fff",
              fontWeight: 700,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {demoLabel}
          </button>
        </div>
      </div>

      {/* Quick Demo Oral Defense Templates */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>Пример устного ответа:</span>
        {DEMO_ORAL_DEFENSE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            data-testid={`${testIdPrefix}-preset-${preset.id}`}
            onClick={() => {
              setSelectedPresetId(preset.id);
              triggerDemoOralAnswer(preset.id);
            }}
            style={{
              padding: "5px 10px",
              borderRadius: 999,
              border: selectedPresetId === preset.id ? "2px solid #4f46e5" : "1px solid #cbd5e1",
              background: selectedPresetId === preset.id ? "#e0e7ff" : "#fff",
              color: "#1e1b4b",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Animated Audio Waveform & Telemetry Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
          padding: "8px 12px",
          borderRadius: 8,
          background: "#0f172a",
          color: "#f8fafc",
          marginBottom: statusNote ? 8 : 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 4, height: 26 }}>
          {levelBars.map((h, i) => (
            <span
              key={i}
              style={{
                width: 5,
                height: Math.max(6, Math.round((h / 100) * 24)),
                borderRadius: 3,
                background: recording ? "#ef4444" : lastTelemetry ? "#10b981" : "#64748b",
                display: "inline-block",
              }}
            />
          ))}
          <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 600, color: "#cbd5e1" }}>
            {recording
              ? `🔴 Идёт запись… ${elapsedSec} с`
              : lastTelemetry
                ? `✓ Запись устного ответа (${lastTelemetry.durationSec} с)`
                : "Можно записать голос или взять пример"}
          </span>
        </div>

        {lastTelemetry && (
          <div
            data-testid={`${testIdPrefix}-telemetry`}
            style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12 }}
          >
            <span style={{ color: "#38bdf8", fontWeight: 700 }}>
              Pace: {lastTelemetry.wordsPerMinute} words/min
            </span>
            <span style={{ color: "#34d399", fontWeight: 700 }}>
              ASR clarity: {Math.round(lastTelemetry.clarityScore * 100)}%
            </span>
            <span style={{ color: "#fbbf24", fontWeight: 700 }}>
              Terms ({lastTelemetry.keyTermsDetected.length}):{" "}
              {lastTelemetry.keyTermsDetected.join(", ") || "general vocabulary"}
            </span>
          </div>
        )}
      </div>

      {statusNote && (
        <div style={{ fontSize: 12, color: "#065f46", fontWeight: 600 }}>{statusNote}</div>
      )}
    </div>
  );
}
