/**
 * Oda etiketi: duvara yapıştırılmış kâğıt bant üstüne el yazısı, oda numarası ve odanın simgesi.
 * 3D ve 2D atölyede ortak kullanılır.
 */
import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { shortRoomName, type Department } from "./types";

const ICON: Record<string, string> = {
  council: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M4.9 4.9l1.4 1.4M19.1 4.9l-1.4 1.4"/>',
  writers: '<path d="M12 2l5 7-5 13-5-13z"/><path d="M12 9v5"/><circle cx="12" cy="9" r="1.2"/>',
  visuals: '<rect x="3" y="9" width="18" height="12" rx="1"/><path d="M3 9l2.5-5 16 2.5L21 9"/><path d="M8.5 4.6L7 9M14 5.4L12.5 9"/>',
  magazine: '<path d="M4 4h13v16H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v10a2 2 0 0 1-2 2"/><path d="M7 8h7M7 11h7M7 14h5"/>',
  audio_post: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  production: '<rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M9 4V2.5h6V4"/><path d="M8.5 11l2 2 4-4M8.5 17h7"/>',
  service: '<path d="M14.5 5.5a4 4 0 0 0-5.3 5.3L3 17l4 4 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.8-.6-.6-2.8z"/>',
};
/** Yeni (kullanıcının eklediği) odalar için genel simge: kalem ve fırça */
const FALLBACK = '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>';

const SHORT: Record<string, string> = {
  council: "Yaratıcı Konsey",
  writers: "Senaryo & Edebiyat",
  visuals: "Görsel Sanat & Sinema",
  magazine: "Kültür Dergisi",
  audio_post: "Müzik & Ses",
  production: "Yapım & Planlama",
  service: "Teknik Servis",
};

// Her oda biraz farklı açıyla yapıştırılmış gibi dursun (kararlı: id'den)
function tilt(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.9;
}

export function RoomTag({ dept, upper, lit, size = "md", className = "", style }: { dept: Department; upper?: boolean; lit?: boolean; size?: "sm" | "md"; className?: string; style?: CSSProperties }) {
  const num = dept.name.match(/^(\d+)\. Oda/u)?.[1];
  const t = useTranslations("rooms");
  const label = SHORT[dept.id] ? t(dept.id) : shortRoomName(dept.name);
  const sm = size === "sm";
  return (
    <div
      title={dept.name}
      className={`inline-block transition-[filter,transform] duration-500 ${lit ? "scale-110" : ""} ${className}`}
      style={{
        transform: `rotate(${tilt(dept.id)}deg)`,
        filter: lit ? "drop-shadow(0 0 3px #f2c27a) drop-shadow(0 0 14px #f2c27a)" : "drop-shadow(0 3px 4px rgb(0 0 0 / .5))",
        ...style,
      }}
    >
    <div
      className={`room-tag inline-flex items-center whitespace-nowrap text-[#2a2420] ${sm ? "gap-1 py-px pl-1.5 pr-2.5" : "gap-1.5 py-0.5 pl-2 pr-3"}`}
    >
      <span
        className={`flex shrink-0 items-center justify-center rounded-full border-[1.6px] border-[#a8432c] font-hand font-bold leading-none text-[#a8432c] ${sm ? "size-[17px] text-[12px]" : "size-[21px] text-[15px]"}`}
      >
        {upper ? "★" : (num ?? "•")}
      </span>
      <svg
        width={sm ? 14 : 17}
        height={sm ? 14 : 17}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#a8432c"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        dangerouslySetInnerHTML={{ __html: ICON[dept.id] ?? FALLBACK }}
      />
      <span className={`font-hand font-semibold leading-[1.1] ${sm ? "text-[17px]" : "text-[21px]"}`}>{label}</span>
    </div>
    </div>
  );
}
