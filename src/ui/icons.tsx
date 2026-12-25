import type { ReactNode } from 'react';

/** Todos con el mismo trazo redondeado, sobre una rejilla de 24. */
function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      className="shrink-0"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const icon = (d: string) =>
  function Drawn() {
    return (
      <Icon>
        <path d={d} />
      </Icon>
    );
  };

export const MenuIcon = icon('M4 7h16M4 12h16M4 17h10');
export const NewIcon = icon(
  'M12 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-5M18.4 3.6a2 2 0 0 1 2.8 2.8L13 14.600l-3.600.8.8-3.600z',
);
export const PlusIcon = icon('M12 5v14M5 12h14');
export const BackIcon = icon('M19 12H5M11 6l-6 6 6 6');
export const CloseIcon = icon('M7 7l10 10M17 7 7 17');
export const SearchIcon = icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4');
export const ProjectIcon = icon(
  'M3.5 8a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
);
export const NewProjectIcon = icon(
  'M3.500 8a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 11v5M9.500 13.500h5',
);
export const InstructionsIcon = icon(
  'M6 3.500h9l4 4V19a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 19V5a1.500 1.500 0 0 1 1-1.500zM8.500 11h7M8.500 14.500h7M8.500 7.500h3',
);
export const MemoryIcon = icon('M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1zM12 7.500v4M10 9.500h4');
export const AppearanceIcon = icon(
  'M12 3.500a8.500 8.500 0 1 0 0 17 2 2 0 0 0 1.500-3.300c-.6-.8 0-2.200 1.200-2.200h2.300a3.500 3.500 0 0 0 3.500-3.500c0-4.400-3.800-8-8.500-8zM7.500 11h.01M10 7.500h.01M14.500 7.500h.01',
);
export const DataIcon = icon(
  'M12 4c4 0 7 1.100 7 2.500S16 9 12 9 5 7.900 5 6.500 8 4 12 4zM5 6.500v11C5 18.900 8 20 12 20s7-1.100 7-2.500v-11M5 12c0 1.400 3 2.500 7 2.500s7-1.100 7-2.500',
);
export const PlugIcon = icon('M9 3v5M15 3v5M6.500 8h11v3a5.500 5.500 0 0 1-11 0zM12 16.500V21');
export const CompareIcon = icon(
  'M12 4v16M8 20h8M5 7h14M5 7l-3 6.500a3 3 0 0 0 6 0zM19 7l-3 6.500a3 3 0 0 0 6 0z',
);
export const PencilIcon = icon('M15.500 4.500a2.100 2.100 0 0 1 3 3L8 18l-4 1 1-4zM13.500 6.500l3 3');
export const TrashIcon = icon(
  'M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12a1.500 1.500 0 0 0 1.500 1.500h6.400a1.500 1.500 0 0 0 1.500-1.500l.8-12M10 11v5.500M14 11v5.500',
);
export const MoveIcon = icon(
  'M3.500 8a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM9 13.500h6M12.500 11l2.500 2.500-2.500 2.500',
);
export const EyeIcon = icon(
  'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
);
export const ThoughtIcon = icon(
  'M12 4l1.800 4.700 4.700 1.800-4.700 1.800L12 17l-1.800-4.700-4.700-1.800 4.700-1.800zM18.500 15.500l.7 1.800 1.800.7-1.800.7-.7 1.800-.7-1.800-1.800-.7 1.800-.7z',
);
export const CopyIcon = icon(
  'M9 9.500a1.500 1.500 0 0 1 1.500-1.500h8a1.500 1.500 0 0 1 1.500 1.500v9a1.500 1.500 0 0 1-1.500 1.500h-8A1.500 1.500 0 0 1 9 18.500zM15 8V5.500A1.500 1.500 0 0 0 13.500 4h-8A1.500 1.500 0 0 0 4 5.500v9A1.500 1.500 0 0 0 5.500 16H9',
);
export const RetryIcon = icon('M19.500 12a7.500 7.500 0 1 1-2.200-5.300L20 9.300M20 4.500v4.800h-4.800');
export const SunIcon = icon(
  'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500V4M12 20v1.500M2.500 12H4M20 12h1.500M5.300 5.300l1 1M17.700 17.700l1 1M18.700 5.300l-1 1M6.300 17.700l-1 1',
);
export const MoonIcon = icon('M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z');
export const MonitorIcon = icon(
  'M4.500 5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 20h6M12 16v4',
);
export const DownloadIcon = icon('M12 4v11M7 11l5 5 5-5M5 20h14');
export const UploadIcon = icon('M12 16V5M7 9l5-5 5 5M5 20h14');
export const SendIcon = icon('M12 19V5M6 11l6-6 6 6');

export const StopIcon = () => (
  <Icon>
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
  </Icon>
);

/** Deslizadores. Con algo apagado, lleva un punto naranja. */
export const SendingIcon = ({ memory, files }: { memory: boolean; files: boolean }) => (
  <Icon size={22}>
    <path d="M4 8h9M19 8h1M4 16h1M11 16h9" />
    <circle cx="16" cy="8" r="2.500" />
    <circle cx="8" cy="16" r="2.500" />
    {(!memory || !files) && <circle cx="20" cy="3.500" r="3" fill="var(--color-accent)" stroke="none" />}
  </Icon>
);
