export function validateShiftDetails(details: string | undefined): void {
  if (details !== undefined && (typeof details !== "string" || details.length > 500)) {
    throw new Error("Shift details must be 500 characters or fewer.");
  }
}
