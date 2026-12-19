import { Link } from "react-router-dom";
import { Gamepad2 } from "lucide-react";
import type { Order } from "../types";
import { useApp } from "../context/AppContext";
import GameLogo from "./GameLogo";
import StatusBadge from "./StatusBadge";
import { Ic } from "./Icons";

interface OrderCardProps {
  order: Order;
}

/**
 * Корти фармоиш дар столхат: иконкаи бозӣ + #рақами фармоиш + номи маҳсулот
 * + Player ID + ники инсонкунонда + сана + нархи + бейҷи статус.
 * Бо `touch-manipulation` воҷиби ltap minimo Android.
 */
export default function OrderCard({ order }: OrderCardProps) {
  const { t, lang } = useApp();
  const date = new Date(order.created_at).toLocaleDateString(lang);
  const nickname = order.player_nickname || "—";

  return (
    <Link
      to={`/order/${order.id}`}
      data-snow="panel"
      className="group touch-manipulation flex min-h-[88px] items-center gap-3 rounded-2xl card p-3.5 transition hover:border-brand-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
    >
      <div
        aria-hidden
        className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-slate-200 dark:ring-white/10"
      >
        <GameLogo game={{ name: order.game_name ?? "", image_url: order.image_url }} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-extrabold">
            #{order.id} — {order.game_name || "..."}
          </span>
          <StatusBadge status={order.status} />
        </div>
        <div className="mt-0.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
          {order.product_name}
          {order.player_id ? ` · ID: ${order.player_id}` : ""}
          {nickname ? ` · ${nickname}` : ""}
          {date ? ` · ${date}` : ""}
        </div>
      </div>
      <div className="ml-auto hidden shrink-0 text-right md:block">
        <div className="text-sm font-black tabular-nums">
          {Number(order.amount_tjs).toLocaleString("tj-TJ")} {t("currency")}
        </div>
      </div>
      <Ic icon={Gamepad2} className="hidden text-slate-300 dark:text-slate-600 md:block" />
    </Link>
  );
}
