
export enum VoiceId {
  Puck = 'Puck',
  Charon = 'Charon',
  Kore = 'Kore',
  Fenrir = 'Fenrir',
  Zephyr = 'Zephyr',
}

export interface MediaFile {
  id: string;
  data: string;
  mimeType: string;
  name: string;
}

export interface ScriptChunk {
  id: number;
  text: string;
  voiceId: VoiceId;
  directorNote: string;
}

export interface CharacterAnalysis {
  characterName: string;
  chunks: ScriptChunk[];
}

export interface GeneratedChunk extends ScriptChunk {
  audioBuffer: AudioBuffer;
}

export interface AudioState {
  buffer: AudioBuffer | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}
