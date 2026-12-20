import React, { useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { VolunteerPhoto } from './VolunteerPhoto';

function VerificationQrSvg({
  value,
  className = '',
}: {
  value: string;
  className?: string;
}) {
  const { size, pathD } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const cmds: string[] = [];
    for (let y = 0; y < count; y += 1) {
      for (let x = 0; x < count; x += 1) {
        if (data[y * count + x]) {
          cmds.push(`M${x},${y}h1v1h-1z`);
        }
      }
    }
    return { size: count, pathD: cmds.join('') };
  }, [value]);

  return (
    <svg
      viewBox={`-1 -1 ${size + 2} ${size + 2}`}
      className={className}
      fill="currentColor"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Scannable volunteer ID verification QR code"
    >
      <path d={pathD} />
    </svg>
  );
}

export interface VolunteerCardData {
  name: string;
  role: string;
  id: string;
  chapter: string;
  joined: string;
  photo?: string;
  timeline: { date: string; label: string }[];
}

export function VolunteerIdCard3D({
  volunteer,
  className = '',
}: {
  volunteer: VolunteerCardData;
  className?: string;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [flipped, setFlipped] = useState(false);
  const [hovered, setHovered] = useState(false);

  const initials = (volunteer.name || '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/verify?id=${encodeURIComponent(volunteer.id)}`
      : `/verify?id=${encodeURIComponent(volunteer.id)}`;

  return (
    <div
      className={className}
      style={{ perspective: '1200px' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setTilt({ x: 0, y: 0 });
        setHovered(false);
      }}
      onMouseMove={(e) => {
        if (flipped) return;
        const rect = cardRef.current?.getBoundingClientRect();
        if (!rect) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        setTilt({ x: -ny * 12, y: nx * 16 });
      }}
    >
      <div
        ref={cardRef}
        role="button"
        tabIndex={0}
        aria-label="Flip the digital volunteer ID card"
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
        className="relative mx-auto w-full max-w-[290px] cursor-pointer select-none outline-none transition-transform duration-200 ease-out focus-visible:ring-4 focus-visible:ring-gold/40"
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateX(${tilt.x}deg) rotateY(${
            flipped ? 180 + tilt.y : tilt.y
          }deg) scale(${hovered ? 1.02 : 1})`,
        }}
      >
        {/* Front Face */}
        <div className="backface-hidden relative aspect-[5/7] w-full overflow-hidden rounded-[20px] bg-[linear-gradient(135deg,#7A1C24_0%,#5E1319_55%,#3F0C11_100%)] p-[1.5px] shadow-[0_36px_70px_-32px_rgba(94,19,25,0.85)]">
          <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[19px] border border-gold/30">
            {/* Top ~70% Profile Photo Only */}
            <div className="relative h-[70%] w-full shrink-0 overflow-hidden bg-[#3F0C11]">
              <VolunteerPhoto
                src={volunteer.photo}
                alt={volunteer.name}
                className="h-full w-full object-cover"
                fallback={
                  <div className="grid h-full w-full place-items-center font-heading text-4xl font-extrabold text-gold/70">
                    {initials || 'HH'}
                  </div>
                }
              />
              <span className="absolute right-3 top-3 rounded-full border border-gold/50 bg-black/25 px-2 py-0.5 text-[7.5px] font-bold uppercase tracking-[0.16em] text-gold backdrop-blur">
                Volunteer
              </span>
            </div>

            {/* Bottom ~30% Name, Post/Role, City, ID, and Helping Hands Foundation branding */}
            <div className="relative flex h-[30%] w-full flex-col justify-between bg-[linear-gradient(180deg,rgba(0,0,0,0.18)_0%,rgba(0,0,0,0.42)_100%)] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-heading text-[15px] font-extrabold leading-tight text-white">
                  {volunteer.name}
                </p>
                <p className="mt-0.5 truncate text-[8.5px] font-bold uppercase tracking-[0.14em] text-gold">
                  {volunteer.role}
                </p>
                <p className="mt-1 truncate text-[8.5px] uppercase tracking-[0.12em] text-white/50">
                  {volunteer.chapter}
                </p>
                <p className="mt-1 truncate font-mono text-[9px] font-semibold tracking-[0.06em] text-gold">
                  ID · {volunteer.id}
                </p>
              </div>
              <div>
                <span className="block h-px w-full bg-gold/25" />
                <p className="mt-2 truncate font-heading text-[8px] font-bold uppercase tracking-[0.18em] text-gold/90">
                  Helping Hands Foundation
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Back Face */}
        <div
          className="backface-hidden absolute inset-0 overflow-hidden rounded-[20px] bg-[linear-gradient(150deg,#5E1319_0%,#7A1C24_60%,#4A0F14_100%)] p-[1.5px] shadow-[0_36px_70px_-32px_rgba(94,19,25,0.85)]"
          style={{ transform: 'rotateY(180deg)' }}
        >
          <div className="relative flex h-full w-full flex-col justify-between rounded-[19px] border border-gold/30 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <p className="font-heading text-[8px] font-bold uppercase tracking-[0.22em] text-gold">
                Service record
              </p>
              <p className="font-mono text-[8.5px] text-white/45">Since {volunteer.joined}</p>
            </div>

            <ul className="mt-4 space-y-1">
              {volunteer.timeline.map((item) => (
                <li
                  key={item.date + item.label}
                  className="flex items-center gap-2 text-[8px] text-white/60"
                >
                  <span className="h-1 w-1 shrink-0 rounded-full bg-gold" />
                  <span className="w-11 shrink-0 font-mono text-[7.5px] text-gold/80">
                    {item.date}
                  </span>
                  <span className="truncate">{item.label}</span>
                </li>
              ))}
            </ul>

            <div className="mt-2 flex items-end justify-between gap-3 border-t border-white/10 pt-2">
              <div>
                <p className="font-mono text-[8px] text-white/50">ID · {volunteer.id}</p>
                <p className="mt-1 text-[7px] uppercase tracking-[0.16em] text-white/35">
                  Scan QR to verify status
                </p>
              </div>
              <div className="shrink-0 rounded-md bg-white p-1">
                <VerificationQrSvg value={verifyUrl} className="h-12 w-12 text-black" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
