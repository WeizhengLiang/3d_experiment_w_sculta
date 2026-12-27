import { useLayoutEffect, useRef } from 'preact/hooks';
import type { UIStrings } from '../i18n';

function gamepadConfirmPressed() {
  try {
    // Button 0 is the lower face button: A, or Cross.
    return navigator.getGamepads().some(pad => pad?.buttons[0]?.pressed);
  } catch {
    // Browsers withhold gamepads from insecure pages and from frames without permission.
    return false;
  }
}

function useGamepadConfirm(active: boolean, confirm: () => void) {
  // Read the button before Begin takes focus, so a press from then on counts. A button that is
  // already down must come up first.
  useLayoutEffect(() => {
    if (!active) return;
    let down = gamepadConfirmPressed();
    let frame = requestAnimationFrame(function poll() {
      frame = requestAnimationFrame(poll);
      const pressed = gamepadConfirmPressed();
      if (pressed && !down) confirm();
      down = pressed;
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
}

/** What to watch in the coming storm. Begin appears when the scene is ready. */
export function CaseIntro({ ui, intro, ready, begin }: { ui: UIStrings; intro: string; ready: boolean; begin: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // Click the button, so that every input makes the same sound and takes the same path.
  useGamepadConfirm(ready, () => button.current?.click());
  function ignoreRepeat(event: KeyboardEvent) {
    // The key that opened the case can still be down when Begin takes focus.
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  }
  return <>
    {intro && <p id="salt-intro">{intro}</p>}
    {ready ? <div class="salt-menu">
      <button ref={button} class="salt-primary" data-action="begin" aria-describedby="salt-intro"
        onClick={begin} onKeyDown={ignoreRepeat}>{ui.begin}</button>
    </div> : <p role="status">{ui.sceneLoading}</p>}
  </>;
}
