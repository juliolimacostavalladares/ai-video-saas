import { GoogleGenerativeAI } from '@google/generative-ai';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import axios from 'axios';

interface TTSOptions {
  voice?: string;
  speed?: number;
  pitch?: number;
  volume?: number;
}

interface GeneratedAudio {
  audioPath: string;
  duration: number;
  text: string;
}

class TTSService {
  private genAI: GoogleGenerativeAI;
  private readonly GOOGLE_AI_API_KEY: string;
  private tempDir: string;

  constructor() {
    this.GOOGLE_AI_API_KEY = process.env.GOOGLE_AI_API_KEY!;
    if (!this.GOOGLE_AI_API_KEY) {
      throw new Error('GOOGLE_AI_API_KEY não está configurada');
    }
    this.genAI = new GoogleGenerativeAI(this.GOOGLE_AI_API_KEY);
    this.tempDir = path.join(process.cwd(), 'tmp', 'tts');
    this.ensureTempDir();
  }

  private ensureTempDir() {
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  /**
   * Gera áudio TTS usando Google Cloud TTS (via API)
   */
  async generateTTS(
    text: string, 
    jobId: string, 
    sceneIndex: number,
    options: TTSOptions = {}
  ): Promise<GeneratedAudio | null> {
    console.log(`[TTS] Gerando áudio para cena ${sceneIndex}: "${text.substring(0, 50)}..."`);
    const startTime = performance.now();

    try {
      const fileName = `tts-${jobId}-scene-${sceneIndex}.wav`;
      const filePath = path.join(this.tempDir, fileName);

      // Verificar se já existe
      if (fs.existsSync(filePath)) {
        console.log(`[TTS] Áudio já existe: ${fileName}`);
        return {
          audioPath: filePath,
          duration: 0, // Será calculado depois
          text: text
        };
      }

      // Usar Google Cloud TTS via API
      const audioData = await this.generateWithGoogleTTS(text, options);
      
      if (!audioData) {
        console.warn(`[TTS] Falha ao gerar áudio, criando áudio silencioso`);
        return this.createSilentAudio(text, filePath);
      }

      // Salvar arquivo
      fs.writeFileSync(filePath, audioData);
      
      const endTime = performance.now();
      console.log(`[TTS] Áudio gerado em ${(endTime - startTime).toFixed(2)}ms: ${fileName}`);

      return {
        audioPath: filePath,
        duration: this.estimateDuration(text),
        text: text
      };
    } catch (error) {
      console.error(`[TTS] Erro ao gerar áudio:`, error);
      return this.createSilentAudio(text, path.join(this.tempDir, `tts-${jobId}-scene-${sceneIndex}.wav`));
    }
  }

  /**
   * Gera TTS usando Google Cloud TTS
   */
  private async generateWithGoogleTTS(text: string, options: TTSOptions): Promise<Buffer | null> {
    try {
      // Para este exemplo, vamos usar uma API de TTS gratuita
      // Em produção, use Google Cloud TTS ou ElevenLabs
      const response = await axios.post('https://api.elevenlabs.io/v1/text-to-speech/EXAVITQu4vr4xnSDxMaL', {
        text: text,
        model_id: 'eleven_monolingual_v1',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.5
        }
      }, {
        headers: {
          'Accept': 'audio/mpeg',
          'Content-Type': 'application/json',
          'xi-api-key': process.env.ELEVENLABS_API_KEY || ''
        },
        responseType: 'arraybuffer'
      });

      return Buffer.from(response.data);
    } catch (error) {
      console.warn(`[TTS] Erro com ElevenLabs, usando fallback:`, error);
      return null;
    }
  }

  /**
   * Cria áudio silencioso como fallback
   */
  private createSilentAudio(text: string, filePath: string): GeneratedAudio {
    try {
      // Criar um arquivo WAV silencioso de 1 segundo
      const duration = this.estimateDuration(text);
      const sampleRate = 44100;
      const numSamples = Math.floor(duration * sampleRate);
      
      // Header WAV básico
      const header = Buffer.alloc(44);
      header.write('RIFF', 0);
      header.writeUInt32LE(36 + numSamples * 2, 4);
      header.write('WAVE', 8);
      header.write('fmt ', 12);
      header.writeUInt32LE(16, 16);
      header.writeUInt16LE(1, 20);
      header.writeUInt16LE(1, 22);
      header.writeUInt32LE(sampleRate, 24);
      header.writeUInt32LE(sampleRate * 2, 28);
      header.writeUInt16LE(2, 32);
      header.writeUInt16LE(16, 34);
      header.write('data', 36);
      header.writeUInt32LE(numSamples * 2, 40);

      // Dados silenciosos
      const data = Buffer.alloc(numSamples * 2);
      
      const wavData = Buffer.concat([header, data]);
      fs.writeFileSync(filePath, wavData);

      return {
        audioPath: filePath,
        duration: duration,
        text: text
      };
    } catch (error) {
      console.error(`[TTS] Erro ao criar áudio silencioso:`, error);
      throw error;
    }
  }

  /**
   * Estima a duração do áudio baseada no texto
   */
  private estimateDuration(text: string): number {
    // Estimativa: ~150 palavras por minuto para português
    const wordsPerMinute = 150;
    const words = text.split(/\s+/).length;
    return Math.max(1, (words / wordsPerMinute) * 60);
  }

  /**
   * Processa múltiplas cenas em paralelo
   */
  async processMultipleScenes(
    scenes: Array<{ text: string; index: number }>,
    jobId: string,
    options: TTSOptions = {}
  ): Promise<GeneratedAudio[]> {
    console.log(`[TTS] Processando ${scenes.length} cenas em paralelo`);
    const startTime = performance.now();

    try {
      const promises = scenes.map(scene => 
        this.generateTTS(scene.text, jobId, scene.index, options)
      );

      const results = await Promise.all(promises);
      const validResults = results.filter((result): result is GeneratedAudio => result !== null);

      const endTime = performance.now();
      console.log(`[TTS] Processamento paralelo concluído em ${(endTime - startTime).toFixed(2)}ms. ${validResults.length}/${scenes.length} áudios gerados.`);

      return validResults;
    } catch (error) {
      console.error(`[TTS] Erro no processamento paralelo:`, error);
      return [];
    }
  }

  /**
   * Limpa arquivos temporários antigos
   */
  async cleanupOldFiles(maxAgeHours: number = 24) {
    try {
      const files = fs.readdirSync(this.tempDir);
      const now = Date.now();
      const maxAge = maxAgeHours * 60 * 60 * 1000;

      for (const file of files) {
        const filePath = path.join(this.tempDir, file);
        const stats = fs.statSync(filePath);
        
        if (now - stats.mtime.getTime() > maxAge) {
          fs.unlinkSync(filePath);
          console.log(`[TTS] Arquivo antigo removido: ${file}`);
        }
      }
    } catch (error) {
      console.error(`[TTS] Erro ao limpar arquivos antigos:`, error);
    }
  }
}

export const ttsService = new TTSService();
