/** One list in the owner's panel. Same shape as in supabase/functions/_shared/groups.ts. */
export interface GroupStats {
  id: number;
  name: string;
  createdAt: string;
  /** The owner's own list. */
  home: boolean;
  members: string[];
  games: number;
  cinema: number;
  /** Uploaded covers. */
  covers: number;
  stars: number;
  lastActivity: string | null;
}

export function summarize(groups: readonly GroupStats[]) {
  const sum = (f: (g: GroupStats) => number) => groups.reduce((n, g) => n + f(g), 0);
  return {
    groups: groups.filter((g) => g.members.length > 1).length,
    waiting: groups.filter((g) => g.members.length === 1).length,
    records: sum((g) => g.games + g.cinema),
    covers: sum((g) => g.covers),
  };
}
