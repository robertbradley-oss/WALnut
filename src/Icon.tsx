const paths = {
  tree: "M12 8v4M5 16v-4h14v4 M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6z",
  page: "M14 3H5v18h14V8zM14 3v5h5M9 12h6M9 16h6",
  log: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h4",
  database:
    "M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0",
  memory:
    "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  reset: "M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7",
  play: "M6 4l13 8-13 8z",
  pause: "M6 4h3v16H6zM15 4h3v16h-3z",
  previous: "M5 5v14M19 5 9 12l10 7z",
  next: "M19 5v14M5 5l10 7-10 7z",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  close: "m6 6 12 12M6 18 18 6",
  tick: "m4 12 5 5 11-11",
  compare: "M3 4h6v16H3zM15 4h6v16h-6zM12 2v20",
  terminal: "m4 5 7 7-7 7M13 19h7",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  inspect: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10h6M10 7v6",
  camera: "M2 5h14v14H2zM16 10l6-4v12l-6-4",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  checkFile: "M14 3H5v18h14V8zM14 3v5h5M8 14l3 3 5-5",
  fit: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  split: "M12 21v-6c0-6-7-5-7-10m7 10c0-6 7-5 7-10M2 7l3-4 3 4m8 0 3-4 3 4",
  recovery: "M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7M12 8v5l3 1",
  checkpoint: "M4 17v4h16v-4M12 3v13m-6-6 6 6 6-6",
  route:
    "M6 6h10a3 3 0 1 1 0 6H8a3 3 0 0 0 0 6h10M15 15l3 3-3 3M6 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export function Icon({
  name,
  size = 18,
}: {
  name: keyof typeof paths;
  size?: number;
}) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" || name === "pause" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
