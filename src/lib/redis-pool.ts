import Redis, { Cluster } from 'ioredis';

// Configuração de pool de conexões Redis otimizada
class RedisPool {
  private static instance: RedisPool;
  private publisher!: Redis;
  private subscriber!: Redis;
  private workers: Redis[] = [];
  private maxWorkers: number;
  private currentWorkerIndex = 0;

  private constructor() {
    this.maxWorkers = parseInt(process.env.REDIS_WORKER_POOL_SIZE || '10');
    this.initializeConnections();
  }

  public static getInstance(): RedisPool {
    if (!RedisPool.instance) {
      RedisPool.instance = new RedisPool();
    }
    return RedisPool.instance;
  }

  private initializeConnections() {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      keepAlive: 30000,
      connectTimeout: 10000,
      commandTimeout: 5000,
      // Configurações de performance
      maxMemoryPolicy: 'allkeys-lru',
      tcpKeepAlive: true,
      // Pool de conexões
      family: 4,
      db: parseInt(process.env.REDIS_DB || '0'),
    };

    // Publisher para eventos SSE
    this.publisher = new Redis(redisConfig);
    
    // Subscriber para eventos SSE
    this.subscriber = new Redis(redisConfig);

    // Pool de workers para operações de fila
    for (let i = 0; i < this.maxWorkers; i++) {
      const worker = new Redis(redisConfig);
      this.workers.push(worker);
    }

    this.setupErrorHandling();
  }

  private setupErrorHandling() {
    const handleError = (redis: Redis, name: string) => {
      redis.on('error', (err) => {
        console.error(`[Redis ${name}] Erro de conexão:`, err);
      });

      redis.on('connect', () => {
        console.log(`[Redis ${name}] Conectado com sucesso`);
      });

      redis.on('ready', () => {
        console.log(`[Redis ${name}] Pronto para uso`);
      });
    };

    handleError(this.publisher, 'Publisher');
    handleError(this.subscriber, 'Subscriber');
    
    this.workers.forEach((worker, index) => {
      handleError(worker, `Worker-${index}`);
    });
  }

  public getPublisher(): Redis {
    return this.publisher;
  }

  public getSubscriber(): Redis {
    return this.subscriber;
  }

  public getWorker(): Redis {
    // Round-robin para distribuir carga
    const worker = this.workers[this.currentWorkerIndex];
    this.currentWorkerIndex = (this.currentWorkerIndex + 1) % this.maxWorkers;
    return worker;
  }

  public getAllWorkers(): Redis[] {
    return [...this.workers];
  }

  public async healthCheck(): Promise<boolean> {
    try {
      const promises = [
        this.publisher.ping(),
        this.subscriber.ping(),
        ...this.workers.map(worker => worker.ping())
      ];
      
      await Promise.all(promises);
      return true;
    } catch (error) {
      console.error('[Redis Pool] Health check falhou:', error);
      return false;
    }
  }

  public async close(): Promise<void> {
    const closePromises = [
      this.publisher.quit(),
      this.subscriber.quit(),
      ...this.workers.map(worker => worker.quit())
    ];

    await Promise.all(closePromises);
    console.log('[Redis Pool] Todas as conexões fechadas');
  }
}

export default RedisPool;
