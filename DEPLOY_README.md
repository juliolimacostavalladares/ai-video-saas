# 🚀 Deploy em Host Gratuito - AI Video SaaS

## 📋 Resumo da Configuração

Seu projeto está configurado para deploy gratuito no **Railway** com:

- ✅ **Next.js** (Frontend)
- ✅ **Node.js** (Backend/API)
- ✅ **PostgreSQL** (Banco de dados)
- ✅ **Redis** (Cache e filas)
- ✅ **Workers** (Processamento de vídeo)
- ✅ **BullMQ** (Gerenciamento de filas)

## 🎯 Próximos Passos

### 1. **Preparar o Repositório**
```bash
# Fazer commit de todas as mudanças
git add .
git commit -m "Configuração para deploy em produção"
git push origin main
```

### 2. **Deploy no Railway**

1. **Acesse [Railway.app](https://railway.app)**
2. **Faça login com GitHub**
3. **Clique em "New Project" → "Deploy from GitHub repo"**
4. **Selecione seu repositório**

### 3. **Configurar Serviços**

#### 3.1. Serviço Principal
- **Nome:** `ai-video-saas`
- **Build Command:** `npm run build`
- **Start Command:** `npm run start:prod`

#### 3.2. Adicionar PostgreSQL
- Clique em "+" → "Database" → "PostgreSQL"
- Railway criará automaticamente a `DATABASE_URL`

#### 3.3. Adicionar Redis
- Clique em "+" → "Database" → "Redis"
- Railway criará automaticamente a `REDIS_URL`

### 4. **Configurar Variáveis de Ambiente**

No painel do Railway, vá em "Variables" e adicione:

```env
# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_Y2xpbWJpbmctYmFib29uLTUxLmNsZXJrLmFjY291bnRzLmRldiQ
CLERK_SECRET_KEY=sk_test_ya0RFJPli9tNyDcn16rQdxpln9mCTzFE6YaUr2rODj

# Google AI (Gemini)
GOOGLE_AI_API_KEY=AIzaSyDtJDFEQnABoIIiUfa7opSssQ1g0Yfxu2c

# Pexels API (obtenha em https://www.pexels.com/api/)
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

# Worker settings (otimizado para plano gratuito)
RENDER_WORKER_CONCURRENCY=1
RENDER_RATE_LIMIT=3
TTS_WORKER_POOL_SIZE=2
LOCAL_CACHE_SIZE_MB=25
```

### 5. **Configurar Banco de Dados**

Após o deploy, execute no terminal do Railway:

```bash
npx prisma db push
```

### 6. **Verificar Deploy**

- **App:** `https://seu-app.railway.app`
- **Health Check:** `https://seu-app.railway.app/api/health`
- **Dashboard:** `https://seu-app.railway.app/bull-dashboard`

## 🔧 Arquivos de Configuração Criados

- `railway.json` - Configuração do Railway
- `nixpacks.toml` - Configuração de build
- `Dockerfile.production` - Docker para produção
- `env.production.example` - Exemplo de variáveis
- `scripts/deploy.sh` - Script de deploy
- `RAILWAY_DEPLOY.md` - Guia detalhado

## 💰 Limitações do Plano Gratuito

- **500 horas/mês** de execução
- **1GB RAM**
- **1GB storage**
- **PostgreSQL 1GB**
- **Redis 25MB**

## 🚨 Troubleshooting

### Erro de Build
```bash
# Teste localmente
npm run build
```

### Erro de Banco
```bash
# No Railway terminal
npx prisma db push
```

### Erro de Memória
- Reduza `RENDER_WORKER_CONCURRENCY` para 1
- Reduza `TTS_WORKER_POOL_SIZE` para 2

## 📊 Monitoramento

- **Railway Dashboard:** Métricas de uso
- **Bull Dashboard:** Status das filas
- **Health Check:** Status da aplicação

## 🎉 Pronto!

Sua aplicação estará rodando gratuitamente no Railway! 🚀
