import { NextRequest, NextResponse } from 'next/server';
import { metricsCollector } from '@/lib/metrics';
import { autoScaler } from '@/lib/auto-scaling';
import { resourceManager } from '@/lib/resource-manager';
import RedisPool from '@/lib/redis-pool';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    const timeRange = searchParams.get('timeRange') || '1h';
    
    // Calcular range de tempo
    const now = Date.now();
    let startTime: number;
    
    switch (timeRange) {
      case '5m':
        startTime = now - (5 * 60 * 1000);
        break;
      case '1h':
        startTime = now - (60 * 60 * 1000);
        break;
      case '24h':
        startTime = now - (24 * 60 * 60 * 1000);
        break;
      default:
        startTime = now - (60 * 60 * 1000);
    }
    
    // Obter métricas
    const metrics = metricsCollector.exportMetrics();
    const healthStatus = metricsCollector.getHealthStatus();
    const autoScalerStatus = autoScaler.getStatus();
    const resourceStats = resourceManager.getResourceStats();
    
    // Verificar saúde do Redis
    const redisHealth = await RedisPool.getInstance().healthCheck();
    
    // Obter métricas específicas
    const renderMetrics = metricsCollector.getAggregatedMetrics('render.duration', { start: startTime, end: now });
    const ttsMetrics = metricsCollector.getAggregatedMetrics('tts.duration', { start: startTime, end: now });
    const cacheMetrics = {
      hits: metricsCollector.getAggregatedMetrics('cache.hit', { start: startTime, end: now }),
      misses: metricsCollector.getAggregatedMetrics('cache.miss', { start: startTime, end: now }),
    };
    
    const response = {
      timestamp: now,
      timeRange: {
        start: startTime,
        end: now,
        duration: now - startTime,
      },
      health: {
        status: healthStatus.status,
        issues: healthStatus.issues,
        redis: redisHealth,
      },
      system: {
        memory: {
          used: process.memoryUsage().heapUsed,
          total: process.memoryUsage().heapTotal,
          percentage: (process.memoryUsage().heapUsed / process.memoryUsage().heapTotal) * 100,
        },
        uptime: process.uptime(),
        nodeVersion: process.version,
        platform: process.platform,
      },
      performance: {
        render: renderMetrics ? {
          count: renderMetrics.count,
          average: renderMetrics.avg,
          min: renderMetrics.min,
          max: renderMetrics.max,
          p95: renderMetrics.p95,
          p99: renderMetrics.p99,
        } : null,
        tts: ttsMetrics ? {
          count: ttsMetrics.count,
          average: ttsMetrics.avg,
          min: ttsMetrics.min,
          max: ttsMetrics.max,
          p95: ttsMetrics.p95,
          p99: ttsMetrics.p99,
        } : null,
        cache: {
          hitRate: cacheMetrics.hits && cacheMetrics.misses ? 
            (cacheMetrics.hits.avg / (cacheMetrics.hits.avg + cacheMetrics.misses.avg)) * 100 : 0,
          hits: cacheMetrics.hits?.avg || 0,
          misses: cacheMetrics.misses?.avg || 0,
        },
      },
      autoScaling: {
        workers: autoScalerStatus.workers,
        scaling: autoScalerStatus.scaling,
        config: autoScalerStatus.config,
      },
      resources: resourceStats,
      metrics: format === 'raw' ? metrics.metrics : undefined,
    };
    
    if (format === 'prometheus') {
      return new NextResponse(formatPrometheusMetrics(response), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
    
    return NextResponse.json(response);
    
  } catch (error) {
    console.error('[Metrics API] Erro:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}

function formatPrometheusMetrics(data: any): string {
  const lines: string[] = [];
  
  // System metrics
  lines.push(`# HELP memory_used_bytes Memory used in bytes`);
  lines.push(`# TYPE memory_used_bytes gauge`);
  lines.push(`memory_used_bytes ${data.system.memory.used}`);
  
  lines.push(`# HELP memory_percentage Memory usage percentage`);
  lines.push(`# TYPE memory_percentage gauge`);
  lines.push(`memory_percentage ${data.system.memory.percentage}`);
  
  lines.push(`# HELP uptime_seconds Process uptime in seconds`);
  lines.push(`# TYPE uptime_seconds counter`);
  lines.push(`uptime_seconds ${data.system.uptime}`);
  
  // Performance metrics
  if (data.performance.render) {
    lines.push(`# HELP render_duration_seconds Render duration in seconds`);
    lines.push(`# TYPE render_duration_seconds histogram`);
    lines.push(`render_duration_seconds{quantile="0.5"} ${data.performance.render.p50 || 0}`);
    lines.push(`render_duration_seconds{quantile="0.95"} ${data.performance.render.p95 || 0}`);
    lines.push(`render_duration_seconds{quantile="0.99"} ${data.performance.render.p99 || 0}`);
    lines.push(`render_duration_seconds_sum ${data.performance.render.average * data.performance.render.count || 0}`);
    lines.push(`render_duration_seconds_count ${data.performance.render.count || 0}`);
  }
  
  if (data.performance.tts) {
    lines.push(`# HELP tts_duration_seconds TTS duration in seconds`);
    lines.push(`# TYPE tts_duration_seconds histogram`);
    lines.push(`tts_duration_seconds{quantile="0.5"} ${data.performance.tts.p50 || 0}`);
    lines.push(`tts_duration_seconds{quantile="0.95"} ${data.performance.tts.p95 || 0}`);
    lines.push(`tts_duration_seconds{quantile="0.99"} ${data.performance.tts.p99 || 0}`);
    lines.push(`tts_duration_seconds_sum ${data.performance.tts.average * data.performance.tts.count || 0}`);
    lines.push(`tts_duration_seconds_count ${data.performance.tts.count || 0}`);
  }
  
  // Cache metrics
  lines.push(`# HELP cache_hit_rate Cache hit rate percentage`);
  lines.push(`# TYPE cache_hit_rate gauge`);
  lines.push(`cache_hit_rate ${data.performance.cache.hitRate}`);
  
  // Auto-scaling metrics
  lines.push(`# HELP workers_total Total number of workers`);
  lines.push(`# TYPE workers_total gauge`);
  lines.push(`workers_total ${data.autoScaling.workers.total}`);
  
  lines.push(`# HELP workers_active Active workers`);
  lines.push(`# TYPE workers_active gauge`);
  lines.push(`workers_active ${data.autoScaling.workers.active}`);
  
  // Health status
  lines.push(`# HELP health_status Health status (1=healthy, 0.5=warning, 0=critical)`);
  lines.push(`# TYPE health_status gauge`);
  const healthValue = data.health.status === 'healthy' ? 1 : data.health.status === 'warning' ? 0.5 : 0;
  lines.push(`health_status ${healthValue}`);
  
  return lines.join('\n') + '\n';
}
