import { useRef, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { tr, isLang, speechTag } from '../i18n';
import { useSettingsStore } from '../store/useSettingsStore';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

/** The phone recognises speech itself; the desktop (web/Electron) has no recogniser and uses the keyboard. */
export const DICTATION_SUPPORTED = Platform.OS !== 'web';

// Continuous recognition keeps listening through pauses; Android supports it from 13 (API 33).
const CONTINUOUS = Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) >= 33);
// With continuous recognition we decide when the user is done: after this much silence.
const SILENCE_MS = 3000;
const MAX_MS = 120000;

// Recognition events are global, so only the screen that started the current dictation reacts to them.
let activeOwner: object | null = null;

interface Options {
  /** Everything heard so far in this dictation, updated while the user speaks. */
  onPartial?: (heard: string) => void;
  /** Called once when the user has finished speaking, with everything heard (non-empty). */
  onFinal?: (heard: string) => void;
  onError?: (message: string) => void;
}

/** Adds a finished segment to the text, unless the recogniser repeated what it had already given. */
function appendSegment(done: string, segment: string): string {
  const s = segment.trim();
  if (!s) return done;
  if (!done) return s;
  // Some recognisers return the whole utterance again rather than only the new part.
  if (s.toLowerCase().startsWith(done.toLowerCase())) return s;
  if (done.toLowerCase().endsWith(s.toLowerCase())) return done;
  return `${done} ${s}`;
}

export function useDictation({ onPartial, onFinal, onError }: Options) {
  const owner = useRef({}).current;
  const doneRef = useRef('');    // finished segments of this dictation
  const liveRef = useRef('');    // the segment being spoken right now
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [listening, setListening] = useState(false);
  const mine = () => activeOwner === owner;

  const clearTimers = () => {
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    if (maxTimer.current) clearTimeout(maxTimer.current);
    silenceTimer.current = maxTimer.current = null;
  };
  const armSilenceTimer = () => {
    if (!CONTINUOUS) return;
    if (silenceTimer.current) clearTimeout(silenceTimer.current);
    silenceTimer.current = setTimeout(() => { if (mine()) ExpoSpeechRecognitionModule.stop(); }, SILENCE_MS);
  };
  const heard = () => appendSegment(doneRef.current, liveRef.current);

  useSpeechRecognitionEvent('start', () => {
    if (!mine()) return;
    setListening(true);
    armSilenceTimer();
  });
  useSpeechRecognitionEvent('result', event => {
    if (!mine()) return;
    const segment = event.results[0]?.transcript ?? '';
    if (event.isFinal) {
      doneRef.current = appendSegment(doneRef.current, segment);
      liveRef.current = '';
    } else {
      liveRef.current = segment;
    }
    onPartial?.(heard());
    armSilenceTimer();
  });
  useSpeechRecognitionEvent('end', () => {
    if (!mine()) return;
    activeOwner = null;
    clearTimers();
    setListening(false);
    const text = heard();
    if (text) onFinal?.(text);
  });
  useSpeechRecognitionEvent('error', event => {
    if (!mine()) return;
    // A pause with nothing recognised yet is not worth an error if something was already said.
    if ((event.error === 'no-speech' || event.error === 'speech-timeout') && heard()) return;
    clearTimers();
    setListening(false);
    activeOwner = null;
    if (event.error === 'aborted') return;
    onError?.(errorText(event.error));
  });

  // Stop listening when the screen or sheet goes away.
  useEffect(() => () => {
    clearTimers();
    if (mine()) { activeOwner = null; ExpoSpeechRecognitionModule.abort(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    if (!DICTATION_SUPPORTED) return;
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) { onError?.(errorText('not-allowed')); return; }
      if (activeOwner && activeOwner !== owner) ExpoSpeechRecognitionModule.abort();
      activeOwner = owner;
      doneRef.current = '';
      liveRef.current = '';
      clearTimers();
      maxTimer.current = setTimeout(() => { if (mine()) ExpoSpeechRecognitionModule.stop(); }, MAX_MS);
      // Speech language: the user's choice, by default the interface language. «auto» lets the
      // recogniser switch between Russian and English within one phrase (Android 14+, Google).
      const s = useSettingsStore.getState().settings;
      const voice = s.voiceLanguage ?? (isLang(s.language) ? s.language : 'ru');
      const lang = voice === 'auto' ? 'ru-RU' : speechTag(voice);
      ExpoSpeechRecognitionModule.start({
        lang,
        interimResults: true,
        maxAlternatives: 1,
        continuous: CONTINUOUS,
        // Without continuous mode, at least let the recogniser wait out short pauses.
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS,
          ...(voice === 'auto'
            ? { EXTRA_ENABLE_LANGUAGE_SWITCH: 'balanced' as const, EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES: ['ru-RU', 'en-US'] }
            : {}),
        },
      });
    } catch {
      activeOwner = null;
      clearTimers();
      onError?.(tr('Не удалось включить распознавание речи.'));
    }
  };

  const stop = () => { if (mine()) ExpoSpeechRecognitionModule.stop(); };
  const abort = () => {
    if (!mine()) return;
    activeOwner = null;
    clearTimers();
    setListening(false);
    ExpoSpeechRecognitionModule.abort();
  };

  return { listening, start, stop, abort, supported: DICTATION_SUPPORTED };
}

function errorText(code: string): string {
  switch (code) {
    case 'no-speech':
    case 'speech-timeout': return tr('Ничего не услышал. Нажмите на микрофон и скажите ещё раз.');
    case 'not-allowed': return tr('Нет доступа к микрофону. Разрешите его в настройках телефона.');
    case 'network': return tr('Нет интернета для распознавания речи.');
    case 'language-not-supported': return tr('На телефоне не установлен русский язык для распознавания речи (Google).');
    default: return tr('Не удалось распознать речь. Попробуйте ещё раз или введите текст.');
  }
}
