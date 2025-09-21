#!/bin/bash

# Script de setup para AI Video SaaS
echo "🎬 Configurando AI Video SaaS..."

# Verificar Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js não encontrado. Instale Node.js 18+ primeiro."
    exit 1
fi

# Verificar versão do Node
NODE_VERSION=$(node -v | cut -d'v' -f2)
REQUIRED_VERSION="18.0.0"
if [ "$(printf '%s\n' "$REQUIRED_VERSION" "$NODE_VERSION" | sort -V | head -n1)" != "$REQUIRED_VERSION" ]; then
    echo "❌ Node.js versão $NODE_VERSION encontrada. Necessário 18.0.0 ou superior."
    exit 1
fi

echo "✅ Node.js $NODE_VERSION encontrado"

# Instalar dependências
echo "📦 Instalando dependências..."
npm install

# Verificar se .env existe
if [ ! -f .env ]; then
    echo "⚙️ Criando arquivo .env..."
    cp env.example .env
    echo "📝 Configure as variáveis de ambiente no arquivo .env"
fi

# Verificar PostgreSQL
echo "🐘 Verificando PostgreSQL..."
if command -v psql &> /dev/null; then
    echo "✅ PostgreSQL encontrado"
else
    echo "⚠️ PostgreSQL não encontrado. Instale PostgreSQL ou use Docker."
fi

# Verificar Redis
echo "🔴 Verificando Redis..."
if command -v redis-cli &> /dev/null; then
    echo "✅ Redis encontrado"
else
    echo "⚠️ Redis não encontrado. Instale Redis ou use Docker."
fi

# Gerar cliente Prisma
echo "🔧 Gerando cliente Prisma..."
npx prisma generate

# Build do worker
echo "🏗️ Compilando worker..."
npm run build:worker

echo ""
echo "🎉 Setup concluído!"
echo ""
echo "📋 Próximos passos:"
echo "1. Configure as variáveis de ambiente no arquivo .env"
echo "2. Configure o banco de dados: npm run db:push"
echo "3. Inicie a aplicação: npm run dev"
echo "4. Em outro terminal, inicie o worker: npm run worker"
echo ""
echo "🌐 Acesse http://localhost:3000 quando estiver pronto!"
