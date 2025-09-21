'use client';

import { useEffect, useState } from 'react';

export default function BullDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 5000); // Atualizar a cada 5 segundos
    return () => clearInterval(interval);
  }, []);

  const fetchStats = async () => {
    try {
      const response = await fetch('/api/queue/stats');
      const data = await response.json();
      setStats(data);
    } catch (error) {
      console.error('Erro ao buscar stats:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-100 p-8">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-3xl font-bold mb-8">Bull Dashboard</h1>
          <div className="text-center">Carregando...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">Bull Dashboard</h1>
          <div className="flex gap-4">
            <button 
              onClick={fetchStats}
              className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
            >
              Atualizar
            </button>
            <a 
              href="/"
              className="bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600"
            >
              Voltar
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-lg font-semibold text-gray-700">Jobs Aguardando</h3>
            <p className="text-3xl font-bold text-yellow-600">{stats?.waiting || 0}</p>
          </div>
          
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-lg font-semibold text-gray-700">Jobs Ativos</h3>
            <p className="text-3xl font-bold text-blue-600">{stats?.active || 0}</p>
          </div>
          
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-lg font-semibold text-gray-700">Jobs Completos</h3>
            <p className="text-3xl font-bold text-green-600">{stats?.completed || 0}</p>
          </div>
          
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-lg font-semibold text-gray-700">Jobs Falhados</h3>
            <p className="text-3xl font-bold text-red-600">{stats?.failed || 0}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-lg shadow">
            <h2 className="text-xl font-semibold mb-4">Estatísticas da Queue</h2>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Total de Jobs:</span>
                <span className="font-bold">{stats?.total || 0}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxa de Sucesso:</span>
                <span className="font-bold">
                  {stats?.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Taxa de Falha:</span>
                <span className="font-bold">
                  {stats?.total > 0 ? Math.round((stats.failed / stats.total) * 100) : 0}%
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h2 className="text-xl font-semibold mb-4">Informações do Redis</h2>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Status:</span>
                <span className="font-bold text-green-600">Conectado</span>
              </div>
              <div className="flex justify-between">
                <span>Queue:</span>
                <span className="font-bold">video-render</span>
              </div>
              <div className="flex justify-between">
                <span>Última Atualização:</span>
                <span className="font-bold">{new Date().toLocaleTimeString()}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-white p-6 rounded-lg shadow">
          <h2 className="text-xl font-semibold mb-4">Dados Completos (JSON)</h2>
          <pre className="bg-gray-100 p-4 rounded overflow-auto text-sm">
            {JSON.stringify(stats, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
