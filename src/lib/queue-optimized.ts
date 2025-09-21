import { Queue, Worker, Job, QueueOptions, WorkerOptions } from 'bullmq';
import RedisPool from './redis-pool';
import { db } from './db';

export interface RenderJobData {
  projectId: string;
  userId: string;
  planJson: any;
  brand?: any;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  estimatedDuration?: number; // em segundos
  resourceRequirements?: {
    memory: number; // em MB
    cpu: number; // em cores
  };
}

export interface QueueMetrics {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
  processingRate: number; // jobs por minuto
  averageProcessingTime: number; // em segundos
  errorRate: number; // porcentagem
}

class OptimizedQueueManager {
  public renderQueue!: Queue;
  private ttsQueue!: Queue;
  private workers: Map<string, Worker> = new Map();
  private metrics: Map<string, QueueMetrics> = new Map();
  private isMonitoring = false;

  constructor() {
    this.initializeQueues();
    this.startMetricsCollection();
  }

  private initializeQueues() {
    const connection = RedisPool.getInstance().getWorker();
    
    // Configurações otimizadas para fila de renderização
    const renderQueueOptions: QueueOptions = {
      connection,
      defaultJobOptions: {
        removeOnComplete: 20,
        removeOnFail: 10,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000,
        },
      },
      settings: {},
    };

