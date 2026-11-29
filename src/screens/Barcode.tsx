import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { getSettings, type NewFood } from '../data';
import { useNav } from '../nav';
import { lookupBarcode } from '../lib/foodApi';
import type { Food } from '../types';
import { Icon, Screen, Spinner } from '../ui';

type Status = 'starting' | 'scanning' | 'looking' | 'notfound' | 'error';

function cameraMessage(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === 'NotAllowedError') return 'Camera access was denied. Allow camera access for this app in iPhone Settings, or type the barcode below.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found. Type the barcode number below.';
  if (!window.isSecureContext) return 'The camera only works when the app is opened over https. Type the barcode below.';
  return "Couldn't start the camera. Type the barcode number below.";
}

export function BarcodeScreen({ onFound, onMissing }: { onFound: (food: NewFood | Food) => void; onMissing: (code: string) => void }) {
  const nav = useNav();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');
  const [missingCode, setMissingCode] = useState('');
  const stopRef = useRef<() => void>(() => {});

  async function lookup(raw: string) {
    const code = raw.replace(/\D/g, '');
    if (code.length < 6) return;
    stopRef.current();
    setStatus('looking');
    try {
      const local = await db.foods.where('barcode').equals(code).first();
      if (local) return onFound(local);
      const { usdaKey } = await getSettings();
      const food = await lookupBarcode(code, usdaKey);
      if (food) return onFound(food);
      setMissingCode(code);
      setStatus('notfound');
    } catch (e) {
      setMessage((e as Error).message);
      setStatus('error');
    }
  }

  useEffect(() => {
    let stopped = false;
    let controls: { stop: () => void } | undefined;
    stopRef.current = () => {
      stopped = true;
      controls?.stop();
    };
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
        const hints = new Map();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
        if (stopped || !videoRef.current) return;
        controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          videoRef.current,
          (result) => {
            if (result && !stopped) {
              navigator.vibrate?.(40);
              lookup(result.getText());
            }
          },
        );
        if (stopped) controls.stop();
        else setStatus('scanning');
      } catch (e) {
        if (!stopped) {
          setMessage(cameraMessage(e));
          setStatus('error');
        }
      }
    })();
    return () => stopRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen back title="Scan barcode">
      {status !== 'notfound' && (
        <div className="scanner" style={status === 'error' ? { display: 'none' } : undefined}>
          <video ref={videoRef} playsInline muted autoPlay />
          {status === 'scanning' && <div className="frame" />}
          {(status === 'starting' || status === 'looking') && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff' }}>
              <Spinner /> {status === 'looking' ? 'Looking up…' : 'Starting camera…'}
            </div>
          )}
        </div>
      )}
      {status === 'scanning' && <p className="hint center">Hold the barcode inside the frame.</p>}
      {status === 'error' && <div className="banner warn">{message}</div>}
      {status === 'notfound' && (
        <div className="card center">
          <div style={{ fontWeight: 600, fontSize: 17, marginBottom: 6 }}>Not in the databases</div>
          <div className="ink-2 small" style={{ marginBottom: 14 }}>
            Barcode {missingCode} isn't in Open Food Facts or USDA. Add it from the nutrition label and it'll scan instantly next time.
          </div>
          <button className="btn block" onClick={() => onMissing(missingCode)}>
            Create food with this barcode
          </button>
        </div>
      )}

      <form
        className="list"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(manual);
        }}
      >
        <label className="field">
          <span className="muted" style={{ display: 'inline-flex' }}>
            <Icon name="barcode" size={18} />
          </span>
          <input className="wide" inputMode="numeric" placeholder="Or type the barcode number" value={manual} onChange={(e) => setManual(e.target.value)} />
          <button className="btn sm" type="submit" disabled={manual.replace(/\D/g, '').length < 6 || status === 'looking'}>
            Look up
          </button>
        </label>
      </form>
      {status === 'notfound' && (
        <button className="btn secondary block" onClick={() => nav.pop()}>
          Back to search
        </button>
      )}
    </Screen>
  );
}
