export const BUBBLENOTE_FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2318181b'/%3E%3Cpath d='M9 11.5C9 10.12 10.12 9 11.5 9h9c1.38 0 2.5 1.12 2.5 2.5v6c0 1.38-1.12 2.5-2.5 2.5H15l-4 3.5V20h.5C10.12 20 9 18.88 9 17.5v-6z' fill='%23fafafa'/%3E%3Ccircle cx='14' cy='14.5' r='1.2' fill='%2318181b'/%3E%3Ccircle cx='18' cy='14.5' r='1.2' fill='%2318181b'/%3E%3C/svg%3E";

export function getLogoSvg(size = 20, className = 'bn-logo') {
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="currentColor" fill-opacity="0.95"/>
    <path d="M9.2 11.4c0-1.33 1.07-2.4 2.4-2.4h8.8c1.33 0 2.4 1.07 2.4 2.4v6.2c0 1.33-1.07 2.4-2.4 2.4h-5.1l-3.9 3.3V20h-.2c-1.33 0-2.4-1.07-2.4-2.4v-6.2z" fill="var(--logo-inner, #ffffff)"/>
    <circle cx="13.8" cy="14.5" r="1.15" fill="currentColor"/>
    <circle cx="18.2" cy="14.5" r="1.15" fill="currentColor"/>
  </svg>`;
}
