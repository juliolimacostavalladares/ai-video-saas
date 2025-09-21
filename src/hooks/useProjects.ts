'use client';

import { useState, useEffect } from 'react';
import { useSSE } from './useSSE';

export interface Project {
  id: string;
  title: string;
  description?: string;
  prompt: string;
  status: 'DRAFT' | 'PLANNING' | 'GENERATING_ASSETS' | 'RENDERING' | 'DONE' | 'FAILED';
  videoUrl?: string;
  thumbnailUrl?: string;
  duration?: number;
  createdAt: string;
  updatedAt: string;
  brand?: any;
  planJson?: any;
  renderJobs: Array<{
    id: string;
    status: 'QUEUED' | 'RUNNING' | 'DONE' | 'ERROR' | 'CANCELLED';
    progress: number;
    createdAt: string;
    errorMsg?: string;
  }>;
  _count: {
    assets: number;
  };
}

export interface CreateProjectData {
  title: string;
  prompt: string;
  duration?: number;
  style?: string;
  brand?: any;
}

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { isConnected, lastEvent } = useSSE();

  // Buscar projetos
  const fetchProjects = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/projects');
      
      if (!response.ok) {
        throw new Error('Erro ao carregar projetos');
      }
      
      const data = await response.json();
      setProjects(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido');
    } finally {
      setLoading(false);
    }
  };

  // Criar projeto
  const createProject = async (data: CreateProjectData) => {
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erro ao criar projeto');
      }

      const newProject = await response.json();
      setProjects(prev => [newProject, ...prev]);
      return newProject;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar projeto');
      throw err;
    }
  };

  // Funções de plano e renderização removidas - agora são automáticas no backend

  // Deletar projeto
  const deleteProject = async (projectId: string) => {
    try {
      const response = await fetch(`/api/projects/${projectId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erro ao deletar projeto');
      }

      setProjects(prev => prev.filter(p => p.id !== projectId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao deletar projeto');
      throw err;
    }
  };

  // Converter projeto para formato do VideoCard
  const projectToVideoCard = (project: Project) => {
    const latestJob = project.renderJobs && project.renderJobs.length > 0 ? project.renderJobs[0] : null;
    
    // Determinar status do card
    let cardStatus: 'completed' | 'processing' | 'failed' | 'queued' = 'completed';
    let quality: 'HD' | '4K' | 'QUEUE' | 'FAILED' = 'HD';
    
    switch (project.status) {
      case 'DRAFT':
        cardStatus = 'queued';
        quality = 'QUEUE';
        break;
      case 'PLANNING':
      case 'GENERATING_ASSETS':
      case 'RENDERING':
        cardStatus = 'processing';
        quality = 'HD';
        break;
      case 'DONE':
        cardStatus = 'completed';
        quality = 'HD';
        break;
      case 'FAILED':
        cardStatus = 'failed';
        quality = 'FAILED';
        break;
    }

    return {
      id: project.id,
      title: project.title,
      description: project.description || project.prompt,
      duration: project.duration ? `${Math.floor(project.duration / 60)}:${(project.duration % 60).toString().padStart(2, '0')}` : '--:--',
      quality,
      status: cardStatus,
      thumbnailUrl: project.thumbnailUrl,
      videoUrl: project.videoUrl,
      progress: latestJob?.progress || 0,
      eta: latestJob?.status === 'RUNNING' ? '3 min' : undefined,
      date: new Date(project.updatedAt).toLocaleDateString('en-US', { 
        month: 'short', 
        day: 'numeric', 
        year: 'numeric' 
      }),
      resolution: '1920x1080',
      size: project.videoUrl ? '~45 MB' : '-- MB',
      views: 0,
      errorMessage: latestJob?.errorMsg,
      queuePosition: latestJob?.status === 'QUEUED' ? 1 : undefined,
    };
  };

  // Tratar eventos SSE
  useEffect(() => {
    if (lastEvent) {
      switch (lastEvent.type) {
        case 'project_created':
          setProjects(prev => [lastEvent.data, ...prev]);
          break;
        case 'project_updated':
          setProjects(prev => 
            prev.map(project => 
              project.id === lastEvent.data.id ? lastEvent.data : project
            )
          );
          break;
        case 'project_deleted':
          setProjects(prev => 
            prev.filter(project => project.id !== lastEvent.data.id)
          );
          break;
        case 'job_progress':
          setProjects(prev => 
            prev.map(project => {
              if (project.id === lastEvent.data.projectId) {
                return {
                  ...project,
                  renderJobs: project.renderJobs.map(job => 
                    String(job.id) === String(lastEvent.data.jobId) 
                      ? { ...job, progress: lastEvent.data.progress }
                      : job
                  )
                };
              }
              return project;
            })
          );
          break;
        case 'job_error':
          setProjects(prev => 
            prev.map(project => {
              if (project.id === lastEvent.data.projectId) {
                return {
                  ...project,
                  status: 'FAILED' as const,
                  renderJobs: project.renderJobs.map(job => 
                    String(job.id) === String(lastEvent.data.jobId) 
                      ? { ...job, status: 'ERROR' as const, errorMsg: lastEvent.data.error }
                      : job
                  )
                };
              }
              return project;
            })
          );
          break;
      }
    }
  }, [lastEvent]);

  useEffect(() => {
    fetchProjects();
  }, []);

  return {
    projects,
    loading,
    error,
    isConnected,
    fetchProjects,
    createProject,
    deleteProject,
    projectToVideoCard,
  };
}
