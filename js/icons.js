// Zombie_Apocalypse — a small set of line icons (24×24, drawn with the current text colour) for the HUD and menus.
const P = {
  heart: '<path d="M12 20s-7.2-4.5-9.2-8.7C1.3 8.2 3.1 4.8 6.5 4.6c2-.1 3.5 1 4.5 2.5 1-1.5 2.5-2.6 4.5-2.5 3.4.2 5.2 3.6 3.7 6.7C17.2 15.5 12 20 12 20z"/>',
  stamina: '<path d="M3 8h10.5a3 3 0 1 0-3-3"/><path d="M3 12h15.5a3 3 0 1 1-3 3"/><path d="M3 16h7"/>',
  food: '<path d="M7 3v18"/><path d="M4.5 3v5a2.5 2.5 0 0 0 5 0V3"/><path d="M16.5 21V3c-2.4 1.6-3.2 4.4-3.2 7.5h3.2"/>',
  water: '<path d="M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/><path d="M9 14.5a3 3 0 0 0 3 3"/>',
  bio: '<circle cx="12" cy="12" r="1.6"/><path d="M12 10.4V8.2M10.6 12.8l-1.9 1.1M13.4 12.8l1.9 1.1"/><circle cx="12" cy="6.2" r="3.2"/><circle cx="6.9" cy="15" r="3.2"/><circle cx="17.1" cy="15" r="3.2"/>',
  blood: '<path d="M12 3s5 6 5 10a5 5 0 0 1-10 0c0-4 5-10 5-10z"/><path d="M17 17.5c1.2.6 2 1.6 2 3"/>',
  torch: '<path d="M3 9.5h9l4-2.5v10l-4-2.5H3z"/><path d="M18.5 9l2.5-1.2M18.5 12H21M18.5 15l2.5 1.2"/>',
  bottle: '<path d="M10 2.5h4V6l2 3v11.5a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3z"/><path d="M8 13h8"/>',
  flame: '<path d="M12 21.5c3.9 0 6.5-2.9 6.5-6.6 0-4.6-4.3-6.6-3.6-11.4-2.8 1.8-3.9 4-3.9 6-1-1-1.8-2-1.9-3.7C7.3 7.8 5.5 10.6 5.5 15c0 3.7 2.6 6.5 6.5 6.5z"/>',
  cross: '<path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z"/>',
  medkit: '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M8.5 7V4.5h7V7M12 10.5v6M9 13.5h6"/>',
  pills: '<rect x="2.6" y="9.2" width="18.8" height="6.6" rx="3.3" transform="rotate(-40 12 12.5)"/><path d="M9.3 10.1l4.9 5"/>',
  syringe: '<path d="M18 2.5l3.5 3.5M19.8 4.2l-9 9M14.5 7.2l2.3 2.3M10.8 10.9l-5.8 5.8v2.8h2.8l5.8-5.8M7 13l4 4"/>',
  can: '<ellipse cx="12" cy="5" rx="6" ry="2"/><path d="M6 5v14c0 1.1 2.7 2 6 2s6-.9 6-2V5M6 10.5c0 1.1 2.7 2 6 2s6-.9 6-2"/>',
  chips: '<path d="M6.5 3h11l-1 3 1 3-1 3 1 3-1 3 1 3h-11l1-3-1-3 1-3-1-3 1-3z"/><path d="M10 10.5h4"/>',
  bar: '<rect x="3.5" y="8.5" width="17" height="7" rx="1"/><path d="M8 8.5v7M12.5 8.5v7M17 8.5v7"/>',
  apple: '<path d="M12 7.5c-3-2-7.2-1-7.2 4 0 5 4 10.3 7.2 9.3 3.2 1 7.2-4.3 7.2-9.3 0-5-4.2-6-7.2-4z"/><path d="M12 7.5c0-2.2 1-4 3.2-4.5"/>',
  box: '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 11.5h6M9 15h3"/>',
  juice: '<path d="M7 7.5h10V21H7z"/><path d="M12.5 7.5l2-5.5h3"/><path d="M9.5 12h5"/>',
  soda: '<path d="M7.5 4.5h9l-.6 2V19l.6 1.5h-9l.6-1.5V6.5z"/><path d="M8 10h8M8 14h8"/>',
  ammo: '<path d="M6 21V10.5l2.5-6.5 2.5 6.5V21z"/><path d="M13 21V10.5l2.5-6.5 2.5 6.5V21z"/><path d="M6 15h5M13 15h5"/>',
  battery: '<rect x="2.5" y="7.5" width="16" height="9" rx="1"/><path d="M18.5 10.2h2.5v3.6h-2.5M6.5 10.5v3M9.5 10.5v3M12.5 10.5v3"/>',
  keys: '<circle cx="7.5" cy="12" r="4"/><path d="M11.5 12H22v3M18 12v3M7.5 12h.01"/>',
  gas: '<path d="M5 6.5h9.5l4.5 4.5V21H5z"/><path d="M14.5 6.5V3h-5M9 12l5.5 5.5M14.5 12L9 17.5"/>',
  knife: '<path d="M3.5 20.5l7.6-7.6"/><path d="M11 13l9-9.5c1.2 3.2.2 7.4-4 10.2L13 15z"/>',
  bat: '<path d="M4 20.5l1.5 1.5"/><path d="M5 21L17 9c1.6-1.6 3-3.6 3.5-4.6.3-.6-.3-1.2-.9-.9-1 .5-3 1.9-4.6 3.5L3 19"/>',
  crowbar: '<path d="M4.5 21.5L17.2 5.2"/><path d="M17.2 5.2c.8-1.6 2.6-2.5 4.2-1.7M3.5 20l2.5-.5"/>',
  machete: '<path d="M3.5 20.5l3.3-3.3"/><path d="M6.8 17.2L19.5 4.5c1.3 2.4.4 5.6-3 8.7l-6.2 5.4z"/>',
  katana: '<path d="M3 21l3.2-3.2"/><path d="M5 17.2l1.8 1.8"/><path d="M6.6 17.4C11 13.6 16.4 8.6 21 3c-1.4 3.2-6.4 9.6-13.2 15.6"/>',   // [armor]
  longsword: '<path d="M3.2 20.8l2.6-2.6"/><circle cx="2.9" cy="21.1" r=".9"/><path d="M4 15.4l4.6 4.6"/><path d="M6.3 17.7L19.5 4.5 21 3l-1.5 1.5L20.1 6.2 8.3 19.7"/>',
  sabre: '<path d="M5.2 18.8C9.6 15 14.6 10 20.5 3.5c-1.2 3.6-6.4 10-12.8 15.6"/><path d="M5.2 18.8l-1.7 1.7M7.7 19.1c-1.2 2-3.4 2.4-4.6 1.3-.8-.8-.4-2.4 1.3-3.6"/>',
  vest: '<path d="M8 3l-4 3.2V20h6.5l1.5-1.5 1.5 1.5H20V6.2L16 3l-1.6 3.4L12 7.6 9.6 6.4z"/><path d="M12 7.6v10.9M4 12h5M15 12h5"/>',
  helmet: '<path d="M3.5 16.5a8.5 8.5 0 0 1 17 0v2H11l-1.5-3.5H3.5z"/><path d="M20.5 13.5h-7.2a2.2 2.2 0 0 0 0 4.4h7.2"/>',
  pads: '<path d="M9 2.5v6M15 2.5v6"/><path d="M7.5 8.5h9l-.7 7h-7.6z"/><path d="M9 15.5V21.5M15 15.5V21.5M7.8 11.5h8.4"/>',
  armor: '<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path d="M12 6.5v11M8 10.5h8"/>',
  axe: '<path d="M4.5 21.5L15.5 9"/><path d="M12.5 4.2l7.3 7.3-2 2c-3.3-.9-5.6-3.2-6.6-6.5z"/>',
  pistol: '<path d="M2.5 8h16v4.2h-6.2l-1 2.3H9.2l-1 4.5H4.4l1.2-6.8H2.5z"/><path d="M10 12.2v1.6"/>',
  shotgun: '<path d="M1.5 10h16.5l4-1.2v3.2H10.5l-2.2 4.5H5l1.4-4.5H1.5z"/><path d="M12 12v2.2h4"/>',
  rifle: '<path d="M1.5 11.5h14.5l6.5-1.2v2.2H13l-3.2 3.5H6.2l2-3.5H1.5z"/><path d="M8.5 8h5.5v3.5"/>',
  fist: '<path d="M7 11V7.2a1.6 1.6 0 0 1 3.2 0V10M10.2 10V6.2a1.6 1.6 0 0 1 3.2 0V10M13.4 10V7.2a1.6 1.6 0 0 1 3.2 0V11"/><path d="M16.6 11V9.5a1.6 1.6 0 0 1 3.2 0v3.8c0 4.4-2.6 8.2-7.4 8.2-4.6 0-6.4-3-6.4-6v-2.6a1.6 1.6 0 0 1 3.2 0"/>',
  skull: '<path d="M12 3a8 8 0 0 0-8 8c0 3 1.5 4.6 3 5.6V20.5h10v-3.9c1.5-1 3-2.6 3-5.6a8 8 0 0 0-8-8z"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><path d="M10.5 20.5v-2.2M13.5 20.5v-2.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  moon: '<path d="M20 14.6A8 8 0 1 1 9.4 4a6.5 6.5 0 0 0 10.6 10.6z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  note: '<path d="M6 2.5h9l4 4v15H6z"/><path d="M14.5 2.5v4.5H19M9 12h7M9 15.5h7"/>',
  zombie: '<path d="M12 2.8a6.2 6.2 0 0 0-6.2 6.2c0 2.4 1.3 4 2.6 4.8v2.7h7.2v-2.7c1.3-.8 2.6-2.4 2.6-4.8A6.2 6.2 0 0 0 12 2.8z"/><path d="M9.6 9.8l1.2.8M14.4 9.8l-1.2.8M8.4 16.5L6 21.5M15.6 16.5L18 21.5M12 16.5v5"/>',
  speed: '<path d="M4.5 16.5a8 8 0 1 1 15 0"/><path d="M12 14.5l4.5-5"/><circle cx="12" cy="15" r="1.3"/>',
  dmg: '<path d="M13.5 2.5L5 13.5h6l-1.5 8 8.5-11h-6z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  bag: '<path d="M6 8h12l1 13H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2M9 12h6"/>',
  backpack: '<path d="M7 7.5a5 5 0 0 1 10 0V20a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20z"/><path d="M10 4.2V3h4v1.2M9 13h6v5H9zM7 11h10"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10.5 5h3M11 18.5h2"/>',
  zip: '<path d="M12 2v20M9.5 4h2.5M12 7h2.5M9.5 10h2.5M12 13h2.5"/><rect x="9" y="15" width="6" height="6" rx="1"/>',
  heli: '<path d="M3 5.5h18M12 5.5v3"/><path d="M5.5 11.5c0-1.7 1.6-3 3.5-3h5.5c2.5 0 4.5 1.8 4.5 4.2v.3c0 1.1-.9 2-2 2H9c-1.9 0-3.5-1.5-3.5-3.5z"/><path d="M5.5 12H2.5M2.5 10.5v3M9.5 15v3M15 15v3M7.5 18h10"/>',
  person: '<circle cx="12" cy="6" r="3"/><path d="M6.5 21v-5.5a5.5 5.5 0 0 1 11 0V21"/>',
  // [zLux] money: a coin with a Z, a banknote, a wallet, a shop front; and the light / keycard items
  coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6.6" stroke-dasharray="1.2 1.6"/><path d="M9.2 9h5.6l-5.6 6h5.6"/>',
  bill: '<rect x="2" y="6" width="20" height="12" rx="1.2"/><circle cx="12" cy="12" r="2.6"/><path d="M5 9h1.6l-1.6 2.6h1.6M17 9.4v2.4h1.6"/>',
  wallet: '<path d="M4 7.5h14.5a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 18.5V6.5A1.5 1.5 0 0 1 5.5 5H16v2.5"/><path d="M15 12h5v3.5h-5a1.75 1.75 0 0 1 0-3.5z"/>',
  shop: '<path d="M3.5 9.5L5 4h14l1.5 5.5"/><path d="M3.5 9.5a2.1 2.1 0 0 0 4.2 0 2.1 2.1 0 0 0 4.3 0 2.1 2.1 0 0 0 4.2 0 2.1 2.1 0 0 0 4.3 0"/><path d="M5 11.5V20h14v-8.5M10 20v-5h4v5"/>',
  lantern: '<path d="M9 3.5h6M10 3.5V6M14 3.5V6"/><rect x="7" y="6" width="10" height="13" rx="2"/><path d="M7 21h10M12 10v5"/><circle cx="12" cy="12.5" r="1.6"/>',
  card: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M3 10h18M6.5 14.5h4"/>',
  bread: '<path d="M4 13c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5v4.5H4z"/><path d="M8.5 9.5l1 2.5M12 8.8l.6 2.7M15.5 9.5l-.6 2.5"/>',
  // [ach] achievement tiers: DEADLY sword, RANGE arrow (easy/medium) or gun (hard+), MEDIUM-HARD zombie, VERY HARD big zombie, APOCALYPSE the horde of 7
  sword: '<path d="M20.5 3.5V7L9.6 17.9l-3.5-3.5L17 3.5z"/><path d="M4.6 12.9l6.5 6.5M7.9 16.1L4 20"/><circle cx="3.4" cy="20.6" r="1"/>',
  arrow: '<path d="M4.5 19.5L18.5 5.5"/><path d="M19.8 4.2l-6.3 1.6 4.7 4.7z"/><path d="M4.5 19.5v-4M4.5 19.5h4M7 17v-3.6M7 17h3.6"/>',
  gun: '<path d="M2.5 7.5h17v4.4h-6.4l-1 2.4H9.3l-1.1 5.2H4.3l1.3-7.6H2.5z"/><path d="M19.5 7.5V6M10.2 11.9v1.6M4.5 9.7h12"/>',
  zwalk: '<circle cx="10.5" cy="4.6" r="2.4"/><path d="M10.8 7.2l.6 7.3"/><path d="M11 9l6.2.6M11.2 11l5.6 1.6"/><path d="M11.4 14.5L8.5 21.5M11.4 14.5l3.4 3 .3 4"/><path d="M9.4 4.3h.01M11.6 4.3h.01"/>',
  zbig: '<circle cx="12" cy="4.4" r="2.2"/><path d="M5.6 10.2c1.6-2.4 4-3.3 6.4-3.3s4.8.9 6.4 3.3l.9 6.8H4.7z"/><path d="M5.8 10.5L2 14.5M18.2 10.5l3.8 4"/><path d="M8.6 17l-1 4.8M15.4 17l1 4.8M10 21.8h-4M14 21.8h4"/><path d="M9.5 11.5l1.4.7M14.5 11.5l-1.4.7"/>',
  horde: '<g stroke-width="1.35"><circle cx="4" cy="5" r="1.7"/><circle cx="9.3" cy="4.2" r="1.7"/><circle cx="14.7" cy="4.2" r="1.7"/><circle cx="20" cy="5" r="1.7"/><path d="M1.4 10.6c.4-1.9 1.4-2.8 2.6-2.8M22.6 10.6c-.4-1.9-1.4-2.8-2.6-2.8M7 9.2c.4-1.6 1.2-2.3 2.3-2.3M17 9.2c-.4-1.6-1.2-2.3-2.3-2.3"/><circle cx="6.2" cy="11.6" r="2.3"/><circle cx="12" cy="10.6" r="2.4"/><circle cx="17.8" cy="11.6" r="2.3"/><path d="M2 21.5v-2.6c0-2.6 1.8-4.2 4.2-4.2s4.2 1.6 4.2 4.2v2.6M13.6 21.5v-2.6c0-2.6 1.8-4.2 4.2-4.2s4.2 1.6 4.2 4.2v2.6"/><path d="M8.2 21.5v-3.8c0-2.4 1.6-4 3.8-4s3.8 1.6 3.8 4v3.8"/><path d="M10.4 15.6l-3.4-1M13.6 15.6l3.4-1"/></g>',
  // [design] menu icons: dice (random), mic, bell, people (multiplayer), play, book (manual), chart (stats), trophy, gear, exit, chevron, lock, refresh
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.3" cy="8.3" r="1.1" fill="currentColor"/><circle cx="15.7" cy="15.7" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="15.7" cy="8.3" r="1.1" fill="currentColor"/><circle cx="8.3" cy="15.7" r="1.1" fill="currentColor"/>',
  mic: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/><path d="M5.5 11.2a6.5 6.5 0 0 0 13 0M12 17.7v3.5M8.5 21.2h7"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.8 2H4.2z"/><path d="M10 20.8a2.2 2.2 0 0 0 4 0"/><path d="M12 3v2"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.5-3.9 2.9-6 6-6s5.5 2.1 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.8 14.3c.4-.2.8-.3 1.2-.3 2.4 0 4.1 1.7 4.5 4.8"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  book: '<path d="M12 6.5C10.3 5 7.8 4.3 3.5 4.5v14c4.3-.2 6.8.5 8.5 2 1.7-1.5 4.2-2.2 8.5-2v-14c-4.3-.2-6.8.5-8.5 2z"/><path d="M12 6.5v14"/>',
  chart: '<path d="M3.5 20.5h17"/><rect x="5" y="12" width="3.2" height="6" rx=".6"/><rect x="10.4" y="7.5" width="3.2" height="10.5" rx=".6"/><rect x="15.8" y="3.5" width="3.2" height="14.5" rx=".6"/>',
  trophy: '<path d="M7.5 3.5h9v6a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.2c0 3 1.3 4.6 3.6 4.9M16.5 5.5h3.3c0 3-1.3 4.6-3.6 4.9M12 14v3.5M8 20.5h8l-.8-3H8.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8l1.6 2.4 2.8-.7.7 2.8 2.4 1.6-1.3 2.6 1.3 2.6-2.4 1.6-.7 2.8-2.8-.7L12 21.2l-1.6-2.4-2.8.7-.7-2.8-2.4-1.6L5.8 12 4.5 9.4l2.4-1.6.7-2.8 2.8.7z"/>',
  exit: '<path d="M14 4.5H5.5v15H14"/><path d="M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.6"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.5H15"/>',
};
export const ICON_P = P;   // [content] weapons.js adds the crossbow, bow, flare gun and firecracker icons
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.box}</svg>`;
}
// [ach] a big achievement badge: a hex medal in the tier colour with the line icon inside. locked = greyed out
export function badge(name, col = '#c62a1e', cls = '', locked = false) {
  const c = locked ? '#5d5850' : col;
  return `<svg class="badge ${cls}" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3.5l24.7 14.2v28.6L32 60.5 7.3 46.3V17.7z" fill="${locked ? 'rgba(30,28,26,.85)' : 'rgba(12,10,9,.92)'}" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/>`
    + `<path d="M32 9.5l19.5 11.2v22.6L32 54.5 12.5 43.3V20.7z" fill="${c}" fill-opacity="${locked ? 0.06 : 0.16}" stroke="${c}" stroke-opacity=".45" stroke-width="1.2" stroke-linejoin="round"/>`
    + `<g transform="translate(15.2 15.2) scale(1.4)" fill="none" stroke="${locked ? '#77726a' : '#f3ede2'}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.box}</g></svg>`;
}
// which icon goes with each item / weapon
export const ITEM_ICON = {
  beans: 'can', soup: 'can', chips: 'chips', bar: 'bar', apple: 'apple', cereal: 'box', water: 'bottle', soda: 'soda', juice: 'juice',
  bandage: 'cross', medkit: 'medkit', pills: 'pills', antibiotics: 'syringe', ammo9: 'ammo', shells: 'ammo', rifleAmmo: 'ammo',
  battery: 'battery', bottle: 'bottle', molotov: 'flame', keys: 'keys', gascan: 'gas',
  knife: 'knife', bat: 'bat', zlux: 'coin', flashlight: 'torch', lantern: 'lantern', dates: 'apple', bread: 'bread',
  keycardRed: 'card', keycardBlue: 'card', keycardGreen: 'card', keycardGold: 'card', sewerKey: 'keys', crowbar: 'crowbar', machete: 'machete', axe: 'axe', pistol: 'pistol', shotgun: 'shotgun', sniper: 'rifle', fists: 'fist',
  katana: 'katana', longsword: 'longsword', sabre: 'sabre', vestPadded: 'vest', vestStab: 'vest', armorRiot: 'armor', plateCarrier: 'armor', helmetMoto: 'helmet', helmetRiot: 'helmet', pads: 'pads',   // [armor]
};
