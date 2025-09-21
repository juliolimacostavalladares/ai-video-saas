import { performance } from 'perf_hooks';
import RedisPool from './redis-pool';

interface PerformanceMetric {
  name: string;
  value: number;
  unit: string;
  timestamp: number;
  tags?: Record<string, string>;
}

interface SystemMetrics {
  cpu: {
    usage: number;
    loadAverage: number[];
  };
  memory: {
    used: number;
    total: number;
    free: number;
    percentage: number;
  };
  redis: {
    connected: boolean;
    memory: number;
    keys: number;
    operations: number;
  };
  queue: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    processingRate: number;
  };
}

class MetricsCollector {
  private metrics: PerformanceMetric[] = [];
  private redis: any;
  private isCollecting = false;
  private collectionInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.redis = RedisPool.getInstance().getWorker();
    this.startCollection();
  }

  private startCollection() {
    if (this.isCollecting) return;
    
    this.isCollecting = true;
    console.log('[Metrics] Iniciando coleta de métricas...');

    // Coletar métricas a cada 30 segundos
    this.collectionInterval = setInterval(async () => {
      await this.collectSystemMetrics();
      await this.collectRedisMetrics();
      await this.collectQueueMetrics();
      await this.cleanupOldMetrics();
    }, 30000);

    // Coletar métricas imediatamente
    this.collectSystemMetrics();
  }

  private async collectSystemMetrics() {
    try {
      const memUsage = process.memoryUsage();
      const cpuUsage = process.cpuUsage();

      const systemMetrics: SystemMetrics = {
        cpu: {
          usage: this.calculateCPUUsage(cpuUsage),
          loadAverage: require('os').loadavg(),
        },
        memory: {
          used: memUsage.heapUsed,
          total: memUsage.heapTotal,
          free: memUsage.heapTotal - memUsage.heapUsed,
          percentage: (memUsage.heapUsed / memUsage.heapTotal) * 100,
        },
        redis: {
          connected: false,
          memory: 0,
          keys: 0,
          operations: 0,
        },
        queue: {
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          processingRate: 0,
        },
      };

      // Adicionar métricas
      this.addMetric('cpu.usage', systemMetrics.cpu.usage, 'percent');
      this.addMetric('memory.used', systemMetrics.memory.used, 'bytes');
      this.addMetric('memory.percentage', systemMetrics.memory.percentage, 'percent');
      this.addMetric('load.average.1m', systemMetrics.cpu.loadAverage[0], 'load');
      this.addMetric('load.average.5m', systemMetrics.cpu.loadAverage[1], 'load');
      this.addMetric('load.average.15m', systemMetrics.cpu.loadAverage[2], 'load');

    } catch (error) {
      console.error('[Metrics] Erro ao coletar métricas do sistema:', error);
    }
  }

  private calculateCPUUsage(cpuUsage: NodeJS.CpuUsage): number {
    // Implementação simplificada de cálculo de CPU
    // Em produção, usar uma biblioteca como 'pidusage'
    return 0;
  }

  private async collectRedisMetrics() {
    try {
      const info = await this.redis.info('memory');
      const keyspace = await this.redis.info('keyspace');
      
      // Parsear informações do Redis
      const memoryMatch = info.match(/used_memory:(\d+)/);
      const keysMatch = keyspace.match(/keys=(\d+)/);
      
      const memory = memoryMatch ? parseInt(memoryMatch[1]) : 0;
      const keys = keysMatch ? parseInt(keysMatch[1]) : 0;

      this.addMetric('redis.memory', memory, 'bytes');
      this.addMetric('redis.keys', keys, 'count');
      this.addMetric('redis.connected', 1, 'boolean');

    } catch (error) {
      console.error('[Metrics] Erro ao coletar métricas do Redis:', error);
      this.addMetric('redis.connected', 0, 'boolean');
    }
  }

  private async collectQueueMetrics() {
    try {
      // Implementar coleta de métricas de fila
      // Por enquanto, valores placeholder
      this.addMetric('queue.waiting', 0, 'count');
      this.addMetric('queue.active', 0, 'count');
      this.addMetric('queue.completed', 0, 'count');
      this.addMetric('queue.failed', 0, 'count');
      this.addMetric('queue.processing_rate', 0, 'jobs_per_minute');

    } catch (error) {
      console.error('[Metrics] Erro ao coletar métricas de fila:', error);
    }
  }

  public addMetric(name: string, value: number, unit: string, tags?: Record<string, string>) {
    const metric: PerformanceMetric = {
      name,
      value,
      unit,
      timestamp: Date.now(),
      tags,
    };

    this.metrics.push(metric);
  }

  private cleanupOldMetrics() {
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    this.metrics = this.metrics.filter(metric => metric.timestamp > oneHourAgo);
  }

  // Métricas customizadas
  public recordRenderTime(projectId: string, duration: number) {
    this.addMetric('render.duration', duration, 'seconds', { projectId });
  }

  public recordTTSTime(textLength: number, duration: number) {
    this.addMetric('tts.duration', duration, 'seconds', { textLength: textLength.toString() });
  }

  public recordCacheHit(type: string) {
    this.addMetric('cache.hit', 1, 'count', { type });
  }

  public recordCacheMiss(type: string) {
    this.addMetric('cache.miss', 1, 'count', { type });
  }

  public recordError(component: string, error: string) {
    this.addMetric('error.count', 1, 'count', { component, error });
  }

  public recordJobStatus(status: 'completed' | 'failed' | 'retried') {
    this.addMetric('job.status', 1, 'count', { status });
  }

  // Obter métricas
  public getMetrics(name?: string, timeRange?: { start: number; end: number }): PerformanceMetric[] {
    let filtered = this.metrics;

    if (name) {
      filtered = filtered.filter(metric => metric.name === name);
    }

    if (timeRange) {
      filtered = filtered.filter(metric => 
        metric.timestamp >= timeRange.start && metric.timestamp <= timeRange.end
      );
    }

    return filtered;
  }

  // Obter estatísticas agregadas
  public getAggregatedMetrics(name: string, timeRange?: { start: number; end: number }) {
    const metrics = this.getMetrics(name, timeRange);
    
    if (metrics.length === 0) {
      return null;
    }

    const values = metrics.map(m => m.value);
    const sum = values.reduce((a, b) => a + b, 0);
    const avg = sum / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);

    // Calcular percentis
    const sorted = values.sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    const p99 = sorted[Math.floor(sorted.length * 0.99)];

    return {
      count: values.length,
      sum,
      avg,
      min,
      max,
      p50,
      p95,
      p99,
    };
  }

  // Health check baseado em métricas
  public getHealthStatus(): { status: 'healthy' | 'warning' | 'critical'; issues: string[] } {
    const issues: string[] = [];
    let status: 'healthy' | 'warning' | 'critical' = 'healthy';

    // Verificar uso de memória
    const memoryMetrics = this.getAggregatedMetrics('memory.percentage');
    if (memoryMetrics && memoryMetrics.avg > 90) {
      issues.push('Alto uso de memória');
      status = 'critical';
    } else if (memoryMetrics && memoryMetrics.avg > 80) {
      issues.push('Uso de memória elevado');
      status = 'warning';
    }

    // Verificar carga do sistema
    const loadMetrics = this.getAggregatedMetrics('load.average.1m');
    if (loadMetrics && loadMetrics.avg > 4) {
      issues.push('Alta carga do sistema');
      status = 'critical';
    } else if (loadMetrics && loadMetrics.avg > 2) {
      issues.push('Carga do sistema elevada');
      status = 'warning';
    }

    // Verificar conectividade Redis
    const redisMetrics = this.getMetrics('redis.connected');
    const recentRedis = redisMetrics.filter(m => Date.now() - m.timestamp < 60000); // Último minuto
    if (recentRedis.length === 0 || recentRedis[recentRedis.length - 1].value === 0) {
      issues.push('Redis desconectado');
      status = 'critical';
    }

    // Verificar taxa de erro
    const errorMetrics = this.getAggregatedMetrics('error.count');
    if (errorMetrics && errorMetrics.avg > 10) { // Mais de 10 erros por minuto
      issues.push('Alta taxa de erros');
      status = 'critical';
    }

    return { status, issues };
  }

  // Exportar métricas para monitoramento externo
  public exportMetrics(): any {
    const now = Date.now();
    const oneHourAgo = now - (60 * 60 * 1000);
    
    return {
      timestamp: now,
      metrics: this.metrics.filter(m => m.timestamp > oneHourAgo),
      health: this.getHealthStatus(),
      summary: {
        totalMetrics: this.metrics.length,
        timeRange: { start: oneHourAgo, end: now },
      }
    };
  }

  public stop() {
    if (this.collectionInterval) {
      clearInterval(this.collectionInterval);
      this.collectionInterval = null;
    }
    this.isCollecting = false;
    console.log('[Metrics] Coleta de métricas parada');
  }
}

// Singleton para métricas globais
export const metricsCollector = new MetricsCollector();

// Função helper para medir tempo de execução
export function measureTime<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  
  return fn().then(result => {
    const duration = performance.now() - start;
    metricsCollector.addMetric(name, duration, 'milliseconds');
    return result;
  }).catch(error => {
    const duration = performance.now() - start;
    metricsCollector.addMetric(name, duration, 'milliseconds');
    metricsCollector.recordError('timing', error.message);
    throw error;
  });
}

// Função helper para medir tempo síncrono
export function measureTimeSync<T>(name: string, fn: () => T): T {
  const start = performance.now();
  
  try {
    const result = fn();
    const duration = performance.now() - start;
    metricsCollector.addMetric(name, duration, 'milliseconds');
    return result;
  } catch (error) {
    const duration = performance.now() - start;
    metricsCollector.addMetric(name, duration, 'milliseconds');
    metricsCollector.recordError('timing', error instanceof Error ? error.message : 'Unknown error');
    throw error;
  }
}
