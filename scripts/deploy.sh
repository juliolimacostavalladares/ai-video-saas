#!/bin/bash

# Script de deploy para Railway
echo "🚀 Iniciando deploy para Railway..."

# Verificar se estamos no branch main
CURRENT_BRANCH=$(git branch --show-current)
if [ "$CURRENT_BRANCH" != "main" ]; then
    echo "❌ Erro: Deploy deve ser feito do branch main"
    echo "Branch atual: $CURRENT_BRANCH"
    exit 1
fi

# Verificar se há mudanças não commitadas
if [ -n "$(git status --porcelain)" ]; then
    echo "❌ Erro: Há mudanças não commitadas"
    echo "Faça commit de todas as mudanças antes do deploy"
    exit 1
fi

# Build local para verificar se está tudo funcionando
echo "🔨 Fazendo build local..."
npm run build

if [ $? -ne 0 ]; then
    echo "❌ Erro no build local"
    exit 1
fi

echo "✅ Build local concluído com sucesso"

# Push para o repositório
echo "📤 Fazendo push para o repositório..."
git push origin main

if [ $? -ne 0 ]; then
    echo "❌ Erro no push"
    exit 1
fi

echo "✅ Push concluído com sucesso"
echo "🚀 Deploy iniciado no Railway!"
echo "📊 Acompanhe o progresso em: https://railway.app/dashboard"
echo "🌐 Sua aplicação estará disponível em alguns minutos"