    this.renderQueue = new Queue('video-render', renderQueueOptions);
    this.ttsQueue = new Queue('tts-processing', { connection });
  }

  // Adicionar job com priorização inteligente
  public async addRenderJob(data: RenderJobData): Promise<Job<RenderJobData>> {
    const priority = this.calculatePriority(data);
    const delay = this.calculateDelay(data);
    
    console.log(`[Queue] Adicionando job com prioridade ${priority} e delay ${delay}ms`);

    return this.renderQueue.add('render-video', data, {
      priority: this.getPriorityValue(priority),
      delay,
      jobId: `render-${data.projectId}-${Date.now()}`,
    });
  }

  private calculatePriority(data: RenderJobData): 'low' | 'normal' | 'high' | 'urgent' {
    // Lógica de priorização baseada em múltiplos fatores
    let score = 0;

    // Prioridade baseada no usuário (implementar sistema de tiers)
    const userTier = this.getUserTier(data.userId);
    score += userTier === 'premium' ? 3 : userTier === 'pro' ? 2 : 1;

    // Prioridade baseada na duração estimada (jobs mais rápidos primeiro)
    if (data.estimatedDuration) {
      if (data.estimatedDuration < 60) score += 2; // < 1 min
      else if (data.estimatedDuration < 300) score += 1; // < 5 min
    }

    // Prioridade baseada nos recursos necessários
    if (data.resourceRequirements) {
      if (data.resourceRequirements.memory < 1024) score += 1; // < 1GB
      if (data.resourceRequirements.cpu < 2) score += 1; // < 2 cores
    }

    // Prioridade baseada no tempo de espera
    const queueLength = this.getQueueLength();
    if (queueLength > 10) score += 1; // Fila longa = prioridade alta

    if (score >= 5) return 'urgent';
    if (score >= 3) return 'high';
    if (score >= 2) return 'normal';
    return 'low';
  }

  private getPriorityValue(priority: string): number {
    const priorities = { urgent: 1, high: 2, normal: 3, low: 4 };
    return priorities[priority as keyof typeof priorities] || 3;
  }

  private calculateDelay(data: RenderJobData): number {
    // Implementar delay baseado em load balancing
    const currentLoad = this.getCurrentLoad();
    
    if (currentLoad > 0.8) {
      // Alta carga - delay de 30 segundos
      return 30000;
    } else if (currentLoad > 0.6) {
      // Média carga - delay de 10 segundos
      return 10000;
    }
    
    return 0; // Sem delay
  }

  private getUserTier(userId: string): 'free' | 'pro' | 'premium' {
    // TODO: Implementar lógica baseada no banco de dados
    return 'free';
  }

  private getQueueLength(): number {
    const metrics = this.metrics.get('video-render');
    return metrics ? metrics.waiting + metrics.active : 0;
  }

  private getCurrentLoad(): number {
    const metrics = this.metrics.get('video-render');
    if (!metrics) return 0;
    
    const totalCapacity = 10; // Assumindo 10 workers
    const currentLoad = metrics.active / totalCapacity;
    return Math.min(currentLoad, 1);
  }

  // Criar worker otimizado
  public createOptimizedWorker(
    name: string,
    processor: (job: Job<RenderJobData>) => Promise<any>,
    options: Partial<WorkerOptions> = {}
  ): Worker {
    const defaultOptions: WorkerOptions = {
      connection: RedisPool.getInstance().getWorker(),
      concurrency: 2,
      limiter: {
        max: 5, // Máximo 5 jobs por minuto por worker
        duration: 60000,
      },
      settings: {},
    };

    const workerOptions = { ...defaultOptions, ...options };
    const worker = new Worker(name, processor, workerOptions);

    // Event listeners para métricas
    worker.on('completed', (job, result) => {
      if (job) this.updateJobMetrics(name, 'completed', job);
    });

    worker.on('failed', (job, err) => {
      if (job) this.updateJobMetrics(name, 'failed', job);
    });

    worker.on('error', (err) => {
      console.error(`[Worker ${name}] Erro:`, err);
    });

    this.workers.set(name, worker);
    return worker;
  }

  private updateJobMetrics(queueName: string, event: string, job: Job) {
    const metrics = this.metrics.get(queueName) || {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
      delayed: 0,
      paused: 0,
      processingRate: 0,
      averageProcessingTime: 0,
      errorRate: 0,
    };

    if (event === 'completed') {
      metrics.completed++;
    } else if (event === 'failed') {
      metrics.failed++;
    }

    this.metrics.set(queueName, metrics);
  }

  // Coleta de métricas em tempo real
  private async startMetricsCollection() {
    if (this.isMonitoring) return;
    
    this.isMonitoring = true;
    console.log('[Queue Manager] Iniciando coleta de métricas...');

    setInterval(async () => {
      await this.collectMetrics();
    }, 10000); // A cada 10 segundos
  }

  private async collectMetrics() {
    try {
      const queues = [this.renderQueue, this.ttsQueue];
      
      for (const queue of queues) {
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        queue.getWaiting(),
        queue.getActive(),
        queue.getCompleted(),
        queue.getFailed(),
        queue.getDelayed(),
      ]);

        const metrics: QueueMetrics = {
          waiting: waiting.length,
          active: active.length,
          completed: completed.length,
          failed: failed.length,
          delayed: delayed.length,
          paused: 0, // BullMQ não tem getPaused
          processingRate: this.calculateProcessingRate(queue.name),
          averageProcessingTime: this.calculateAverageProcessingTime(queue.name),
          errorRate: this.calculateErrorRate(queue.name),
        };

        this.metrics.set(queue.name, metrics);
      }
    } catch (error) {
      console.error('[Queue Manager] Erro ao coletar métricas:', error);
    }
  }

  private calculateProcessingRate(queueName: string): number {
    // Implementar cálculo de taxa de processamento
    return 0;
  }

  private calculateAverageProcessingTime(queueName: string): number {
    // Implementar cálculo de tempo médio de processamento
    return 0;
  }

  private calculateErrorRate(queueName: string): number {
    const metrics = this.metrics.get(queueName);
    if (!metrics) return 0;
    
    const total = metrics.completed + metrics.failed;
    return total > 0 ? (metrics.failed / total) * 100 : 0;
  }

  // Auto-scaling baseado em métricas
  public async autoScale() {
    const metrics = this.metrics.get('video-render');
    if (!metrics) return;

    const loadFactor = metrics.active / 10; // Assumindo 10 workers como capacidade máxima
    
    if (loadFactor > 0.8 && metrics.waiting > 5) {
      console.log('[Auto-scaling] Alta carga detectada, escalando...');
      // TODO: Implementar escalonamento horizontal
    } else if (loadFactor < 0.3 && metrics.waiting < 2) {
      console.log('[Auto-scaling] Baixa carga detectada, reduzindo...');
      // TODO: Implementar redução de workers
    }
  }

  // Pausar/retomar filas
  public async pauseQueue(queueName: string) {
    const queue = queueName === 'video-render' ? this.renderQueue : this.ttsQueue;
    await queue.pause();
    console.log(`[Queue Manager] Fila ${queueName} pausada`);
  }

  public async resumeQueue(queueName: string) {
    const queue = queueName === 'video-render' ? this.renderQueue : this.ttsQueue;
    await queue.resume();
    console.log(`[Queue Manager] Fila ${queueName} retomada`);
  }

  // Limpeza de jobs antigos
  public async cleanupOldJobs() {
    const cutoffTime = Date.now() - (24 * 60 * 60 * 1000); // 24 horas atrás
    
    try {
      await this.renderQueue.clean(cutoffTime, 100, 'completed');
      await this.renderQueue.clean(cutoffTime, 100, 'failed');
      console.log('[Queue Manager] Jobs antigos removidos');
    } catch (error) {
      console.error('[Queue Manager] Erro na limpeza:', error);
    }
  }

  // Obter métricas
  public getMetrics(queueName?: string): Map<string, QueueMetrics> | QueueMetrics | null {
    if (queueName) {
      return this.metrics.get(queueName) || null;
    }
    return this.metrics;
  }

  // Shutdown
  public async shutdown() {
    console.log('[Queue Manager] Iniciando shutdown...');
    
    const shutdownPromises = Array.from(this.workers.values()).map(worker => worker.close());
    await Promise.all(shutdownPromises);
    
    await this.renderQueue.close();
    await this.ttsQueue.close();
    
    this.isMonitoring = false;
    console.log('[Queue Manager] Shutdown concluído');
  }
}

export const queueManager = new OptimizedQueueManager();

// Exportar funções para compatibilidade com o sistema antigo
export const renderQueue = queueManager.renderQueue;
export const addRenderJob = (data: RenderJobData) => queueManager.addRenderJob(data);
export const getRenderJobStatus = async (jobId: string) => {
  const job = await Job.fromId(renderQueue, jobId);
  if (!job) return null;

  return {
    id: job.id,
    progress: job.progress,
    state: await job.getState(),
    data: job.data,
    returnvalue: job.returnvalue,
    failedReason: job.failedReason,
    processedOn: job.processedOn,
    finishedOn: job.finishedOn,
  };
};
export const getQueueStats = async () => {
  const metrics = queueManager.getMetrics('video-render');
  if (!metrics || typeof metrics === 'object' && 'get' in metrics) {
    return {
      waiting: 0,
      active: 0,
      completed: 0,
      failed: 0,
    };
  }
  
  return {
    waiting: metrics.waiting,
    active: metrics.active,
    completed: metrics.completed,
    failed: metrics.failed,
  };
};
