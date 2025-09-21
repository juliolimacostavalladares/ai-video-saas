import { metricsCollector } from './metrics';
import RedisPool from './redis-pool';

interface ScalingConfig {
  minWorkers: number;
  maxWorkers: number;
  scaleUpThreshold: number;
  scaleDownThreshold: number;
  scaleUpCooldown: number; // em ms
  scaleDownCooldown: number; // em ms
  metricsWindow: number; // em ms
}

interface WorkerInstance {
  id: string;
  type: 'render' | 'tts';
  status: 'active' | 'idle' | 'starting' | 'stopping';
  startedAt: number;
  lastActivity: number;
  metrics: {
    jobsProcessed: number;
    averageJobTime: number;
    errorRate: number;
  };
}

class AutoScaler {
  private config: ScalingConfig;
  private workers: Map<string, WorkerInstance> = new Map();
  private lastScaleUp: number = 0;
  private lastScaleDown: number = 0;
  private isScaling = false;
  private scalingInterval: NodeJS.Timeout | null = null;

  constructor(config: Partial<ScalingConfig> = {}) {
    this.config = {
      minWorkers: parseInt(process.env.MIN_WORKERS || '2'),
      maxWorkers: parseInt(process.env.MAX_WORKERS || '20'),
      scaleUpThreshold: parseFloat(process.env.SCALE_UP_THRESHOLD || '0.8'),
      scaleDownThreshold: parseFloat(process.env.SCALE_DOWN_THRESHOLD || '0.3'),
      scaleUpCooldown: parseInt(process.env.SCALE_UP_COOLDOWN || '300000'), // 5 min
      scaleDownCooldown: parseInt(process.env.SCALE_DOWN_COOLDOWN || '600000'), // 10 min
      metricsWindow: parseInt(process.env.METRICS_WINDOW || '300000'), // 5 min
      ...config,
    };

    this.startScaling();
  }

  private startScaling() {
    console.log('[Auto-scaler] Iniciando sistema de auto-scaling...');
    
    // Verificar scaling a cada 30 segundos
    this.scalingInterval = setInterval(async () => {
      if (!this.isScaling) {
        await this.evaluateScaling();
      }
    }, 30000);

    // Inicializar workers mínimos
    this.initializeMinWorkers();
  }

  private async initializeMinWorkers() {
    console.log(`[Auto-scaler] Inicializando ${this.config.minWorkers} workers mínimos...`);
    
    for (let i = 0; i < this.config.minWorkers; i++) {
      await this.createWorker('render', `render-${i}`);
    }
  }

  private async evaluateScaling() {
    try {
      this.isScaling = true;
      
      const metrics = await this.getCurrentMetrics();
      const scalingDecision = this.calculateScalingDecision(metrics);
      
      if (scalingDecision.action === 'scale-up') {
        await this.scaleUp(scalingDecision.targetWorkers);
      } else if (scalingDecision.action === 'scale-down') {
        await this.scaleDown(scalingDecision.targetWorkers);
      }
      
    } catch (error) {
      console.error('[Auto-scaler] Erro na avaliação de scaling:', error);
    } finally {
      this.isScaling = false;
    }
  }

  private async getCurrentMetrics() {
    const now = Date.now();
    const windowStart = now - this.config.metricsWindow;
    
    // Obter métricas do sistema
    const systemMetrics = metricsCollector.getAggregatedMetrics('memory.percentage');
    const loadMetrics = metricsCollector.getAggregatedMetrics('load.average.1m');
    const queueMetrics = metricsCollector.getAggregatedMetrics('queue.active');
    const errorMetrics = metricsCollector.getAggregatedMetrics('error.count');
    
    // Calcular métricas de workers
    const activeWorkers = Array.from(this.workers.values()).filter(w => w.status === 'active');
    const idleWorkers = Array.from(this.workers.values()).filter(w => w.status === 'idle');
    
    const totalJobsProcessed = activeWorkers.reduce((sum, w) => sum + w.metrics.jobsProcessed, 0);
    const averageJobTime = activeWorkers.reduce((sum, w) => sum + w.metrics.averageJobTime, 0) / activeWorkers.length || 0;
    const errorRate = activeWorkers.reduce((sum, w) => sum + w.metrics.errorRate, 0) / activeWorkers.length || 0;
    
    return {
      system: {
        memoryUsage: systemMetrics?.avg || 0,
        loadAverage: loadMetrics?.avg || 0,
        errorRate: errorMetrics?.avg || 0,
      },
      queue: {
        activeJobs: queueMetrics?.avg || 0,
        waitingJobs: 0, // Implementar coleta real
      },
      workers: {
        total: this.workers.size,
        active: activeWorkers.length,
        idle: idleWorkers.length,
        totalJobsProcessed,
        averageJobTime,
        errorRate,
      },
    };
  }

