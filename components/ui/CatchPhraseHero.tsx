"use client";

import { useState, useEffect, useRef } from "react";

const catchPhrases = [
  "Say it. Buy it.",
  "Ask. Pay. Relax.",
  "Your market, one message away.",
  "No scroll. Just ask.",
  "Wetin you dey find?"
];

export function CatchPhraseHero() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovering, setIsHovering] = useState(false);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  // Auto-cycle every 5 seconds
  useEffect(() => {
    timerRef.current = window.setInterval(() => {
      setCurrentIndex((i) => (i + 1) % catchPhrases.length);
    }, 5000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  // Pause on hover, resume on leave
  useEffect(() => {
    const element = document.querySelector('.catch-phrase-hero');
    if (!element) return;

    const handleMouseEnter = () => {
      setIsHovering(true);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
    };

    const handleMouseLeave = () => {
      setIsHovering(false);
      timerRef.current = window.setInterval(() => {
        setCurrentIndex((i) => (i + 1) % catchPhrases.length);
      }, 5000);
    };

    element.addEventListener('mouseenter', handleMouseEnter);
    element.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      element.removeEventListener('mouseenter', handleMouseEnter);
      element.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  const currentPhrase = catchPhrases[currentIndex];

  return (
    <section 
      className="catch-phrase-hero min-h-[200px] flex items-center justify-center bg-gradient-to-b from-[#667eea] via-[#764ba2] to-[#6366f1] min-h-[200px] flex items-center justify-center text-center"
    >
      <div className="text-center px-4">
        <h2 
          className={`text-3xl md:text-4xl font-light leading-relaxed tracking-wider opacity-${isHovering ? '0' : '1'} transition-all duration-1000 ease-out transform ${isHovering ? 'translate-y-4' : 'translate-y-0'}`}
        >
          {currentPhrase}
        </h2>
        
        {!isHovering && (
          <button 
            onClick={() => setCurrentIndex((i) => (i + 1) % catchPhrases.length)}
            className="mt-6 px-6 py-3 rounded-full border border-white/20 text-white font-medium text-sm hover:bg-white/10 transition-colors"
          >
            Another
          </button>
        )}
      </div>
    </section>
  );
}