/**
 * Shared Tailwind utility recipes for The Campus Chronicle.
 *
 * Each constant is a plain list of Tailwind v4 utility classes that map to the
 * theme tokens in `app/globals.css` (newsprint, ink, stamp, shadows, `desk:`
 * breakpoint). No custom CSS classes live here: DevTools shows the real
 * utilities on every element. Single-use styling stays inline in the JSX.
 */

/* --------------------------------------------------------------------------
   Sheet, desk and page chrome
   -------------------------------------------------------------------------- */

// Keyboard skip link: parked above the top edge until focused.
export const SKIP_LINK =
  "absolute top-2 left-2 z-[100] -translate-y-[200%] border-2 border-newsprint bg-ink px-4 py-[0.65rem] font-bold text-newsprint no-underline focus:translate-y-0";

// Outer frame: full-bleed with no side or top/bottom margins.
export const DESK_FRAME =
  "mx-auto flex w-full max-w-[84rem] flex-1 items-stretch justify-center gap-3 px-2 sm:gap-5 sm:px-4";

// Full-width app frame without the editorial desk gutters.
export const APP_FRAME = "flex w-full flex-1 items-stretch justify-center";

// Newsprint sheet: contained newspaper column, flanked by printed side rails.
export const SHEET =
  "flex min-h-dvh w-full max-w-5xl min-w-0 flex-1 flex-col border-x border-ink/30 bg-newsprint text-ink";

// App pages use the full available width without printed side borders.
export const APP_SHEET =
  "flex min-h-dvh w-full min-w-0 flex-1 flex-col bg-newsprint text-ink";

// Flex column between the sheet's header and footer.
export const SHEET_CONTENT = "flex min-w-0 flex-1 flex-col";

// One spin-in per route as the sheet lands; skipped for reduced motion.
export const SHEET_PAGE =
  "min-w-0 flex-1 animate-sheet-in motion-reduce:animate-none";

// Page body padding: 1.5/1/2.5rem -> 2/2/3rem (sm) -> 2.25/2/3.25rem (lg).
export const PAGE_PAD =
  "px-4 pt-6 pb-10 sm:px-8 sm:pt-8 sm:pb-12 lg:px-8 lg:pt-9 lg:pb-13";

// Double rule: 6px tall, 3px ink rule on top and 1px ink rule below.
export const RULE_DOUBLE = "h-1.5 border-t-[3px] border-b border-ink";

// Venue map wrapper. `map-frame` is only a styling hook for the MapLibre
// control overrides in globals.css; layout and colours are utilities.
export const MAP_FRAME =
  "map-frame relative h-[300px] w-full overflow-hidden border-2 border-ink bg-newsprint-dim font-body sm:h-[360px]";

/* --------------------------------------------------------------------------
   Small labels and links
   -------------------------------------------------------------------------- */

// Uppercase metadata label in faded ink (0.68rem, bold, tracked).
export const FACT_LABEL =
  "font-body text-[0.68rem]/[1.3] font-bold tracking-[0.14em] text-faded uppercase";

// Newspaper underlined link: 1px underline that thickens to stamp red on hover.
export const LINK_UNDERLINE =
  "underline decoration-1 underline-offset-3 hover:decoration-2 hover:decoration-stamp";

/* --------------------------------------------------------------------------
   Buttons
   -------------------------------------------------------------------------- */

export type ButtonVariant = "primary" | "outline" | "danger" | "dangerSolid";
export type ButtonSize = "md" | "sm";

const BUTTON_BASE =
  "inline-flex cursor-pointer items-center justify-center border-2 text-center font-bold tracking-[0.01em] no-underline transition-[background-color,color,border-color,transform,box-shadow] duration-[140ms] ease-[ease] disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55";

const BUTTON_SIZES: Record<ButtonSize, string> = {
  // Default: 44px tall, 1.05rem/0.55rem padding, 1rem type on a 1.2 line.
  md: "min-h-11 gap-2 px-[1.05rem] py-[0.55rem] text-base/[1.2]",
  // .btn-sm: same 44px touch target, tighter padding and 0.9rem type.
  sm: "min-h-11 gap-2 px-[0.8rem] py-[0.4rem] text-[0.9rem]/[1.2]",
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  // Stamp red with a hard ink shadow that presses in on :active.
  primary:
    "border-ink bg-stamp text-newsprint shadow-primary hover:border-ink hover:bg-ink hover:text-newsprint active:translate-x-0.5 active:translate-y-0.5 active:shadow-primary-active",
  // Transparent with ink border; fills ink on hover.
  outline:
    "border-ink bg-transparent text-ink hover:bg-ink hover:text-newsprint active:translate-x-px active:translate-y-px",
  // Outlined destructive action in stamp red.
  danger:
    "border-stamp bg-transparent text-stamp hover:border-stamp hover:bg-stamp hover:text-newsprint active:translate-x-px active:translate-y-px",
  // Solid stamp-red confirmation; shares the 2px hard shadow with reaction chips.
  dangerSolid:
    "border-stamp bg-stamp text-newsprint shadow-chip hover:border-ink hover:bg-ink hover:text-newsprint active:translate-x-px active:translate-y-px",
};

