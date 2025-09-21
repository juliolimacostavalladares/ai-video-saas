import { NextRequest, NextResponse } from 'next/server';
import { metricsCollector } from '@/lib/metrics';
import { autoScaler } from '@/lib/auto-scaling';
import { resourceManager } from '@/lib/resource-manager';
import RedisPool from '@/lib/redis-pool';
import { db } from '@/lib/db';

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const checks: Record<string, { status: 'healthy' | 'warning' | 'critical'; message: string; duration: number }> = {};
  
  try {
    // Check 1: Database connectivity
    const dbStart = Date.now();
    try {
      await db.$queryRaw`SELECT 1`;
      checks.database = {
        status: 'healthy',
        message: 'Database connection successful',
        duration: Date.now() - dbStart,
      };
    } catch (error) {
      checks.database = {
        status: 'critical',
        message: `Database connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - dbStart,
      };
    }
    
    // Check 2: Redis connectivity
    const redisStart = Date.now();
    try {
      const redisHealth = await RedisPool.getInstance().healthCheck();
      checks.redis = {
        status: redisHealth ? 'healthy' : 'critical',
        message: redisHealth ? 'Redis connection successful' : 'Redis connection failed',
        duration: Date.now() - redisStart,
      };
    } catch (error) {
      checks.redis = {
        status: 'critical',
        message: `Redis connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - redisStart,
      };
    }
    
    // Check 3: Memory usage
    const memoryStart = Date.now();
    try {
      const memUsage = process.memoryUsage();
      const memoryPercentage = (memUsage.heapUsed / memUsage.heapTotal) * 100;
      
      let status: 'healthy' | 'warning' | 'critical' = 'healthy';
      let message = `Memory usage: ${memoryPercentage.toFixed(1)}%`;
      
      if (memoryPercentage > 90) {
        status = 'critical';
        message += ' - Critical memory usage';
      } else if (memoryPercentage > 80) {
        status = 'warning';
        message += ' - High memory usage';
      }
      
      checks.memory = {
        status,
        message,
        duration: Date.now() - memoryStart,
      };
    } catch (error) {
      checks.memory = {
        status: 'critical',
        message: `Memory check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - memoryStart,
      };
    }
    
    // Check 4: System load
    const loadStart = Date.now();
    try {
      const os = require('os');
      const loadAvg = os.loadavg();
      const cpuCount = os.cpus().length;
      const loadPercentage = (loadAvg[0] / cpuCount) * 100;
      
      let status: 'healthy' | 'warning' | 'critical' = 'healthy';
      let message = `Load average: ${loadAvg[0].toFixed(2)} (${loadPercentage.toFixed(1)}% of ${cpuCount} CPUs)`;
      
      if (loadPercentage > 80) {
        status = 'critical';
        message += ' - Critical system load';
      } else if (loadPercentage > 60) {
        status = 'warning';
        message += ' - High system load';
      }
      
      checks.systemLoad = {
        status,
        message,
        duration: Date.now() - loadStart,
      };
    } catch (error) {
      checks.systemLoad = {
        status: 'critical',
        message: `System load check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - loadStart,
      };
    }
    
    // Check 5: Auto-scaler status
    const scalerStart = Date.now();
    try {
      const scalerStatus = autoScaler.getStatus();
      const workerHealth = scalerStatus.workers.active / scalerStatus.workers.total;
      
      let status: 'healthy' | 'warning' | 'critical' = 'healthy';
      let message = `Workers: ${scalerStatus.workers.active}/${scalerStatus.workers.total} active`;
      
      if (workerHealth < 0.5) {
        status = 'warning';
        message += ' - Low worker availability';
      } else if (scalerStatus.workers.active === 0) {
        status = 'critical';
        message += ' - No active workers';
      }
      
      checks.autoScaler = {
        status,
        message,
        duration: Date.now() - scalerStart,
      };
    } catch (error) {
      checks.autoScaler = {
        status: 'critical',
        message: `Auto-scaler check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - scalerStart,
      };
    }
    
    // Check 6: Resource manager
    const resourceStart = Date.now();
    try {
      const resourceStats = resourceManager.getResourceStats();
      const resourceHealth = resourceStats.total < 1000; // Arbitrary threshold
      
      let status: 'healthy' | 'warning' | 'critical' = 'healthy';
      let message = `Resources: ${resourceStats.total} tracked, ${(resourceStats.totalSize / 1024 / 1024).toFixed(1)}MB`;
      
      if (!resourceHealth) {
        status = 'warning';
        message += ' - High resource count';
      }
      
      checks.resourceManager = {
        status,
        message,
        duration: Date.now() - resourceStart,
      };
    } catch (error) {
      checks.resourceManager = {
        status: 'critical',
        message: `Resource manager check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - resourceStart,
      };
    }
    
    // Check 7: Metrics collector
    const metricsStart = Date.now();
    try {
      const healthStatus = metricsCollector.getHealthStatus();
      checks.metricsCollector = {
        status: healthStatus.status,
        message: healthStatus.issues.length > 0 ? 
          `Issues: ${healthStatus.issues.join(', ')}` : 
          'Metrics collection healthy',
        duration: Date.now() - metricsStart,
      };
    } catch (error) {
      checks.metricsCollector = {
        status: 'critical',
        message: `Metrics collector check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duration: Date.now() - metricsStart,
      };
    }
    
    // Determine overall health status
    const checkStatuses = Object.values(checks).map(check => check.status);
    const hasCritical = checkStatuses.includes('critical');
    const hasWarning = checkStatuses.includes('warning');
    
    let overallStatus: 'healthy' | 'warning' | 'critical';
    if (hasCritical) {
      overallStatus = 'critical';
    } else if (hasWarning) {
      overallStatus = 'warning';
    } else {
      overallStatus = 'healthy';
    }
    
    const totalDuration = Date.now() - startTime;
    
    const response = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      duration: totalDuration,
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      checks,
      summary: {
        total: Object.keys(checks).length,
        healthy: checkStatuses.filter(s => s === 'healthy').length,
        warning: checkStatuses.filter(s => s === 'warning').length,
        critical: checkStatuses.filter(s => s === 'critical').length,
      },
    };
    
    // Set appropriate HTTP status code
    const httpStatus = overallStatus === 'healthy' ? 200 : overallStatus === 'warning' ? 200 : 503;
    
    return NextResponse.json(response, { status: httpStatus });
    
  } catch (error) {
    console.error('[Health Check] Erro geral:', error);
    
    return NextResponse.json({
      status: 'critical',
      timestamp: new Date().toISOString(),
      duration: Date.now() - startTime,
      error: 'Health check failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 503 });
  }
}
