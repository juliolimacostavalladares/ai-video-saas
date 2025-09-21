import Redis from 'ioredis';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import RedisPool from './redis-pool';

interface CacheConfig {
  ttl: number; // Time to live em segundos
  maxSize: number; // Tamanho máximo em bytes
  compression?: boolean;
}

class DistributedCache {
  private redis: Redis;
  private localCache: Map<string, { data: Buffer; timestamp: number; ttl: number }> = new Map();
  private maxLocalCacheSize: number;
  private currentLocalCacheSize = 0;

  constructor() {
    this.redis = RedisPool.getInstance().getWorker();
    this.maxLocalCacheSize = parseInt(process.env.LOCAL_CACHE_SIZE_MB || '100') * 1024 * 1024; // 100MB default
  }

  private generateKey(type: string, identifier: string): string {
    const hash = crypto.createHash('sha256').update(identifier).digest('hex');
    return `cache:${type}:${hash}`;
  }

  private async compress(data: Buffer): Promise<Buffer> {
    const zlib = await import('zlib');
    return new Promise((resolve, reject) => {
      zlib.gzip(data, (err, compressed) => {
        if (err) reject(err);
        else resolve(compressed);
      });
    });
  }

  private async decompress(data: Buffer): Promise<Buffer> {
    const zlib = await import('zlib');
    return new Promise((resolve, reject) => {
      zlib.gunzip(data, (err, decompressed) => {
        if (err) reject(err);
        else resolve(decompressed);
      });
    });
  }

  private evictOldestLocalCache(): void {
    let oldestKey = '';
    let oldestTimestamp = Date.now();

    for (const [key, value] of this.localCache.entries()) {
      if (value.timestamp < oldestTimestamp) {
        oldestTimestamp = value.timestamp;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      const value = this.localCache.get(oldestKey);
      if (value) {
        this.currentLocalCacheSize -= value.data.length;
        this.localCache.delete(oldestKey);
      }
    }
  }

  private async setLocalCache(key: string, data: Buffer, ttl: number): Promise<void> {
    // Verificar se precisa evictar cache local
    while (this.currentLocalCacheSize + data.length > this.maxLocalCacheSize && this.localCache.size > 0) {
      this.evictOldestLocalCache();
    }

    this.localCache.set(key, {
      data,
      timestamp: Date.now(),
      ttl
    });
    this.currentLocalCacheSize += data.length;
  }

  private getLocalCache(key: string): Buffer | null {
    const cached = this.localCache.get(key);
    if (!cached) return null;

    // Verificar se expirou
    if (Date.now() - cached.timestamp > cached.ttl * 1000) {
      this.currentLocalCacheSize -= cached.data.length;
      this.localCache.delete(key);
      return null;
    }

    return cached.data;
  }

  public async get(type: string, identifier: string): Promise<Buffer | null> {
    const key = this.generateKey(type, identifier);

    // Tentar cache local primeiro
    const localData = this.getLocalCache(key);
    if (localData) {
      console.log(`[Cache] Hit local para ${type}:${identifier}`);
      return localData;
    }

    try {
      // Tentar Redis
      const redisData = await this.redis.getBuffer(key);
      if (redisData) {
        console.log(`[Cache] Hit Redis para ${type}:${identifier}`);
        
        // Decompressar se necessário
        const decompressed = await this.decompress(redisData);
        
        // Armazenar no cache local
        await this.setLocalCache(key, decompressed, 300); // 5 min TTL local
        
        return decompressed;
      }
    } catch (error) {
      console.error(`[Cache] Erro ao buscar no Redis:`, error);
    }

    return null;
  }

  public async set(type: string, identifier: string, data: Buffer, config: CacheConfig): Promise<void> {
    const key = this.generateKey(type, identifier);

    try {
      // Comprimir dados
      const compressed = await this.compress(data);
      
      // Armazenar no Redis com TTL
      await this.redis.setex(key, config.ttl, compressed);
      
      // Armazenar no cache local também
      await this.setLocalCache(key, data, Math.min(config.ttl, 300));
      
      console.log(`[Cache] Armazenado ${type}:${identifier} (${data.length} bytes, comprimido: ${compressed.length} bytes)`);
    } catch (error) {
      console.error(`[Cache] Erro ao armazenar:`, error);
    }
  }

  public async invalidate(type: string, identifier: string): Promise<void> {
    const key = this.generateKey(type, identifier);
    
    // Remover do cache local
    const localCached = this.localCache.get(key);
    if (localCached) {
      this.currentLocalCacheSize -= localCached.data.length;
      this.localCache.delete(key);
    }

    // Remover do Redis
    try {
      await this.redis.del(key);
      console.log(`[Cache] Invalidado ${type}:${identifier}`);
    } catch (error) {
      console.error(`[Cache] Erro ao invalidar no Redis:`, error);
    }
  }

  public async invalidatePattern(pattern: string): Promise<void> {
    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length > 0) {
        await this.redis.del(...keys);
        console.log(`[Cache] Invalidados ${keys.length} itens com padrão: ${pattern}`);
      }
    } catch (error) {
      console.error(`[Cache] Erro ao invalidar padrão:`, error);
    }
  }

  public getStats() {
    return {
      localCacheSize: this.currentLocalCacheSize,
      localCacheItems: this.localCache.size,
      maxLocalCacheSize: this.maxLocalCacheSize,
      localCacheHitRate: 'N/A' // Implementar métricas se necessário
    };
  }
}

// Cache especializado para TTS
export class TTSCache extends DistributedCache {
  async getTTS(text: string, voice: string): Promise<Buffer | null> {
    const identifier = `${voice}:${crypto.createHash('md5').update(text).digest('hex')}`;
    return this.get('tts', identifier);
  }

  async setTTS(text: string, voice: string, audioData: Buffer, ttl = 86400): Promise<void> {
    const identifier = `${voice}:${crypto.createHash('md5').update(text).digest('hex')}`;
    await this.set('tts', identifier, audioData, { ttl, maxSize: 10 * 1024 * 1024 }); // 10MB max
  }
}

// Cache especializado para assets
export class AssetCache extends DistributedCache {
  async getAsset(assetId: string): Promise<Buffer | null> {
    return this.get('asset', assetId);
  }

  async setAsset(assetId: string, assetData: Buffer, ttl = 3600): Promise<void> {
    await this.set('asset', assetId, assetData, { ttl, maxSize: 50 * 1024 * 1024 }); // 50MB max
  }
}

// Cache especializado para composições Remotion
export class CompositionCache extends DistributedCache {
  async getComposition(compositionId: string): Promise<Buffer | null> {
    return this.get('composition', compositionId);
  }

  async setComposition(compositionId: string, compositionData: Buffer, ttl = 1800): Promise<void> {
    await this.set('composition', compositionId, compositionData, { ttl, maxSize: 100 * 1024 * 1024 }); // 100MB max
  }
}

export const ttsCache = new TTSCache();
export const assetCache = new AssetCache();
export const compositionCache = new CompositionCache();
