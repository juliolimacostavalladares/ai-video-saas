import { performance } from 'perf_hooks';
import fs from 'fs';
import path from 'path';
import { metricsCollector } from './metrics';

interface ResourceInfo {
  id: string;
  type: 'file' | 'memory' | 'connection' | 'cache';
  path?: string;
  size: number;
  createdAt: number;
  lastAccessed: number;
  ttl?: number;
}

class ResourceManager {
  private resources: Map<string, ResourceInfo> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;
  private isRunning = false;
  private tempDir = '/tmp';

  constructor() {
    this.startCleanup();
  }

  private startCleanup() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    console.log('[Resource Manager] Iniciando gerenciamento de recursos...');
    
    // Limpeza a cada 5 minutos
    this.cleanupInterval = setInterval(async () => {
      await this.performCleanup();
    }, 300000);
    
    // Limpeza imediata
    this.performCleanup();
  }

  // Registrar recurso
  public registerResource(
    id: string,
    type: ResourceInfo['type'],
    size: number,
    path?: string,
    ttl?: number
  ) {
    const resource: ResourceInfo = {
      id,
      type,
      path,
      size,
      createdAt: Date.now(),
      lastAccessed: Date.now(),
      ttl,
    };
    
    this.resources.set(id, resource);
    console.log(`[Resource Manager] Recurso registrado: ${id} (${type}, ${size} bytes)`);
  }

  // Atualizar acesso a recurso
  public updateAccess(id: string) {
    const resource = this.resources.get(id);
    if (resource) {
      resource.lastAccessed = Date.now();
    }
  }

  // Remover recurso
  public removeResource(id: string) {
    const resource = this.resources.get(id);
    if (!resource) return false;
    
    try {
      if (resource.type === 'file' && resource.path && fs.existsSync(resource.path)) {
        fs.unlinkSync(resource.path);
        console.log(`[Resource Manager] Arquivo removido: ${resource.path}`);
      }
      
      this.resources.delete(id);
      return true;
    } catch (error) {
      console.error(`[Resource Manager] Erro ao remover recurso ${id}:`, error);
      return false;
    }
  }

  // Limpeza automática
  private async performCleanup() {
    const startTime = performance.now();
    let cleanedCount = 0;
    let cleanedSize = 0;
    
    console.log('[Resource Manager] Iniciando limpeza de recursos...');
    
    try {
      // Limpar recursos expirados
      const now = Date.now();
      const expiredResources = Array.from(this.resources.values()).filter(resource => {
        if (!resource.ttl) return false;
        return now - resource.lastAccessed > resource.ttl;
      });
      
      for (const resource of expiredResources) {
        if (this.removeResource(resource.id)) {
          cleanedCount++;
          cleanedSize += resource.size;
        }
      }
      
      // Limpar arquivos temporários antigos
      await this.cleanupTempFiles();
      
      // Forçar garbage collection se disponível
      this.forceGarbageCollection();
      
      const duration = performance.now() - startTime;
      
      console.log(`[Resource Manager] Limpeza concluída: ${cleanedCount} recursos, ${cleanedSize} bytes, ${duration.toFixed(2)}ms`);
      
      // Registrar métricas
      metricsCollector.addMetric('cleanup.resources_removed', cleanedCount, 'count');
      metricsCollector.addMetric('cleanup.bytes_freed', cleanedSize, 'bytes');
      metricsCollector.addMetric('cleanup.duration', duration, 'milliseconds');
      
    } catch (error) {
      console.error('[Resource Manager] Erro na limpeza:', error);
      metricsCollector.recordError('resource_cleanup', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  // Limpar arquivos temporários
  private async cleanupTempFiles() {
    try {
      const tempFiles = fs.readdirSync(this.tempDir);
      const now = Date.now();
      const maxAge = 24 * 60 * 60 * 1000; // 24 horas
      
      let tempFilesRemoved = 0;
      let tempSizeRemoved = 0;
      
      for (const file of tempFiles) {
        // Verificar se é um arquivo temporário do nosso sistema
        if (file.startsWith('render-') || file.startsWith('tts-') || file.startsWith('temp-')) {
          const filePath = path.join(this.tempDir, file);
          
          try {
            const stats = fs.statSync(filePath);
            
            if (now - stats.mtime.getTime() > maxAge) {
              const size = stats.size;
              fs.unlinkSync(filePath);
              
              tempFilesRemoved++;
              tempSizeRemoved += size;
              
              console.log(`[Resource Manager] Arquivo temporário removido: ${file} (${size} bytes)`);
            }
          } catch (error) {
            // Arquivo pode ter sido removido por outro processo
            console.warn(`[Resource Manager] Erro ao processar arquivo ${file}:`, error);
          }
        }
      }
      
      if (tempFilesRemoved > 0) {
        console.log(`[Resource Manager] ${tempFilesRemoved} arquivos temporários removidos (${tempSizeRemoved} bytes)`);
        metricsCollector.addMetric('cleanup.temp_files_removed', tempFilesRemoved, 'count');
        metricsCollector.addMetric('cleanup.temp_size_freed', tempSizeRemoved, 'bytes');
      }
      
    } catch (error) {
      console.error('[Resource Manager] Erro na limpeza de arquivos temporários:', error);
    }
  }

  // Forçar garbage collection
  private forceGarbageCollection() {
    if (global.gc) {
      const beforeGC = process.memoryUsage();
      
      try {
        global.gc();
        
        const afterGC = process.memoryUsage();
        const freed = beforeGC.heapUsed - afterGC.heapUsed;
        
        console.log(`[Resource Manager] GC executado: ${freed} bytes liberados`);
        metricsCollector.addMetric('gc.bytes_freed', freed, 'bytes');
        metricsCollector.addMetric('gc.executed', 1, 'count');
        
      } catch (error) {
        console.warn('[Resource Manager] Erro no GC:', error);
      }
    } else {
      console.log('[Resource Manager] GC não disponível (use --expose-gc)');
    }
  }

  // Obter estatísticas de recursos
  public getResourceStats() {
    const resources = Array.from(this.resources.values());
    const now = Date.now();
    
    const stats = {
      total: resources.length,
      byType: {} as Record<string, number>,
      byAge: {
        recent: 0, // < 1 hora
        old: 0,    // 1-24 horas
        ancient: 0, // > 24 horas
      },
      totalSize: 0,
      memoryUsage: process.memoryUsage(),
    };
    
    for (const resource of resources) {
      // Contar por tipo
      stats.byType[resource.type] = (stats.byType[resource.type] || 0) + 1;
      
      // Contar por idade
      const age = now - resource.createdAt;
      if (age < 60 * 60 * 1000) {
        stats.byAge.recent++;
      } else if (age < 24 * 60 * 60 * 1000) {
        stats.byAge.old++;
      } else {
        stats.byAge.ancient++;
      }
      
      // Tamanho total
      stats.totalSize += resource.size;
    }
    
    return stats;
  }

  // Limpeza manual
  public async manualCleanup(force = false) {
    console.log('[Resource Manager] Iniciando limpeza manual...');
    
    const beforeStats = this.getResourceStats();
    await this.performCleanup();
    const afterStats = this.getResourceStats();
    
    const cleaned = beforeStats.total - afterStats.total;
    const sizeFreed = beforeStats.totalSize - afterStats.totalSize;
    
    console.log(`[Resource Manager] Limpeza manual concluída: ${cleaned} recursos, ${sizeFreed} bytes`);
    
    return {
      resourcesRemoved: cleaned,
      bytesFreed: sizeFreed,
      before: beforeStats,
      after: afterStats,
    };
  }

  // Limpar todos os recursos
  public async clearAllResources() {
    console.log('[Resource Manager] Limpando todos os recursos...');
    
    const resources = Array.from(this.resources.values());
    let cleanedCount = 0;
    let cleanedSize = 0;
    
    for (const resource of resources) {
      if (this.removeResource(resource.id)) {
        cleanedCount++;
        cleanedSize += resource.size;
      }
    }
    
    console.log(`[Resource Manager] Todos os recursos limpos: ${cleanedCount} recursos, ${cleanedSize} bytes`);
    
    return {
      resourcesRemoved: cleanedCount,
      bytesFreed: cleanedSize,
    };
  }

  // Parar gerenciador
  public stop() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    
    this.isRunning = false;
    console.log('[Resource Manager] Gerenciador de recursos parado');
  }
}

export const resourceManager = new ResourceManager();

// Função helper para criar arquivo temporário gerenciado
export function createManagedTempFile(prefix: string, extension: string = ''): string {
  const id = `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const filename = `${id}${extension}`;
  const filepath = path.join('/tmp', filename);
  
  // Registrar no gerenciador de recursos
  resourceManager.registerResource(id, 'file', 0, filepath, 60 * 60 * 1000); // 1 hora TTL
  
  return filepath;
}

// Função helper para registrar uso de memória
export function registerMemoryUsage(id: string, size: number, ttl?: number) {
  resourceManager.registerResource(id, 'memory', size, undefined, ttl);
}

// Função helper para atualizar acesso a recurso
export function updateResourceAccess(id: string) {
  resourceManager.updateAccess(id);
}