  private calculateScalingDecision(metrics: any) {
    const { system, queue, workers } = metrics;
    
    // Verificar se deve escalar para cima
    const shouldScaleUp = 
      system.memoryUsage < 80 && // Memória disponível
      system.loadAverage < 4 && // Carga não muito alta
      (queue.activeJobs > workers.active * 2 || // Muitos jobs ativos
       queue.waitingJobs > 5) && // Fila de espera longa
      workers.total < this.config.maxWorkers && // Não exceder máximo
      Date.now() - this.lastScaleUp > this.config.scaleUpCooldown; // Respeitar cooldown

    // Verificar se deve escalar para baixo
    const shouldScaleDown = 
      queue.activeJobs < workers.active * 0.5 && // Poucos jobs ativos
      queue.waitingJobs < 2 && // Fila de espera curta
      workers.total > this.config.minWorkers && // Não ficar abaixo do mínimo
      Date.now() - this.lastScaleDown > this.config.scaleDownCooldown; // Respeitar cooldown

    if (shouldScaleUp) {
      const targetWorkers = Math.min(
        workers.total + Math.ceil(queue.activeJobs / 2),
        this.config.maxWorkers
      );
      
      console.log(`[Auto-scaler] Decisão: Scale UP para ${targetWorkers} workers`);
      return { action: 'scale-up', targetWorkers };
    }
    
    if (shouldScaleDown) {
      const targetWorkers = Math.max(
        workers.total - 1,
        this.config.minWorkers
      );
      
      console.log(`[Auto-scaler] Decisão: Scale DOWN para ${targetWorkers} workers`);
      return { action: 'scale-down', targetWorkers };
    }
    
    return { action: 'no-change', targetWorkers: workers.total };
  }

  private async scaleUp(targetWorkers: number) {
    const currentWorkers = this.workers.size;
    const workersToAdd = targetWorkers - currentWorkers;
    
    console.log(`[Auto-scaler] Escalando para cima: adicionando ${workersToAdd} workers`);
    
    for (let i = 0; i < workersToAdd; i++) {
      const workerId = `render-${Date.now()}-${i}`;
      await this.createWorker('render', workerId);
    }
    
    this.lastScaleUp = Date.now();
    metricsCollector.addMetric('scaling.scale_up', workersToAdd, 'count');
  }

  private async scaleDown(targetWorkers: number) {
    const currentWorkers = this.workers.size;
    const workersToRemove = currentWorkers - targetWorkers;
    
    console.log(`[Auto-scaler] Escalando para baixo: removendo ${workersToRemove} workers`);
    
    // Selecionar workers ociosos para remoção
    const idleWorkers = Array.from(this.workers.values())
      .filter(w => w.status === 'idle')
      .sort((a, b) => a.lastActivity - b.lastActivity); // Remover os mais antigos primeiro
    
    const workersToStop = idleWorkers.slice(0, workersToRemove);
    
    for (const worker of workersToStop) {
      await this.stopWorker(worker.id);
    }
    
    this.lastScaleDown = Date.now();
    metricsCollector.addMetric('scaling.scale_down', workersToRemove, 'count');
  }

  private async createWorker(type: 'render' | 'tts', id: string) {
    console.log(`[Auto-scaler] Criando worker ${type}: ${id}`);
    
    const worker: WorkerInstance = {
      id,
      type,
      status: 'starting',
      startedAt: Date.now(),
      lastActivity: Date.now(),
      metrics: {
        jobsProcessed: 0,
        averageJobTime: 0,
        errorRate: 0,
      },
    };
    
    this.workers.set(id, worker);
    
    // Simular criação de worker (em produção, criar processo real)
    setTimeout(() => {
      worker.status = 'active';
      console.log(`[Auto-scaler] Worker ${id} ativo`);
    }, 5000);
    
    metricsCollector.addMetric('workers.created', 1, 'count', { type });
  }

  private async stopWorker(id: string) {
    const worker = this.workers.get(id);
    if (!worker) return;
    
    console.log(`[Auto-scaler] Parando worker: ${id}`);
    
    worker.status = 'stopping';
    
    // Simular parada de worker (em produção, parar processo real)
    setTimeout(() => {
      this.workers.delete(id);
      console.log(`[Auto-scaler] Worker ${id} removido`);
    }, 2000);
    
    metricsCollector.addMetric('workers.stopped', 1, 'count', { type: worker.type });
  }

  // Atualizar métricas de worker
  public updateWorkerMetrics(workerId: string, jobDuration: number, success: boolean) {
    const worker = this.workers.get(workerId);
    if (!worker) return;
    
    worker.lastActivity = Date.now();
    worker.metrics.jobsProcessed++;
    
    // Atualizar tempo médio de job
    const totalTime = worker.metrics.averageJobTime * (worker.metrics.jobsProcessed - 1) + jobDuration;
    worker.metrics.averageJobTime = totalTime / worker.metrics.jobsProcessed;
    
    // Atualizar taxa de erro
    if (!success) {
      const totalErrors = worker.metrics.errorRate * (worker.metrics.jobsProcessed - 1) + 1;
      worker.metrics.errorRate = totalErrors / worker.metrics.jobsProcessed;
    }
  }

  // Obter status do auto-scaler
  public getStatus() {
    const workers = Array.from(this.workers.values());
    
    return {
      config: this.config,
      workers: {
        total: workers.length,
        active: workers.filter(w => w.status === 'active').length,
        idle: workers.filter(w => w.status === 'idle').length,
        starting: workers.filter(w => w.status === 'starting').length,
        stopping: workers.filter(w => w.status === 'stopping').length,
      },
      scaling: {
        lastScaleUp: this.lastScaleUp,
        lastScaleDown: this.lastScaleDown,
        isScaling: this.isScaling,
      },
      metrics: workers.map(w => ({
        id: w.id,
        type: w.type,
        status: w.status,
        uptime: Date.now() - w.startedAt,
        jobsProcessed: w.metrics.jobsProcessed,
        averageJobTime: w.metrics.averageJobTime,
        errorRate: w.metrics.errorRate,
      })),
    };
  }

  // Parar auto-scaler
  public stop() {
    if (this.scalingInterval) {
      clearInterval(this.scalingInterval);
      this.scalingInterval = null;
    }
    
    console.log('[Auto-scaler] Sistema de auto-scaling parado');
  }
}

export const autoScaler = new AutoScaler();
