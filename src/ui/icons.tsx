import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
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

export const MenuIcon = () => (
  <Icon>
    <path d="M4 9h16M4 15h16" />
  </Icon>
);

export const NewIcon = () => (
  <Icon>
    <path d="M12 5H7a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-5" />
    <path d="m10 14 1-4 8-8 3 3-8 8z" />
  </Icon>
);

export const BackIcon = () => (
  <Icon>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Icon>
);

export const ProjectIcon = () => (
  <Icon>
    <path d="M3.5 8a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
  </Icon>
);

/** Dos interruptores, como están: a la derecha y llenos, encendidos; a la izquierda y tenues, apagados. */
export const SendingIcon = ({ memory, files }: { memory: boolean; files: boolean }) => (
  <Icon>
    {[memory, files].map((on, index) => (
      <g key={index} transform={`translate(0 ${index * 9})`} opacity={on ? 1 : 0.45}>
        <rect x="4" y="4" width="16" height="7" rx="3.5" />
        <circle cx={on ? 16.5 : 7.5} cy="7.5" r="1.4" fill={on ? 'currentColor' : 'none'} />
      </g>
    ))}
  </Icon>
);

export const CompareIcon = () => (
  <Icon>
    <rect x="3.5" y="5" width="7" height="14" rx="2" />
    <rect x="13.5" y="5" width="7" height="14" rx="2" />
  </Icon>
);

export const SendIcon = () => (
  <Icon>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Icon>
);

export const StopIcon = () => (
  <Icon>
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="M7 7l10 10M17 7 7 17" />
  </Icon>
);
