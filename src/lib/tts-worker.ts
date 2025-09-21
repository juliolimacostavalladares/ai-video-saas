import { Worker, Job, QueueEvents } from 'bullmq';
import RedisPool from './redis-pool';
import { ttsCache } from './cache';
import { generateTTS } from './tts';
import fs from 'fs';
import path from 'path';

interface TTSJobData {
  text: string;
  voice: string;
  jobId: string;
  sceneIndex: number;
  totalScenes: number;
  userId: string;
  projectId: string;
}

interface TTSResult {
  audioPath: string;
  duration: number;
  size: number;
}

class TTSWorkerPool {
  private workers: Worker[] = [];
  private maxWorkers: number;
  private isShuttingDown = false;

  constructor() {
    this.maxWorkers = parseInt(process.env.TTS_WORKER_POOL_SIZE || '5');
    this.initializeWorkers();
  }

  private initializeWorkers() {
    for (let i = 0; i < this.maxWorkers; i++) {
      const worker = new Worker(
        'tts-processing',
        this.processTTSJob.bind(this),
        {
          connection: RedisPool.getInstance().getWorker(),
          concurrency: 1, // Processar um TTS por vez por worker
          limiter: {
            max: 10, // Máximo 10 jobs por minuto
            duration: 60000,
          },
        }
      );

      worker.on('completed', (job, result) => {
        console.log(`[TTS Worker ${i}] Job ${job.id} completado:`, result);
      });

      worker.on('failed', (job, err) => {
        console.error(`[TTS Worker ${i}] Job ${job?.id} falhou:`, err);
      });

      worker.on('error', (err) => {
        console.error(`[TTS Worker ${i}] Erro:`, err);
      });

      this.workers.push(worker);
    }

    console.log(`[TTS Pool] ${this.maxWorkers} workers de TTS inicializados`);
  }

  private async processTTSJob(job: Job<TTSJobData>): Promise<TTSResult> {
    const { text, voice, jobId, sceneIndex, totalScenes, userId, projectId } = job.data;
    
    console.log(`[TTS Worker] Processando TTS para cena ${sceneIndex + 1}/${totalScenes}`);
    
    try {
      // Verificar cache primeiro
      const cachedAudio = await ttsCache.getTTS(text, voice);
      if (cachedAudio) {
        console.log(`[TTS Worker] Cache hit para texto: ${text.substring(0, 50)}...`);
        
        // Salvar arquivo temporário
        const tempDir = `/tmp/tts-${jobId}`;
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }
        
        const audioPath = path.join(tempDir, `voice_${sceneIndex}.wav`);
        fs.writeFileSync(audioPath, cachedAudio);
        
        return {
          audioPath,
          duration: 0, // Será calculado se necessário
          size: cachedAudio.length
        };
      }

      // Gerar TTS se não estiver em cache
      console.log(`[TTS Worker] Gerando TTS para: ${text.substring(0, 50)}...`);
      
      const audioBuffer = await generateTTS(text, {
        voice: voice,
        stability: 0.5,
        similarity_boost: 0.8,
      });

      // Salvar no cache
      await ttsCache.setTTS(text, voice, audioBuffer);

      // Salvar arquivo temporário
      const tempDir = `/tmp/tts-${jobId}`;
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      
      const audioPath = path.join(tempDir, `voice_${sceneIndex}.wav`);
      fs.writeFileSync(audioPath, audioBuffer);

      // Calcular duração aproximada (assumindo 16kHz, 16-bit mono)
      const duration = audioBuffer.length / (16000 * 2); // 16kHz * 2 bytes per sample

      console.log(`[TTS Worker] TTS gerado com sucesso: ${audioPath} (${duration.toFixed(2)}s)`);

      return {
        audioPath,
        duration,
        size: audioBuffer.length
      };

    } catch (error) {
      console.error(`[TTS Worker] Erro ao processar TTS:`, error);
      
      // Criar áudio silencioso como fallback
      const fallbackAudio = await this.generateSilentAudio(2);
      
      const tempDir = `/tmp/tts-${jobId}`;
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      
      const audioPath = path.join(tempDir, `voice_${sceneIndex}.wav`);
      fs.writeFileSync(audioPath, fallbackAudio);

      return {
        audioPath,
        duration: 2,
        size: fallbackAudio.length
      };
    }
  }

  private async generateSilentAudio(durationSeconds: number): Promise<Buffer> {
    const sampleRate = 22050;
    const channels = 1;
    const bitsPerSample = 16;
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = channels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = Math.floor(sampleRate * durationSeconds) * blockAlign;
    const fileSize = 44 + dataSize;
    
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(fileSize - 8, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(channels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36);
    header.writeUInt32LE(dataSize, 40);
    
    const silentData = Buffer.alloc(dataSize, 0);
    
    return Buffer.concat([header, silentData]);
  }

  public async shutdown(): Promise<void> {
    if (this.isShuttingDown) return;
    
    this.isShuttingDown = true;
    console.log('[TTS Pool] Iniciando shutdown dos workers...');
    
    const shutdownPromises = this.workers.map(worker => worker.close());
    await Promise.all(shutdownPromises);
    
    console.log('[TTS Pool] Todos os workers foram encerrados');
  }
}

export const ttsWorkerPool = new TTSWorkerPool();

// Função para adicionar jobs de TTS
export async function addTTSJob(data: TTSJobData): Promise<Job<TTSJobData>> {
  const { Queue } = await import('bullmq');
  const ttsQueue = new Queue('tts-processing', {
    connection: RedisPool.getInstance().getWorker()
  });

  return ttsQueue.add('process-tts', data, {
    attempts: 2,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: 5,
    removeOnFail: 5,
  });
}

// Função para processar múltiplos TTS em paralelo
export async function processMultipleTTS(
  texts: string[],
  voice: string,
  jobId: string,
  userId: string,
  projectId: string
): Promise<string[]> {
  console.log(`[TTS Pool] Processando ${texts.length} textos em paralelo`);
  
  const jobs = texts.map((text, index) => 
    addTTSJob({
      text,
      voice,
      jobId,
      sceneIndex: index,
      totalScenes: texts.length,
      userId,
      projectId
    })
  );

  try {
    const results = await Promise.all(jobs);
    const audioPaths: string[] = [];
    
    // Criar QueueEvents para monitorar os jobs
    const queueEvents = new QueueEvents('tts-processing', {
      connection: RedisPool.getInstance().getWorker()
    });
    
    for (const job of results) {
      const result = await job.waitUntilFinished(queueEvents, 300000); // 5 minutos timeout
      audioPaths.push(result.audioPath);
    }

    console.log(`[TTS Pool] Todos os ${texts.length} TTS processados com sucesso`);
    return audioPaths;
  } catch (error) {
    console.error('[TTS Pool] Erro ao processar TTS em paralelo:', error);
    throw error;
  }
}
