// Daisy (ourdaisy.com) owns club paperwork: the activation packet and RPOs.
// Gatsby never re-implements those flows; it links out to the matching page.
export const DAISY_ORIGIN = "https://ourdaisy.com";

/** Daisy's club activation page: packet checklist + PDF summary. */
export const DAISY_CLUB_PACKET_URL = `${DAISY_ORIGIN}/renew`;

/** Daisy's RPO wizard. `club` prefills it (slug, account number or name). */
export function daisyRpoUrl(club?: string): string {
  const name = club?.trim();
  return name ? `${DAISY_ORIGIN}/rpo?club=${encodeURIComponent(name)}` : `${DAISY_ORIGIN}/rpo`;
}
