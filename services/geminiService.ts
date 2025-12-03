
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { CharacterAnalysis, GeneratedChunk, ScriptChunk, VoiceId, MediaFile } from "../types";

const SAMPLE_RATE = 24000; // Gemini TTS Standard Sample Rate

// Helper: Convert Base64 string to Uint8Array
const base64ToBytes = (base64: string): Uint8Array => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

// Helper: Convert Raw PCM 16-bit data to AudioBuffer
const pcmToAudioBuffer = (
  data: Uint8Array,
  ctx: AudioContext
): AudioBuffer => {
  const numChannels = 1;
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const frameCount = dataInt16.length;
  const buffer = ctx.createBuffer(numChannels, frameCount, SAMPLE_RATE);
  const channelData = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    channelData[i] = dataInt16[i] / 32768.0;
  }
  return buffer;
};

// Helper: Convert AudioBuffer to WAV Blob for download
export const bufferToWave = (abuffer: AudioBuffer): Blob => {
  const numOfChan = abuffer.numberOfChannels;
  const length = abuffer.length * numOfChan * 2 + 44;
  const buffer = new ArrayBuffer(length);
  const view = new DataView(buffer);
  const channels = [];
  let i;
  let sample;
  let offset = 0;
  let pos = 0;

  // write WAVE header
  setUint32(0x46464952); // "RIFF"
  setUint32(length - 8); // file length - 8
  setUint32(0x45564157); // "WAVE"

  setUint32(0x20746d66); // "fmt " chunk
  setUint32(16); // length = 16
  setUint16(1); // PCM (uncompressed)
  setUint16(numOfChan);
  setUint32(abuffer.sampleRate);
  setUint32(abuffer.sampleRate * 2 * numOfChan); // avg. bytes/sec
  setUint16(numOfChan * 2); // block-align
  setUint16(16); // 16-bit (hardcoded in this app)

  setUint32(0x61746164); // "data" - chunk
  setUint32(length - pos - 4); // chunk length

  // write interleaved data
  for (i = 0; i < abuffer.numberOfChannels; i++)
    channels.push(abuffer.getChannelData(i));

  while (pos < abuffer.length) {
    for (i = 0; i < numOfChan; i++) {
      // clamp
      sample = Math.max(-1, Math.min(1, channels[i][pos])); 
      // scale to 16-bit signed int
      sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0; 
      view.setInt16(offset, sample, true);
      offset += 2;
    }
    pos++;
  }

  return new Blob([buffer], { type: "audio/wav" });

  function setUint16(data: any) {
    view.setUint16(offset, data, true);
    offset += 2;
  }
  function setUint32(data: any) {
    view.setUint32(offset, data, true);
    offset += 4;
  }
};

export const previewVoice = async (voiceId: VoiceId): Promise<AudioBuffer> => {
    if (!process.env.API_KEY) throw new Error("API Key missing");
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: `Hello, I am ${voiceId}. Ready to perform.` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceId },
            },
          },
        },
      });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) throw new Error("Failed to generate preview");
    
    return pcmToAudioBuffer(base64ToBytes(base64Audio), audioContext);
}

export const analyzeCharacterScript = async (
  characterName: string,
  characterInfo: string,
  voiceCharacteristics: string,
  fullScript: string,
  modelName: string = "gemini-2.5-flash",
  mediaFiles: MediaFile[] = [],
  targetVoiceId?: VoiceId
): Promise<CharacterAnalysis> => {
  if (!process.env.API_KEY) throw new Error("API Key missing");
  
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const systemInstruction = `
    You are an expert Voice Director and Casting Agent.
    
    Your Goal:
    1. Read the provided 'Screenplay'.
    2. Extract ALL lines spoken by the character '${characterName}'. 
    3. If the character speaks in multiple places separated by other characters or significant scene changes, treat these as separate 'Chunks'.
    4. For EACH Chunk:
       - Analyze the specific emotional context of those lines based on the scene.
       - Consider the User's 'Character Info' and 'Voice Characteristics'.
       ${mediaFiles.length > 0 ? "- Analyze the provided visual media (images/videos) for additional context on lighting, atmosphere, and character emotion to inform the delivery." : ""}
       - Write a specific 'Director Note' explaining how the line should be delivered (e.g., "Whispered with intense fear," "Shouted with joy").
       - Format the 'text' for TTS (e.g., spelling out numbers if needed).
       ${targetVoiceId ? `- Assign the Voice ID '${targetVoiceId}' to all chunks.` : `- Select the BEST matching Voice ID from: Puck, Charon, Kore, Fenrir, Zephyr.`}

    Return JSON:
    {
      "characterName": string,
      "chunks": [
        {
          "id": number,
          "text": string,
          "voiceId": VoiceId,
          "directorNote": string
        }
      ]
    }
  `;

  const promptText = `
    CHARACTER NAME: ${characterName}
    CHARACTER INFO: ${characterInfo}
    VOICE CHARACTERISTICS: ${voiceCharacteristics}

    SCREENPLAY:
    ${fullScript}
  `;

  // Construct request parts
  const parts: any[] = [{ text: promptText }];
  
  // Add all media files
  mediaFiles.forEach(file => {
      parts.unshift({
          inlineData: {
              data: file.data,
              mimeType: file.mimeType
          }
      });
  });

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [{ parts: parts }],
    config: {
      systemInstruction: systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          characterName: { type: Type.STRING },
          chunks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.INTEGER },
                text: { type: Type.STRING },
                voiceId: { type: Type.STRING }, 
                directorNote: { type: Type.STRING }
              },
              required: ["id", "text", "voiceId", "directorNote"]
            }
          }
        },
        required: ["characterName", "chunks"],
      },
    },
  });

  const text = response.text;
  if (!text) throw new Error("No analysis returned");
  
  return JSON.parse(text) as CharacterAnalysis;
};

export const generateAudioForChunks = async (
  chunks: ScriptChunk[]
): Promise<GeneratedChunk[]> => {
  if (!process.env.API_KEY) throw new Error("API Key missing");

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

  const results = await Promise.all(chunks.map(async (chunk) => {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: chunk.text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chunk.voiceId },
            },
          },
          // Inject director notes into system instruction for context if needed? 
          // Currently, TTS API doesn't take 'instruction' easily in generateContent like this, 
          // but the text itself is what's synthesized. 
          // Future: We could use prompt engineering to 'act' the text, but currently standard TTS is used.
          // For now, we rely on the prompt text being well-formatted by the analysis step.
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) throw new Error(`No audio generated for chunk ${chunk.id}`);

      const rawBytes = base64ToBytes(base64Audio);
      const audioBuffer = pcmToAudioBuffer(rawBytes, audioContext);

      return {
        ...chunk,
        audioBuffer
      } as GeneratedChunk;

    } catch (error) {
      console.error(`Failed to generate audio for chunk ${chunk.id}`, error);
      throw error;
    }
  }));
  
  return results;
};
