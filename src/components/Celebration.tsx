import React, { useEffect, useRef, useState } from 'react';
import WinCard from './WinCard';
import { useToast } from '../core/context/ToastContext';
import { readGamificationEnabled } from '../core/hooks/useGamification';

type Props = React.ComponentProps<typeof WinCard> & {
  /** Said in a passing message instead of the full-screen card when Gamification is off. */
  quiet: string;
};

/**
 * The full-screen celebration, only while Gamification is on: the switch promises a distraction-free app when off,
 * and the card took over the screen regardless. The person still hears that the work was counted.
 */
export default function Celebration({ quiet, ...card }: Props) {
  const [show, setShow] = useState(false);
  const { success } = useToast();
  const latest = useRef({ quiet, onClose: card.onClose, success });
  latest.current = { quiet, onClose: card.onClose, success };

  useEffect(() => {
    let gone = false;
    readGamificationEnabled().then((on) => {
      if (gone) return;
      if (on) {
        setShow(true);
        return;
      }
      latest.current.success(latest.current.quiet);
      latest.current.onClose();
    });
    return () => {
      gone = true;
    };
  }, []);

  return show ? <WinCard {...card} /> : null;
}
