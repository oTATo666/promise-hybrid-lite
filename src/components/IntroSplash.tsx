import { useState } from 'react';

interface IntroSplashProps {
  visible: boolean;
  skipLabel: string;
  onFinish: () => void;
}

export function IntroSplash({ visible, skipLabel, onFinish }: IntroSplashProps) {
  const [fadingOut, setFadingOut] = useState(false);

  if (!visible) return null;

  const triggerExit = () => {
    if (fadingOut) return;
    setFadingOut(true);
    window.setTimeout(() => {
      setFadingOut(false);
      onFinish();
    }, 340);
  };

  return (
    <div
      className={`intro-splash-overlay ${fadingOut ? 'intro-splash-fadeout' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="PROMISE Hybrid Lite Intro"
      data-testid="intro-splash"
    >
      <button
        type="button"
        className="btn-skip-intro"
        onClick={triggerExit}
        data-testid="skip-intro-btn"
      >
        {skipLabel}
      </button>

      <video
        className="intro-splash-video"
        src="/intro-splash.mp4"
        autoPlay
        muted
        playsInline
        onEnded={triggerExit}
        onError={triggerExit}
      />
    </div>
  );
}
