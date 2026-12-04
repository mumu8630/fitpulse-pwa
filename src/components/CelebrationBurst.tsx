import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';

interface CelebrationBurstProps {
  triggerKey: number;
  emojis?: string[];
}

interface Particle {
  id: number;
  tx: string;
  ty: string;
  rot: string;
  emoji?: string;
  color?: string;
  delay: string;
}

const COLORS = ['#10b981', '#f97316', '#6366f1', '#f59e0b', '#ec4899', '#06b6d4'];

export function CelebrationBurst({
  triggerKey,
  emojis = ['🎉', '🔥', '💪', '✨', '🏆'],
}: CelebrationBurstProps) {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    if (triggerKey <= 0) return;

    const generated: Particle[] = [];
    const total = 20;
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i) / total + (Math.random() * 0.35 - 0.17);
      const dist = 70 + Math.random() * 85;
      const tx = `${Math.round(Math.cos(angle) * dist)}px`;
      const ty = `${Math.round(Math.sin(angle) * dist - 20)}px`;
      const rot = `${Math.round(Math.random() * 260 - 130)}deg`;
      const isEmoji = i % 2 === 0;
      generated.push({
        id: i,
        tx,
        ty,
        rot,
        emoji: isEmoji ? emojis[i % emojis.length] : undefined,
        color: isEmoji ? undefined : COLORS[i % COLORS.length],
        delay: `${(i % 4) * 35}ms`,
      });
    }
    setParticles(generated);

    const timer = window.setTimeout(() => {
      setParticles([]);
    }, 1300);

    return () => window.clearTimeout(timer);
  }, [triggerKey, emojis]);

  if (particles.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden">
      <div className="relative w-1 h-1">
        {particles.map((p) => {
          const style: CSSProperties & Record<string, string> = {
            '--tx': p.tx,
            '--ty': p.ty,
            '--rot': p.rot,
            animationDelay: p.delay,
          };
          return p.emoji ? (
            <span
              key={p.id}
              style={style}
              className="absolute left-0 top-0 text-2xl select-none animate-confetti"
            >
              {p.emoji}
            </span>
          ) : (
            <span
              key={p.id}
              style={{ ...style, backgroundColor: p.color }}
              className="absolute left-0 top-0 w-2.5 h-2.5 rounded-full animate-confetti"
            />
          );
        })}
      </div>
    </div>
  );
}
