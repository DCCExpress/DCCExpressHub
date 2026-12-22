type Check = { address: number; block: string; direction: string; error: string | null };

export function precisionCheckSummary<T extends Check>(rows: T[]) {
  const issues = rows.filter(row => row.error);
  const passed = rows.filter(row => !row.error);
  const counts = {
    trains: new Set(rows.map(row => row.address)).size,
    blocks: new Set(rows.map(row => row.block)).size,
    directions: new Set(rows.map(row => row.direction)).size,
  };
  return { issues, passed, counts };
}
