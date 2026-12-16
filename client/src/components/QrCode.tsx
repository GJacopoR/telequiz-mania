import { useMemo } from 'react';
import QRCode from 'qrcode';

export function QrCode({ value, className = '' }: { value: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
    let path = '';
    modules.data.forEach((dark, i) => {
      if (dark) path += `M${i % modules.size} ${Math.floor(i / modules.size)}h1v1h-1z`;
    });
    return { size: modules.size, path };
  }, [value]);

  // Four modules of white margin, as scanners expect.
  return (
    <svg
      role="img"
      aria-label="Codice QR per entrare nella stanza"
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      shapeRendering="crispEdges"
      className={`pop rounded-2xl bg-white ${className}`}
    >
      <path d={path} fill="#1b0f3b" />
    </svg>
  );
}
