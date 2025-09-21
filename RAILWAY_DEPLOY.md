# Deploy no Railway

## Passo a passo para deploy gratuito

### 1. Preparação do Projeto

1. **Fazer commit de todas as mudanças:**
```bash
git add .
git commit -m "Configuração para deploy em produção"
git push origin main
```

### 2. Configuração no Railway

1. **Acesse [Railway.app](https://railway.app)**
2. **Faça login com GitHub**
3. **Clique em "New Project"**
4. **Selecione "Deploy from GitHub repo"**
5. **Escolha seu repositório**

### 3. Configuração dos Serviços

#### 3.1. Serviço Principal (App)
- **Nome:** `ai-video-saas`
- **Build Command:** `npm run build`
- **Start Command:** `npm run start:prod`
- **Port:** `3000`

#### 3.2. Banco de Dados PostgreSQL
1. **Adicione um serviço PostgreSQL**
2. **Railway criará automaticamente a `DATABASE_URL`**

#### 3.3. Redis
1. **Adicione um serviço Redis**
2. **Railway criará automaticamente a `REDIS_URL`**

### 4. Variáveis de Ambiente

Configure as seguintes variáveis no Railway:

```env
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_Y2xpbWJpbmctYmFib29uLTUxLmNsZXJrLmFjY291bnRzLmRldiQ
CLERK_SECRET_KEY=sk_test_ya0RFJPli9tNyDcn16rQdxpln9mCTzFE6YaUr2rODj

# Google AI (Gemini)
GOOGLE_AI_API_KEY=AIzaSyDtJDFEQnABoIIiUfa7opSssQ1g0Yfxu2c

# Pexels API
PEXELS_API_KEY=your-pexels-api-key

# ElevenLabs API
ELEVENLABS_API_KEY=sk_8c1a31cffa6a76a5da7430a57fab603a5adca1c1a4f18b47

# AWS S3
AWS_ACCESS_KEY_ID=jvck2ca45yvhm27jnhdzjhr4ciga
AWS_SECRET_ACCESS_KEY=j2jn5zcgrhjaqztke3vhht7ke4yy43w6linh3arzr5qi7u4kvacb2
AWS_REGION=us-east-1
AWS_S3_BUCKET=yt-saas

# Production settings
NODE_ENV=production
PORT=3000

# Worker settings
RENDER_WORKER_CONCURRENCY=2
RENDER_RATE_LIMIT=5
TTS_WORKER_POOL_SIZE=3
LOCAL_CACHE_SIZE_MB=50
```

### 5. Deploy

1. **Railway fará o deploy automaticamente**
2. **Aguarde a conclusão do build**
3. **Acesse a URL fornecida pelo Railway**

### 6. Configuração do Banco de Dados

Após o deploy, execute as migrações:

```bash
# No terminal do Railway ou localmente
npx prisma db push
```

### 7. Verificação

- **Health Check:** `https://seu-app.railway.app/api/health`
- **Dashboard:** `https://seu-app.railway.app/bull-dashboard`
- **Métricas:** `https://seu-app.railway.app/api/metrics`

## Limitações do Plano Gratuito

- **500 horas de execução por mês**
- **1GB de RAM**
- **1GB de storage**
- **PostgreSQL com 1GB**
- **Redis com 25MB**

## Otimizações para o Plano Gratuito

1. **Reduza a concorrência dos workers**
2. **Use cache agressivamente**
3. **Monitore o uso de recursos**
4. **Configure auto-scaling baseado em demanda**

## Troubleshooting

### Erro de Build
- Verifique se todas as dependências estão no `package.json`
- Confirme se o `build:worker` está funcionando localmente

### Erro de Banco de Dados
- Verifique se a `DATABASE_URL` está configurada
- Execute `npx prisma db push` após o deploy

### Erro de Redis
- Verifique se a `REDIS_URL` está configurada
- Confirme se o serviço Redis está ativo

### Erro de Memória
- Reduza `RENDER_WORKER_CONCURRENCY`
- Reduza `TTS_WORKER_POOL_SIZE`
- Aumente `LOCAL_CACHE_SIZE_MB` para reduzir chamadas externas
