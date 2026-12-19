import React, { useEffect, useState } from 'react';

interface AnimatedCounterProps {
  value: number;
  formatter?: (val: number) => string;
  duration?: number;
}

export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  formatter = (v) => Math.round(v).toLocaleString('fr-FR'),
  duration = 550,
}) => {
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    const start = performance.now();
    const initial = displayValue;
    const diff = value - initial;
    if (Math.abs(diff) < 0.5) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // easeOutExpo
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      setDisplayValue(initial + diff * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayValue(value);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  return <span className="tabular-nums">{formatter(displayValue)}</span>;
};
