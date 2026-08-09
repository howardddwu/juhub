/**
 * 语音朗读封装（Web Speech API）：全站共用，语速/声音偏好存本地，跨工具记住同一份设置。
 */

const RATE_KEY = 'juhub.tts.rate';
const VOICE_KEY = 'juhub.tts.voice';

export interface SpeakOptions {
  /** 语速，1 为正常速度 */
  rate?: number;
  /** 指定语音的 voiceURI，不传则用系统默认中文语音 */
  voiceURI?: string;
}

/** 语音朗读是否可用 */
export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** 设备上可用的中文语音（普通话 / 国语 / 粤语等，取决于系统安装了哪些语音包） */
export function getZhVoices(): SpeechSynthesisVoice[] {
  if (!ttsSupported()) return [];
  return window.speechSynthesis.getVoices().filter((v) => /^(zh|cmn|yue)/i.test(v.lang));
}

/** 朗读一段文字（中文），调用前会先取消上一次朗读 */
export function speak(text: string, opts: SpeakOptions = {}, onEnd?: () => void): void {
  if (!ttsSupported()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'zh-CN';
  utter.rate = opts.rate ?? 1;
  if (opts.voiceURI) {
    const voice = window.speechSynthesis.getVoices().find((v) => v.voiceURI === opts.voiceURI);
    if (voice) utter.voice = voice;
  }
  if (onEnd) utter.onend = onEnd;
  window.speechSynthesis.speak(utter);
}

export function stopSpeaking(): void {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

/** 读取上次保存的语速 / 声音偏好（没设置过就用默认速度 + 系统默认声音） */
export function getSavedTtsOpts(): SpeakOptions {
  const rate = Number(localStorage.getItem(RATE_KEY)) || 1;
  const voiceURI = localStorage.getItem(VOICE_KEY) ?? undefined;
  return { rate, voiceURI };
}

export function saveTtsRate(rate: number): void {
  localStorage.setItem(RATE_KEY, String(rate));
}

export function saveTtsVoice(voiceURI: string): void {
  localStorage.setItem(VOICE_KEY, voiceURI);
}
