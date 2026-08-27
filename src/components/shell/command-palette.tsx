"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CornerDownLeft, Search } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { NavItem, Shortcut } from "@/lib/nav";

/**
 * ⌘K palette. Two kinds of row — a page to go to, and a shortcut, which is
 * itself just a deep link (see the note on SHORTCUTS). Nothing here mutates
 * data, so a mistyped fuzzy match costs a back button, never a wrong record.
 *
 * Chords: with the palette open and the box empty, a single letter jumps
 * straight to the shortcut carrying that chord — Mr. Pham's "⌘K V" for
 * "verify who showed up today" is two keystrokes and no reading.
 */
export function CommandPalette({ items, shortcuts }: { items: NavItem[]; shortcuts: Shortcut[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    }
    function onOpen() { setOpen(true); }
    window.addEventListener("keydown", onKey);
    window.addEventListener("asb:open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("asb:open-palette", onOpen);
    };
  }, []);

  return (
    <AnimatePresence>
      {open && <PaletteBody items={items} shortcuts={shortcuts} onClose={() => setOpen(false)} />}
    </AnimatePresence>
  );
}

/**
 * Mounted only while the palette is open, which is what makes "reset the query
 * and the cursor every time it opens" free: a fresh mount is fresh state. The
 * previous version did that reset in an effect keyed on `open`, which meant one
 * wasted render with last session's query still on screen.
 */
function PaletteBody({
  items,
  shortcuts,
  onClose,
}: {
  items: NavItem[];
  shortcuts: Shortcut[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  // The cursor is stored with the query it belongs to, so a new query resets
  // the highlight to the top by derivation rather than by an effect.
  const [cursorState, setCursorState] = useState<{ q: string; i: number }>({ q: "", i: 0 });
  const listRef = useRef<HTMLDivElement>(null);

  type Row =
    | { kind: "page"; key: string; label: string; sub: string; href: string; icon?: string; group: string }
    | { kind: "shortcut"; key: string; label: string; sub: string; href: string; chord?: string; group: string };

  const allRows: Row[] = useMemo(() => {
    const pages: Row[] = items.map((i) => ({
      kind: "page", key: `p:${i.href}`, label: i.label, sub: i.hint ?? "",
      href: i.href, icon: i.icon, group: "Pages",
    }));
    const acts: Row[] = shortcuts.map((s) => ({
      kind: "shortcut", key: `s:${s.id}`, label: s.label, sub: "",
      href: s.href, chord: s.chord, group: s.group,
    }));
    return [...acts, ...pages];
  }, [items, shortcuts]);

  const searchIndex = useMemo(() => {
    const byKey = new Map<string, string[]>();
    for (const i of items) byKey.set(`p:${i.href}`, [i.label, i.hint ?? "", ...(i.keywords ?? [])]);
    for (const s of shortcuts) byKey.set(`s:${s.id}`, [s.label, s.group, ...(s.keywords ?? [])]);
    return byKey;
  }, [items, shortcuts]);

  const rows = useMemo(() => {
    const q = query.trim();
    if (!q) return allRows;
    return allRows
      .map((r) => ({ r, score: bestScore(searchIndex.get(r.key) ?? [r.label], q) }))
      .filter((x) => x.score > 0.3)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.r);
  }, [allRows, query, searchIndex]);

  const cursor = cursorState.q === query ? Math.min(cursorState.i, Math.max(0, rows.length - 1)) : 0;
  const setCursor = (i: number) => setCursorState({ q: query, i });

  function go(href: string) {
    onClose();
    if (href.startsWith("/api/")) window.location.href = href;
    else router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setCursor(Math.min(rows.length - 1, cursor + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCursor(Math.max(0, cursor - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const row = rows[cursor]; if (row) go(row.href); }
    else if (!query && /^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey) {
      const chord = shortcuts.find((s) => s.chord?.toLowerCase() === e.key.toLowerCase());
      if (chord) { e.preventDefault(); go(chord.href); }
    }
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-cursor="true"]')?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  // Which rows start a new group, decided up front. The previous version
  // mutated a `lastGroup` variable while mapping, which is a render-time write
  // and produces the wrong headers whenever React re-runs the map.
  const startsGroup = rows.map((r, i) => i === 0 || rows[i - 1].group !== r.group);

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]">
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={onClose}
            className="absolute inset-0 bg-foreground/20 backdrop-blur-[2px]"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search and shortcuts"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className="relative w-full max-w-lg overflow-hidden rounded-xl bg-popover shadow-md ring-1 ring-foreground/10"
          >
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Jump to a page, or type what you want to do…"
                className="h-11 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              <kbd className="shrink-0 rounded border border-border px-1 font-mono text-[10px] text-muted-foreground">esc</kbd>
            </div>

            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-1.5">
              {rows.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  Nothing matches “{query}”. Try “zero hours”, “new opportunity”, or “paperwork”.
                </p>
              )}
              {rows.map((row, i) => {
                const showGroup = startsGroup[i];
                const Icon = row.kind === "page" && row.icon ? NAV_ICONS[row.icon] : null;
                const selected = i === cursor;
                return (
                  <div key={row.key}>
                    {showGroup && (
                      <p className="px-2.5 pt-3 pb-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        {row.group}
                      </p>
                    )}
                    <button
                      type="button"
                      data-cursor={selected}
                      onMouseMove={() => setCursor(i)}
                      onClick={() => go(row.href)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                        selected ? "bg-foreground/[0.06] text-foreground" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {Icon ? <Icon className="size-4 shrink-0" /> : <span className="size-4 shrink-0" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-foreground">{row.label}</span>
                        {row.sub && <span className="block truncate text-xs text-muted-foreground">{row.sub}</span>}
                      </span>
                      {row.kind === "shortcut" && row.chord && !query && (
                        <kbd className="shrink-0 rounded border border-border px-1 font-mono text-[10px] text-muted-foreground">
                          {row.chord}
                        </kbd>
                      )}
                      {selected && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-3 border-t border-border px-3 py-2 font-mono text-[10px] text-muted-foreground">
              <span>↑↓ move</span>
              <span>↵ open</span>
              {!query && <span>single letter = shortcut</span>}
            </div>
          </motion.div>
    </div>
  );
}
