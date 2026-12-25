import { useState } from 'react';
import { Server } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F1B33] via-[#0A1326] to-[#112445] text-slate-400 p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Server className="w-8 h-8 text-blue-400/70 mb-2" strokeWidth={1.5} />
        <span className="text-xs font-medium text-slate-300 text-center max-w-[200px]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
