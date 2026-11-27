// Small stroke icon set, 24×24, drawn for this portal.
const paths: Record<string, string> = {
  power: "M12 3v8 M6.3 6.8a8 8 0 1 0 11.4 0",
  snow: "M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9 4l3 2 3-2 M9 20l3-2 3 2",
  home: "M3 11 12 3l9 8 M5 9.5V20h5v-6h4v6h5V9.5",
  sun: "M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  flame: "M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8a7 7 0 0 0 7 7Z",
  wifi: "M2 8.5a15 15 0 0 1 20 0 M5 12a10.5 10.5 0 0 1 14 0 M8.5 15.5a5.5 5.5 0 0 1 7 0 M12 19h.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18 M12 11v5 M12 7.5h.01",
  chevron: "M9 5l7 7-7 7",
  back: "M15 5l-7 7 7 7",
  check: "M4 12.5l5 5L20 6.5",
  dishes: "M4 4h16v16H4z M4 8h16 M8 6h.01 M12 14a3 3 0 1 0 0-.01",
  washer: "M5 3h14v18H5z M5 7h14 M12 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M8 5h.01",
  bike: "M5.5 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M18.5 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7 M5.5 14.5 9 8h6l3.5 6.5 M9 8l3.5 6.5h-7 M14 5h2.5",
  recycle: "M7 19H4.5l3.8-6.5 M17 19h2.5l-3.8-6.5 M9.5 5.5 12 3l2.5 4.5 M8 19h8 M8.3 12.5 6 10.5 M15.7 12.5l2.3-2 M10 7l-2.5 4 M14 7l2.5 4",
  key: "M8 15a4 4 0 1 0 0-.01 M11 12.5 20 4 M17 7l2 2 M15 9l2 2",
  alert: "M12 3 2 20h20Z M12 9v5 M12 17h.01",
};

export function Icon({ name, size = 24 }: { name?: string; size?: number }) {
  const d = paths[name ?? ""] ?? paths.info;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {d.split(" M").map((seg, i) => <path key={i} d={i === 0 ? seg : `M${seg}`} />)}
    </svg>
  );
}
