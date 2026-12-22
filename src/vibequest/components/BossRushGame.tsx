import { useEffect, useRef, useState, useCallback } from 'react';
import { GardenGuardEngine, GARDEN_BOSSES } from '@/vibequest/lib/gardenGuard';
import { Character } from '@/vibequest/useCharacters';
import { TouchGamepad, TouchState } from '@/vibequest/components/TouchGamepad';
import landingBackground from '@/assets/vibequest/landing-background.webp';

interface BossRushGameProps {
  selectedCharacter: Character;
  onBack: () => void;
  onChangeCharacter?: () => void;
  onChangeMode?: () => void;
}

/**
 * Garden Guard (it was the Root Pack boss rush): one fight in three phases,
 * the Shovel, the Lizard and the Super Fly. The engine runs all three back to
 * back; this page only owns the menus around it.
 */
export const BossRushGame = ({ selectedCharacter, onBack, onChangeCharacter, onChangeMode }: BossRushGameProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GardenGuardEngine | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const [score, setScore] = useState(0);
  const [phase, setPhase] = useState(1);
  const [isTouch, setIsTouch] = useState(false);

  useEffect(() => {
    const check = () =>
      setIsTouch(
        typeof window !== 'undefined' &&
          ('ontouchstart' in window || window.matchMedia('(pointer: coarse)').matches),
      );
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const handleTouchInput = useCallback((state: TouchState) => {
    engineRef.current?.setTouchControls(state);
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = new GardenGuardEngine(canvasRef.current, {
      onScoreUpdate: setScore,
      onPlayerHit: () => {},
      onGameOver: () => setIsGameOver(true),
      onVictory: () => setIsVictory(true),
      onBossHealthUpdate: () => {},
      onPhase: (n) => setPhase(n),
    });
    engineRef.current = engine;
    let live = true;
    engine.loadImage(selectedCharacter.image_url, 'player').finally(() => {
      if (!live) return;
      engine.init();
      setIsReady(true);
    });
    return () => { live = false; engine.dispose(); };
  }, [selectedCharacter]);

  const handleStart = useCallback(() => {
    setIsStarted(true);
    setIsGameOver(false);
    setIsVictory(false);
    engineRef.current?.start();
  }, []);

  const handleRestart = useCallback(() => {
    setIsStarted(true);
    setIsGameOver(false);
    setIsVictory(false);
    setScore(0);
    engineRef.current?.restart();
  }, []);

  const handleGoBack = useCallback(() => {
    engineRef.current?.stop();
    onBack();
  }, [onBack]);

  const showMenu = !isStarted || isGameOver || isVictory;

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden">
      <canvas
        ref={canvasRef}
        width={900}
        height={550}
        className="border-2 sm:border-4 border-lime-500 rounded-lg touch-none"
        style={{
          width: '100%',
          height: 'auto',
          maxWidth: 'min(100vw, calc((100vh - 180px) * 900 / 550))',
          maxHeight: 'calc(100vh - 180px)',
        }}
      />

      {isTouch && !showMenu && <TouchGamepad onChange={handleTouchInput} />}

      {showMenu && (
        <div
          className="absolute inset-0 flex items-center justify-center overflow-y-auto p-4"
          style={{ backgroundImage: `url(${landingBackground})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
        >
          <div className="bg-black/80 backdrop-blur-xl rounded-3xl p-5 sm:p-8 text-center space-y-4 sm:space-y-6 max-w-lg w-full my-auto">
            {isGameOver && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-red-500">THE GARDEN FELL</h1>
                <p className="text-lg text-white/80">You made it to phase {phase}: {GARDEN_BOSSES[phase - 1]?.name}</p>
                <p className="text-xl sm:text-2xl text-white">Score: {score}</p>
              </>
            )}
            {isVictory && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-lime-400">🌻 GARDEN SAVED! 🌻</h1>
                <p className="text-lg sm:text-xl text-white">The Shovel, the Lizard and the Super Fly are beaten.</p>
                <p className="text-lg sm:text-xl text-white">Final Score: {score}</p>
              </>
            )}
            {!isGameOver && !isVictory && (
              <>
                <h1 className="text-4xl sm:text-5xl font-bold text-white">🌻 GARDEN GUARD 🌻</h1>
                <p className="text-base sm:text-lg text-white/80">Guard the garden through three phases.</p>
                <div className="text-left text-white/75 text-sm space-y-1.5">
                  <p>🪏 <b>Big Dig the Shovel</b> slams one side. Run to the other side and shoot it till it snaps.</p>
                  <p>🦎 <b>Lenny the Lizard</b> watches the flies draw a shape, then his tongue follows it. Stay off the line.</p>
                  <p>🪰 <b>Super Fly</b> drank the fertilizer. It spits three triangles at a time in random directions.</p>
                </div>
                {isTouch ? (
                  <div className="text-left text-white/60 text-xs space-y-0.5">
                    <p>◀ ▶ move, 🟢 jump (tap twice to double jump), 💥 shoot</p>
                  </div>
                ) : (
                  <div className="text-left text-white/60 text-xs space-y-0.5">
                    <p>Arrows or A/D to move, Space or Up to jump (twice for a double jump), X, Z or J to shoot</p>
                  </div>
                )}
              </>
            )}
            <div className="flex gap-4 justify-center flex-wrap">
              <button
                onClick={isGameOver || isVictory ? handleRestart : handleStart}
                disabled={!isReady}
                className="px-6 sm:px-8 py-3 sm:py-4 bg-green-600 hover:bg-green-500 disabled:bg-gray-600 text-white font-bold rounded-xl text-lg sm:text-xl transition-colors"
              >
                {!isReady ? 'Loading...' : isGameOver || isVictory ? 'Try Again' : 'START'}
              </button>
              <button
                onClick={handleGoBack}
                className="px-6 sm:px-8 py-3 sm:py-4 bg-gray-600 hover:bg-gray-500 text-white font-bold rounded-xl text-lg sm:text-xl transition-colors"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      )}

      {!showMenu && (
        <div className="absolute top-2 right-2 sm:top-4 sm:right-4 flex gap-1.5 sm:gap-2 z-40">
          {onChangeCharacter && (
            <button onClick={() => { engineRef.current?.stop(); onChangeCharacter(); }} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Change Character">🎮</button>
          )}
          {onChangeMode && (
            <button onClick={() => { engineRef.current?.stop(); onChangeMode(); }} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Change Mode">🎯</button>
          )}
          <button onClick={handleRestart} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Restart">🔄</button>
          <button onClick={handleGoBack} className="bg-card/80 backdrop-blur-sm rounded-xl px-3 sm:px-4 py-2 hover:bg-card transition-colors text-lg" title="Back">🏠</button>
        </div>
      )}
    </div>
  );
};
