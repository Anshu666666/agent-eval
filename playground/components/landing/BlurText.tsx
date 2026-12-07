'use client';

import { motion, MotionConfig, type Easing, type MotionStyle, type Transition } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Snapshot = Record<string, string | number>;
type Keyframes = Record<string, Array<string | number>>;
type Phase = 'from' | 'in' | 'out' | 'rest';

export type BlurTextEffect = 'blur' | 'zoom' | 'tilt' | 'focus' | 'drift';
export type BlurTextStaggerFrom = 'start' | 'center' | 'end' | 'random';
export type BlurTextTrigger = 'view' | 'load' | 'hover' | 'click';

type BlurTextProps = {
  text?: string;
  delay?: number;
  className?: string;
  animateBy?: 'words' | 'letters';
  direction?: 'top' | 'bottom' | 'left' | 'right';
  threshold?: number;
  rootMargin?: string;
  animationFrom?: Snapshot;
  animationTo?: Snapshot[];
  easing?: Easing | Easing[];
  onAnimationComplete?: () => void;
  stepDuration?: number;
  blur?: number;
  distance?: number;
  effect?: BlurTextEffect;
  staggerFrom?: BlurTextStaggerFrom;
  trigger?: BlurTextTrigger;
  loop?: boolean;
  loopDelay?: number;
  color?: string;
  fromColor?: string;
  focusOnHover?: boolean;
};

const AXES: Record<NonNullable<BlurTextProps['direction']>, ['x' | 'y', number]> = {
  top: ['y', -1],
  bottom: ['y', 1],
  left: ['x', -1],
  right: ['x', 1]
};

const EASE_OUT: Easing = [0.33, 1, 0.68, 1];
const EASE_IN: Easing = [0.55, 0, 0.9, 0.45];
const CSS_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MOVE_KEYS = ['x', 'y', 'scale', 'rotateX', 'rotateY', 'skewX'];
const INSTANT: Transition = { duration: 0 };

const blurTo = (px: number) => `blur(${Math.max(0, px)}px)`;

export default function BlurText({
  text = '',
  delay = 120,
  className = '',
  animateBy = 'words',
  direction = 'top',
  threshold = 0.1,
  rootMargin = '0px',
  onAnimationComplete,
  stepDuration = 0.35,
  blur = 10,
  distance = 40,
  trigger = 'load',
  color,
  focusOnHover = false
}: BlurTextProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [phase, setPhase] = useState<Phase>(() => (trigger === 'load' ? 'in' : 'from'));
  const [focusWord, setFocusWord] = useState(-1);
  const completeRef = useRef(onAnimationComplete);
  completeRef.current = onAnimationComplete;

  const [axis, sign] = AXES[direction] || AXES.top;
  const fromSnapshot: Snapshot = useMemo(() => ({ filter: blurTo(blur), opacity: 0, [axis]: sign * distance }), [blur, axis, sign, distance]);
  const restSnapshot: Snapshot = useMemo(() => ({ filter: blurTo(0), opacity: 1, [axis]: 0 }), [axis]);
  const animateKeyframes: Keyframes = useMemo(() => ({
    filter: [blurTo(blur), blurTo(blur / 2), blurTo(0)],
    opacity: [0, 0.5, 1],
    [axis]: [sign * distance, (-sign * distance) / 10, 0]
  }), [blur, axis, sign, distance]);

  const words = useMemo(() => text.split(' '), [text]);
  const stagger = Math.max(0, delay) / 1000;

  useEffect(() => {
    if (phase !== 'from') return undefined;
    if (trigger === 'load') { setPhase('in'); return undefined; }
    const element = ref.current;
    if (!element) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setPhase('in'); observer.disconnect(); }
    }, { threshold, rootMargin });
    observer.observe(element);
    return () => observer.disconnect();
  }, [phase, trigger, threshold, rootMargin]);

  return (
    <MotionConfig reducedMotion="user">
      <p ref={ref} className={`flex flex-wrap ${className}`} style={{ color }}>
        <span className="sr-only select-none">{text}</span>
        {words.map((word, w) => (
          <span
            key={`word-${w}`}
            className="inline-flex"
            style={focusOnHover && focusWord !== -1 && focusWord !== w ? { filter: 'blur(3px)', opacity: 0.35, transition: `all 0.35s ${CSS_EASE}` } : undefined}
            onPointerEnter={focusOnHover ? () => setFocusWord(w) : undefined}
            onPointerLeave={focusOnHover ? () => setFocusWord(-1) : undefined}
          >
            <motion.span
              aria-hidden="true"
              className="inline-block will-change-[transform,filter,opacity]"
              initial={fromSnapshot}
              animate={phase === 'in' ? animateKeyframes : restSnapshot}
              transition={{ duration: stepDuration * 2, delay: w * stagger, ease: EASE_OUT }}
            >
              {w === words.length - 1 ? word : `${word}\u00A0`}
            </motion.span>
          </span>
        ))}
      </p>
    </MotionConfig>
  );
}
