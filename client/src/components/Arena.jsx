import React, { useEffect, useRef, useState } from 'react';
import { quote } from '../market';
import { explosion, defenseSound } from '../assets';
import { playAudio } from '../utils/animation';

const TAU = Math.PI * 2;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Arena({ fighters, refs, round }) {
  const canvas = useRef(null),
    wind = useRef(0),
    effects = useRef([]),
    previous = useRef(null);
  const [feed, setFeed] = useState(null);
  useEffect(() => {
    let timer,
      stopped = false,
      anchor;
    async function update() {
      try {
        const tick = await quote();
        if (stopped) return;
        anchor ??= tick.price;
        const delta = (tick.price / anchor - 1) * 100;
        wind.current = Math.tanh(delta * 18);
        setFeed({ price: tick.price, delta });
      } catch {
        if (!stopped) {
          setFeed(null);
          wind.current = 0;
          anchor = null;
        }
      }
      if (!stopped) timer = setTimeout(update, document.hidden ? 10000 : 1800);
    }
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        update();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    update();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const old = previous.current;
    previous.current = { round, fighters };
    if (!old || !old.fighters?.[0] || !old.fighters?.[1] || !fighters?.[0] || !fighters?.[1] || round <= old.round)
      return;
    const damage = fighters.map((p, i) => Math.max(0, old.fighters[i].health - p.health));
    const guarding = fighters.map((p, i) => p.mana > old.fighters[i].mana);
    const quiet = reduced();
    const animations = [];
    const start = performance.now();
    fighters.forEach((p, i) => {
      const card = refs[i].current;
      if (!card) return;
      const rect = card.getBoundingClientRect(),
        dir = i === 0 ? -1 : 1;
      const force = damage[i],
        recoil = force ? 8 + force * 4 : 4;
      const color = guarding[i] ? '#6dfaff' : '#ffae57';
      if (!quiet) {
        // Anticipation, contact and damped spring return, sampled in seconds.
        const frames = Array.from({ length: 51 }, (_, j) => {
          const t = j / 50,
            s = Math.max(0, t - 0.22);
          const reach = guarding[i] ? 6 : Math.min(62, rect.height * 0.22);
          const offset =
            t < 0.22
              ? reach * (t / 0.22) ** 3 - 10 * Math.sin((Math.PI * t) / 0.22)
              : Math.exp(-8 * s) * (reach * Math.cos(22 * s) - recoil * 2 * Math.sin(22 * s));
          return {
            transform:
              'perspective(750px) translateY(' +
              dir * offset +
              'px) rotateX(' +
              -dir * offset * 0.35 +
              'deg) rotateZ(' +
              dir * force * Math.exp(-7 * s) * Math.sin(29 * s) +
              'deg)',
            filter:
              'drop-shadow(0 0 ' + (3 + 18 * Math.exp(-((t - 0.22) ** 2) / 0.009)) + 'px ' + color + ')',
          };
        });
        animations.push(card.animate(frames, { duration: 1000 }));
      }
      const x = rect.left + rect.width / 2,
        y = rect.top + rect.height * (i === 0 ? 0.25 : 0.75);
      const shards = Array.from({ length: quiet ? 0 : 12 + force * 5 }, () => {
        const angle = Math.random() * TAU,
          v = (90 + Math.random() * 225) * (1 + force * 0.06);
        return { vx: v * Math.cos(angle), vy: v * Math.sin(angle) - 100 };
      });
      effects.current.push({
        x,
        y,
        dir,
        shards,
        color,
        force,
        guard: guarding[i],
        start: start + (quiet ? 0 : 220),
        label: force ? '−' + force + ' HP' : guarding[i] ? (guarding[1 - i] ? '+3 MANA' : 'BLOCK') : '',
        width: rect.width,
      });
    });
    const sound = setTimeout(
      () => playAudio(damage.some(Boolean) ? explosion : defenseSound).catch(() => {}),
      quiet ? 0 : 220,
    );
    return () => {
      clearTimeout(sound);
      animations.forEach((a) => a.cancel());
    };
  }, [round]);

  useEffect(() => {
    const c = canvas.current,
      ctx = c.getContext('2d');
    let w,
      h,
      id,
      last = performance.now(),
      flow = 0;
    function size() {
      w = innerWidth;
      h = innerHeight;
      const ratio = Math.min(devicePixelRatio, 2);
      c.width = w * ratio;
      c.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      motes?.forEach((m) => {
        m.x %= w || 1;
        m.y %= h || 1;
      });
    }
    let motes;
    size();
    window.addEventListener('resize', size);
    motes = Array.from({ length: 80 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.4 + Math.random() * 1.6,
    }));
    function draw(now) {
      id = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      if (dt < 0.015) return;
      last = now;
      const quiet = reduced();
      flow += (wind.current - flow) * (1 - Math.exp(-3 * dt));
      ctx.clearRect(0, 0, w, h);
      if (!quiet) {
        ctx.fillStyle = flow > 0.01 ? '#ffd2bd' : flow < -0.01 ? '#bcb9b3' : '#f1eeea';
        motes.forEach((m, i) => {
          m.x = (m.x + (flow * 110 + Math.sin(now * 0.001 + i) * 10) * dt * m.r + w) % w;
          m.y = (m.y - dt * 21 * m.r + h) % h;
          ctx.globalAlpha = 0.32 + 0.22 * Math.sin(now * 0.002 + i);
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, TAU);
          ctx.fill();
        });
      }
      effects.current = effects.current.filter((e) => now - e.start < 880);
      for (const e of effects.current) {
        const t = (now - e.start) / 1000;
        if (t < 0) continue;
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.globalAlpha = Math.max(0, 1 - t / 0.88);
        ctx.strokeStyle = e.color;
        ctx.shadowColor = e.color;
        ctx.shadowBlur = 9;
        if (!quiet) {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, e.width * (0.23 + 0.52 * (1 - Math.exp(-6 * t))), 22 + 70 * t, 0, 0, TAU);
          ctx.stroke();
          if (e.guard) {
            ctx.beginPath();
            for (let n = 0; n <= 6; n++)
              ctx.lineTo(Math.sin((n * TAU) / 6) * 58, Math.cos((n * TAU) / 6) * 65);
            ctx.stroke();
          }
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (const p of e.shards) {
            // Air drag, lateral wind and constant gravitational acceleration.
            for (const age of [Math.max(0, t - 0.03), t]) {
              const travel = (1 - Math.exp(-2 * age)) / 2;
              const x = p.vx * travel + flow * 180 * (age - travel),
                y = p.vy * travel + 320 * age * age;
              if (age === t) ctx.lineTo(x, y);
              else ctx.moveTo(x, y);
            }
          }
          ctx.stroke();
        }
        ctx.globalAlpha = Math.min(1, (0.88 - t) * 4);
        ctx.font = 'bold 23px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'white';
        ctx.shadowBlur = 5;
        ctx.shadowColor = 'black';
        ctx.fillText(e.label, 0, quiet ? 0 : -70 * t);
        ctx.restore();
      }
    }
    id = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', size);
    };
  }, []);
  return (
    <>
      <canvas className="arena-fx" aria-hidden="true" ref={canvas} />
      <div className="arena-feed" title="SOL movement since entering the arena drives wind and light only">
        <small>MagicBlock oracle, SOL/USD</small>
        {feed ? (
          <span style={{ color: feed.delta >= 0 ? '#1d6b3a' : '#a72900' }}>
            ${feed.price.toFixed(4)} {feed.delta >= 0 ? '↑' : '↓'} {Math.abs(feed.delta).toFixed(3)}%
          </span>
        ) : (
          <span>Wind neutral</span>
        )}
      </div>
    </>
  );
}