/**
 * Button / link-button recipe. `block` adds w-full; disabled and
 * aria-disabled="true" dim to 55% and show a not-allowed cursor.
 */
export function buttonClass(
  variant: ButtonVariant,
  { size = "md", block = false }: { size?: ButtonSize; block?: boolean } = {},
): string {
  return [
    BUTTON_BASE,
    BUTTON_SIZES[size],
    BUTTON_VARIANTS[variant],
    block ? "w-full" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/* --------------------------------------------------------------------------
   Forms
   -------------------------------------------------------------------------- */

// Field label: bold body serif sitting 0.35rem above its control.
export const FIELD_LABEL =
  "mb-[0.35rem] block font-body text-[0.98rem]/[1.3] font-bold text-ink";

// Shared control chrome: ink border, newsprint fill, faded placeholder,
// stamp-red focus ring (2px offset) and stamp-red invalid border.
const FIELD_CONTROL =
  "block w-full border-2 border-ink bg-newsprint px-3 py-[0.65rem] text-base/[1.45] text-ink placeholder:text-faded placeholder:opacity-[0.85] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stamp aria-invalid:border-stamp";

// Single-line input, 2.9rem tall.
export const FIELD_INPUT = `${FIELD_CONTROL} min-h-[2.9rem] appearance-none`;

// Textarea: same chrome, 8rem minimum height and vertical-only resize.
export const FIELD_TEXTAREA = `${FIELD_CONTROL} min-h-32 resize-y appearance-none`;

// Select: same chrome, native dropdown arrow kept for clarity.
export const FIELD_SELECT = `${FIELD_CONTROL} min-h-[2.9rem] pr-2`;

// Helper text under a field (faded, 0.88rem).
export const FIELD_HINT = "mt-[0.35rem] text-[0.88rem]/[1.45] text-faded";

// Validation error under a field (stamp red, bold 0.9rem).
export const FIELD_ERROR = "mt-[0.35rem] text-[0.9rem]/[1.4] font-bold text-stamp";

// Bordered fieldset grouping related fields; dims when the fieldset is disabled.
export const FORM_SECTION =
  "m-0 min-w-0 border-2 border-ink px-4 pt-[1.15rem] pb-[1.25rem] disabled:opacity-60";

// Legend sitting in the fieldset border (Playfair 1.15rem extrabold).
export const FORM_LEGEND =
  "-ml-[0.2rem] px-[0.45rem] font-headline text-[1.15rem]/[1.2] font-extrabold";

// Numbered square badge for ordered instructions.
export const STEP_NUMBER =
  "inline-flex size-[1.9rem] flex-none items-center justify-center border-2 border-ink font-headline text-[0.95rem]/[1] font-extrabold";

/* --------------------------------------------------------------------------
   Reactions
   -------------------------------------------------------------------------- */

// Chip skeleton: ink border, 44px touch target, 120ms colour transition.
const REACTION_CHIP_BASE =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-[0.35rem] border-2 px-[0.7rem] py-[0.35rem] font-bold leading-none transition-[background-color,color,border-color] duration-[120ms] ease-[ease]";

/**
 * Interactive reaction chip (a <button>). Active chips turn stamp red with a
 * hard ink shadow; hovering flips either state to ink. While a request is in
 * flight the buttons are disabled by the caller, which dims them to 50% (the
 * old busy modifier) and disables hover.
 */
export function reactionChipClass({
  active = false,
}: { active?: boolean } = {}): string {
  const tone = active
    ? "border-stamp bg-stamp text-newsprint shadow-chip enabled:hover:border-ink"
    : "border-ink bg-newsprint text-ink";
  return `${REACTION_CHIP_BASE} ${tone} enabled:hover:bg-ink enabled:hover:text-newsprint disabled:cursor-not-allowed disabled:opacity-50`;
}

// Read-only reaction chip (a <span> shown to signed-out readers): 90% opacity,
// default cursor, and the same ink hover flip as interactive chips.
export const REACTION_CHIP_STATIC = `${REACTION_CHIP_BASE} cursor-default border-ink bg-newsprint text-ink opacity-90 hover:bg-ink hover:text-newsprint`;

// Emoji glyph inside a reaction chip.
export const REACTION_EMOJI =
  "font-[Apple_Color_Emoji,Segoe_UI_Emoji,Noto_Color_Emoji,sans-serif] text-[1.05rem]/[1]";

// Tabular count inside a reaction chip.
export const REACTION_COUNT = "text-[0.92rem] tabular-nums";

// "+ React" button that opens the compact palette.
export const REACTION_ADD =
  "inline-flex min-h-11 items-center justify-center border-2 border-faded bg-transparent px-[0.8rem] py-[0.35rem] text-[0.88rem]/[1] font-bold text-faded transition-[background-color,color,border-color] duration-[120ms] ease-[ease] hover:border-ink hover:bg-ink hover:text-newsprint";
