import { useEffect, useRef, useState } from "react";
import { Check, Copy, MoreVertical, PencilLine, Trash2 } from "lucide-react";
import type { GameId } from "../types";
import GameLogo from "./GameLogo";
import { Ic } from "./Icons";
import { useApp } from "../context/AppContext";
import { useToast } from "./ui/micro";
import { copyText } from "../utils/clipboard";

interface GameIdCardProps {
  item: GameId;
  onNicknameChange: (id: number, nickname: string | null) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

/**
 * Корти ID-и бозӣ: IDи бозӣ (баланд) + ники инсонкунонда + номи бозӣ +
 * тугмаи нусха (пурра) + менюи «...» (тағйири ник / ҳазф).
 * Бо 44px touch targets ва трансформатсияҳо дароир.
 */
export default function GameIdCard({
  item,
  onNicknameChange,
  onDelete,
}: GameIdCardProps) {
  const { t } = useApp();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState((item.nickname ?? "").trim());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Баромадани меню ҳангоми ламси бирайоне
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const handleCopy = async () => {
    if (await copyText(item.game_id)) {
      setCopied(true);
      toast(t("copied"), "success");
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const startEdit = () => {
    setMenuOpen(false);
    setDraft((item.nickname ?? "").trim());
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      await onNicknameChange(item.id, draft.trim());
      setEditing(false);
    } catch {
      toast(t("error"), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(item.id);
    } catch {
      toast(t("error"), "error");
    } finally {
      setDeleting(false);
    }
  };

  const askDelete = () => {
    setMenuOpen(false);
    if (window.confirm(t("deleteIdConfirm"))) void handleDelete();
  };

  const nickname = item.nickname || "—";

  return (
    <li className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between touch-manipulation">
      <div className="flex min-w-0 items-start gap-3">
        <div
          aria-hidden
          className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-slate-200 dark:ring-white/10"
        >
          <GameLogo game={{ name: item.game.name, image_url: item.game.image_url }} />
        </div>
        <div className="min-w-0">
          <div className="truncate text-lg font-black tabular-nums">{item.game_id}</div>
          <div className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
            {nickname}
            {item.game.name ? ` · ${item.game.name}` : ""}
          </div>
          {editing && (
            <div className="mt-2 flex items-center gap-2">
              <input
                aria-label={t("editNickname")}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void save();
                  if (e.key === "Escape") setEditing(false);
                }}
                maxLength={64}
                className="input min-h-[44px] flex-1"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void save()}
                className="btn-primary shrink-0"
              >
                {t("save")}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={t("copy")}
          title={t("copy")}
          className="grid h-11 w-11 place-items-center rounded-lg bg-slate-100 text-slate-500 transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 dark:bg-white/10 dark:text-slate-300"
        >
          <Ic icon={copied ? Check : Copy} size="sm" strokeWidth={2} />
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={t("more")}
            className="grid h-11 w-11 place-items-center rounded-lg bg-slate-100 text-slate-500 transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 dark:bg-white/10 dark:text-slate-300"
          >
            <Ic icon={MoreVertical} size="md" strokeWidth={2} />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 z-20 mt-2 flex flex-col rounded-xl border border-slate-200 bg-white/95 py-1 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-950/95"
            >
              <button
                type="button"
                role="menuitem"
                onClick={startEdit}
                className="flex min-h-[40px] items-center gap-2 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200"
              >
                <Ic icon={PencilLine} size="sm" />
                {t("editNickname")}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={askDelete}
                disabled={deleting}
                className="flex min-h-[40px] items-center gap-2 px-4 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-300"
              >
                <Ic icon={Trash2} size="sm" />
                {t("deleteId")}
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
