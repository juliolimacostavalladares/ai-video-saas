import fs from 'fs';
import path from 'path';

export interface TTSOptions {
  voice?: string;
  stability?: number;
  similarity_boost?: number;
  style?: number;
}

export async function generateTTS(
  text: string,
  options: TTSOptions = {}
): Promise<Buffer> {
  console.log(`[TTS] Gerando áudio para: "${text.substring(0, 50)}..."`);
  
  // Se o texto estiver vazio ou muito curto, retornar áudio silencioso
  if (!text || text.trim().length < 3) {
    console.log('[TTS] Texto muito curto, gerando áudio silencioso');
    return await generateSilentAudio(1);
  }
  
  try {
    // Usar node-tts para gerar áudio gratuito
    const audioBuffer = await generateFreeTTS(text, options);
    return audioBuffer;
  } catch (error) {
    console.warn('Erro no TTS gratuito, usando fallback:', error);
    // Fallback para áudio silencioso
    const duration = Math.max(1, text.length / 10);
    return await generateSilentAudio(duration);
  }
}

// Gerar TTS usando síntese de voz do sistema (gratuito)
async function generateFreeTTS(text: string, options: TTSOptions): Promise<Buffer> {
  // Por enquanto, retornar áudio silencioso como fallback
  // TODO: Implementar TTS real quando necessário
  const duration = Math.max(1, text.length / 10);
  return await generateSilentAudio(duration);
}

// Gerar áudio silencioso com duração baseada no texto (fallback)
async function generateSilentAudio(durationSeconds: number): Promise<Buffer> {
  console.log(`[TTS] Gerando áudio silencioso de ${durationSeconds.toFixed(1)}s`);
  
  // Criar um buffer de áudio silencioso em WAV
  const sampleRate = 22050;
  const channels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = Math.floor(sampleRate * durationSeconds) * blockAlign;
  const fileSize = 44 + dataSize;
  
  // Header WAV
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(fileSize - 8, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  
  // Dados silenciosos
  const silentData = Buffer.alloc(dataSize, 0);
  
  return Buffer.concat([header, silentData]);
}

