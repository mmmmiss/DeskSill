import React, { useEffect, useRef } from 'react';

export type AmbientParticlePreset = 'none' | 'snow' | 'sakura' | 'rain' | 'sunmotes' | 'stars';

interface AmbientParticlesProps {
  preset: AmbientParticlePreset;
  active: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  phaseSpeed: number;
  rot: number;
  rotSpeed: number;
  tint: string;
}

function createParticles(preset: AmbientParticlePreset, w: number, h: number): Particle[] {
  const list: Particle[] = [];
  if (preset === 'none') return list;

  if (preset === 'snow') {
    const count = 42;
    for (let i = 0; i < count; i++) {
      const depth = 0.35 + Math.random() * 0.65;
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.35) * 0.22 * depth,
        vy: (0.22 + Math.random() * 0.42) * depth,
        size: (1.6 + Math.random() * 3.4) * depth,
        alpha: (0.2 + Math.random() * 0.45) * depth,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.004 + Math.random() * 0.008,
        rot: 0,
        rotSpeed: 0,
        tint: '255, 255, 255',
      });
    }
  } else if (preset === 'sakura') {
    const count = 18;
    const tints = ['255, 218, 232', '255, 198, 220', '255, 236, 244'];
    for (let i = 0; i < count; i++) {
      const depth = 0.5 + Math.random() * 0.5;
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (0.28 + Math.random() * 0.32) * depth,
        vy: (0.24 + Math.random() * 0.34) * depth,
        size: (4.2 + Math.random() * 4.5) * depth,
        alpha: (0.38 + Math.random() * 0.35) * depth,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.008 + Math.random() * 0.01,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.018,
        tint: tints[i % tints.length],
      });
    }
  } else if (preset === 'rain') {
    const count = 38;
    for (let i = 0; i < count; i++) {
      const depth = 0.4 + Math.random() * 0.6;
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: -0.75 * depth,
        vy: (4.8 + Math.random() * 4.2) * depth,
        size: (12 + Math.random() * 18) * depth,
        alpha: (0.09 + Math.random() * 0.14) * depth,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.01,
        rot: 0,
        rotSpeed: 0,
        tint: '220, 236, 252',
      });
    }
  } else if (preset === 'sunmotes') {
    const count = 30;
    const tints = ['255, 246, 214', '255, 252, 235', '255, 234, 182'];
    for (let i = 0; i < count; i++) {
      list.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.4) * 0.16,
        vy: -(0.06 + Math.random() * 0.16),
        size: 1.5 + Math.random() * 3.0,
        alpha: 0.16 + Math.random() * 0.34,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.01 + Math.random() * 0.014,
        rot: 0,
        rotSpeed: 0,
        tint: tints[i % tints.length],
      });
    }
  } else if (preset === 'stars') {
    const count = 34;
    const tints = ['255, 244, 214', '230, 240, 255', '255, 224, 178'];
    for (let i = 0; i < count; i++) {
      const isUpper = i < 22;
      list.push({
        x: Math.random() * w,
        y: isUpper ? Math.random() * h * 0.56 : Math.random() * h,
        vx: isUpper ? 0 : (Math.random() - 0.5) * 0.14,
        vy: isUpper ? 0 : -(0.05 + Math.random() * 0.12),
        size: isUpper ? 1.1 + Math.random() * 1.9 : 1.6 + Math.random() * 2.6,
        alpha: 0.22 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        phaseSpeed: 0.012 + Math.random() * 0.02,
        rot: 0,
        rotSpeed: 0,
        tint: tints[i % tints.length],
      });
    }
  }

  return list;
}

/**
 * 超轻柔实时氛围微粒层（雪雾漂浮 / 樱瓣轻落 / 日光尘埃 / 微雨 / 星点）。
 * 仅在自习室可见且页面激活时运行，离开自习室或窗口不可见时自动停帧，零后台 GPU 占用。
 */
export const AmbientParticles: React.FC<AmbientParticlesProps> = ({ preset, active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active || preset === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let particles: Particle[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = createParticles(preset, width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    let lastTs = performance.now();

    const frame = (ts: number) => {
      rafId = window.requestAnimationFrame(frame);
      if (document.hidden) {
        lastTs = ts;
        return;
      }
      const dt = Math.min(2.2, Math.max(0.4, (ts - lastTs) / 16.67));
      lastTs = ts;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.phaseSpeed * dt;
        p.rot += p.rotSpeed * dt;

        if (preset === 'snow') {
          p.x += (p.vx + Math.sin(p.phase) * 0.24) * dt;
          p.y += p.vy * dt;
          if (p.y > height + 12) {
            p.y = -10;
            p.x = Math.random() * width;
          }
          if (p.x > width + 12) p.x = -10;
          if (p.x < -12) p.x = width + 10;

          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 1.6);
          grad.addColorStop(0, `rgba(${p.tint}, ${p.alpha})`);
          grad.addColorStop(1, `rgba(${p.tint}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (preset === 'sakura') {
          p.x += (p.vx + Math.sin(p.phase) * 0.35) * dt;
          p.y += (p.vy + Math.cos(p.phase * 0.7) * 0.12) * dt;
          if (p.y > height + 20 || p.x > width + 20) {
            if (Math.random() < 0.65) {
              p.x = Math.random() * width * 0.85;
              p.y = -14;
            } else {
              p.x = -14;
              p.y = Math.random() * height * 0.55;
            }
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, 0.55 + Math.abs(Math.sin(p.phase)) * 0.45);
          ctx.fillStyle = `rgba(${p.tint}, ${p.alpha})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (preset === 'rain') {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > height * 0.82 + 24) {
            p.y = -24;
            p.x = Math.random() * (width + 80);
          }
          ctx.strokeStyle = `rgba(${p.tint}, ${p.alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.vx * 1.6, p.y + p.size);
          ctx.stroke();
        } else if (preset === 'sunmotes' || preset === 'stars') {
          p.x += (p.vx + Math.sin(p.phase) * 0.08) * dt;
          p.y += p.vy * dt;
          if (p.y < -12) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x > width + 12) p.x = -10;
          if (p.x < -12) p.x = width + 10;

          const twinkle = 0.45 + 0.55 * Math.sin(p.phase);
          const a = p.alpha * twinkle;
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 2.2);
          grad.addColorStop(0, `rgba(${p.tint}, ${a})`);
          grad.addColorStop(0.5, `rgba(${p.tint}, ${a * 0.4})`);
          grad.addColorStop(1, `rgba(${p.tint}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [preset, active]);

  if (!active || preset === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
};
