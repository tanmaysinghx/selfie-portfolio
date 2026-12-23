export interface Game {
  name: string;
  /** Speech bubble shown when the icon is hovered or focused. */
  invite: string;
  href: string;
  /** Size of the pixel art, for the SVG viewBox. */
  size: [width: number, height: number];
  body: string;
  /** Drawn in the background colour on top of the body. The eye blinks. */
  eye?: string;
  detail?: string;
  /** Two leg positions; the icon runs through them while hovered. */
  frames: [string, string];
}

/** Every game here gets a floating icon. To add one: give it a route, then an entry below. */
export const GAMES: Game[] = [
  {
    name: 'Dino run',
    invite: 'Wanna run?',
    href: '/play',
    size: [46, 48],
    body: 'M18 0h26v20H30v7H22v11H10v-4H6v-6H2V16h4v8h6v-6h6zM26 26h10v8h-4v-4h-6z',
    eye: 'M35 5h4v4h-4z',
    detail: 'M32 14h12v2H32z',
    frames: ['M10 34h7v14H8v-4h2zM22 34h6v6h5v4H22z', 'M10 34h7v8h-8v-4h1zM22 34h6v10h5v4H22z']
  }
];
