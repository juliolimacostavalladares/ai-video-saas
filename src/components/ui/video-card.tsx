'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { 
  Play, 
  Download, 
  Share2, 
  MoreHorizontal, 
  Clock, 
  CheckCircle, 
  XCircle, 
  AlertTriangle,
  Pause,
  RefreshCw,
  Info,
  X
} from 'lucide-react';

interface VideoCardProps {
  id: string;
  title: string;
  description: string;
  duration: string;
  quality: 'HD' | '4K' | 'QUEUE' | 'FAILED';
  status: 'completed' | 'processing' | 'failed' | 'queued';
  thumbnailUrl?: string;
  videoUrl?: string;
  progress?: number;
  eta?: string;
  date?: string;
  resolution?: string;
  size?: string;
  views?: number;
  errorMessage?: string;
  queuePosition?: number;
  onPlay?: () => void;
  onDownload?: () => void;
  onShare?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
  onPause?: () => void;
}

export function VideoCard({
  id,
  title,
  description,
  duration,
  quality,
  status,
  thumbnailUrl,
  videoUrl,
  progress = 0,
  eta,
  date,
  resolution,
  size,
  views = 0,
  errorMessage,
  queuePosition,
  onPlay,
  onDownload,
  onShare,
  onRetry,
  onCancel,
  onPause,
}: VideoCardProps) {
  const [isHovered, setIsHovered] = useState(false);

  const getQualityBadge = () => {
    const variants = {
      HD: 'bg-green-100 text-green-800',
      '4K': 'bg-purple-100 text-purple-800',
      QUEUE: 'bg-yellow-100 text-yellow-800',
      FAILED: 'bg-red-100 text-red-800',
    };
    return variants[quality] || 'bg-gray-100 text-gray-800';
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'processing':
        return <Clock className="w-4 h-4 text-blue-500" />;
      case 'failed':
        return <XCircle className="w-4 h-4 text-red-500" />;
      case 'queued':
        return <Clock className="w-4 h-4 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'completed':
        return 'Completed';
      case 'processing':
        return 'In Progress';
      case 'failed':
        return 'Failed';
      case 'queued':
        return 'Queued';
      default:
        return '';
    }
  };

  const getThumbnailContent = () => {
    if (status === 'completed' && videoUrl) {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            onClick={onPlay}
            className="w-16 h-16 bg-white/20 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-white/30 transition-colors"
          >
            <Play className="w-8 h-8 text-white fill-white" />
          </button>
        </div>
      );
    }

    if (status === 'processing') {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    if (status === 'failed') {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <AlertTriangle className="w-8 h-8 text-red-500" />
        </div>
      );
    }

    if (status === 'queued') {
      return (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }

    return null;
  };

  const getActionButton = () => {
    switch (status) {
      case 'completed':
        return (
          <button
            onClick={onDownload}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>
        );
      case 'processing':
        return (
          <button
            onClick={onPause}
            className="flex items-center space-x-2 px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors"
          >
            <Pause className="w-4 h-4" />
            <span>Processing...</span>
          </button>
        );
      case 'failed':
        return (
          <button
            onClick={onRetry}
            className="flex items-center space-x-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        );
      case 'queued':
        return (
          <button
            onClick={onCancel}
            className="flex items-center space-x-2 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Queued</span>
          </button>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="bg-white rounded-xl shadow-lg overflow-hidden hover:shadow-xl transition-shadow duration-300"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Thumbnail */}
      <div className="relative aspect-video bg-gray-800">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={title}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gray-800" />
        )}
        
        {/* Overlay */}
        <div className="absolute inset-0 bg-black/20" />
        
        {/* Duration */}
        <div className="absolute top-3 left-3">
          <span className="bg-black/70 text-white text-sm px-2 py-1 rounded">
            {duration}
          </span>
        </div>
        
        {/* Quality Badge */}
        <div className="absolute top-3 right-3">
          <span className={cn(
            "text-xs px-2 py-1 rounded font-medium",
            getQualityBadge()
          )}>
            {quality}
          </span>
        </div>
        
        {/* Thumbnail Content */}
        {getThumbnailContent()}
      </div>

      {/* Content */}
      <div className="p-4">
        {/* Title and Description */}
        <div className="mb-3">
          <h3 className="font-semibold text-gray-900 text-lg mb-1 line-clamp-1">
            {title}
          </h3>
          <p className="text-gray-600 text-sm line-clamp-1">
            {description}
          </p>
        </div>

        {/* Status */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            {getStatusIcon()}
            <span className="text-sm font-medium text-gray-700">
              {getStatusText()}
            </span>
          </div>
          {date && (
            <span className="text-sm text-gray-500">
              {date}
            </span>
          )}
        </div>

        {/* Progress Bar */}
        {status === 'processing' && (
          <div className="mb-3">
            <div className="flex justify-between text-sm text-gray-600 mb-1">
              <span>Rendering {progress}%</span>
              {eta && <span>ETA: {eta}</span>}
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {/* Queue Position */}
        {status === 'queued' && queuePosition && (
          <div className="mb-3">
            <p className="text-sm text-gray-600">
              Position {queuePosition} in queue
            </p>
          </div>
        )}

        {/* Error Message */}
        {status === 'failed' && errorMessage && (
          <div className="mb-3">
            <p className="text-sm text-red-600">
              Error: {errorMessage}
            </p>
          </div>
        )}

        {/* Details */}
        <div className="flex justify-between text-sm text-gray-500 mb-4">
          <div className="flex space-x-4">
            {resolution && <span>{resolution}</span>}
            {size && <span>{size}</span>}
          </div>
          <span>{views} views</span>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between">
          {getActionButton()}
          
          <div className="flex items-center space-x-2">
            {status === 'completed' && (
              <>
                <button
                  onClick={onShare}
                  className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </>
            )}
            {status === 'processing' && (
              <button
                onClick={onPause}
                className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <Pause className="w-4 h-4" />
              </button>
            )}
            {status === 'failed' && (
              <button className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors">
                <Info className="w-4 h-4" />
              </button>
            )}
            {status === 'queued' && (
              <button
                onClick={onCancel}
                className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
