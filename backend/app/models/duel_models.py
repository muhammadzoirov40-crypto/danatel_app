"""Моделии Дуэл 1v1 Penalty (Фаза 1 — backend).

Ҳеҷ муносибат ба `User` бо `back_populates` нест → муносибатҳо яктарафа
ҳастанд ва mapper-ҳо хатогӣ намедиҳанд (манбаи асосии `User.duels_as_a`).
"""
from __future__ import annotations

from datetime import datetime
from app.time import utcnow
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Duel(Base):
    """Дуэли 1v1 Penalty: қабул → эскроу → 10 лагг / sudden death → пардохт."""

    __tablename__ = "duels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    player_a_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    player_b_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    stake_tjs: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    # created / accepted+active / finished / expired
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="created")
    invite_code: Mapped[str] = mapped_column(String(16), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    # ---- финиш + пардохт (ровно 1 раз) ----
    winner_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    payout_paid: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    commission_tjs: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # ---- 30 c: кай бор охирин дар бозӣ буд ----
    player_a_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    player_b_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    kicks: Mapped[list["DuelKick"]] = relationship(
        back_populates="duel", cascade="all, delete-orphan"
    )

    @property
    def is_active(self) -> bool:
        return self.status in ("created", "accepted", "active")

    @property
    def is_expired(self) -> bool:
        return self.status == "expired" or (
            self.expires_at is not None and self.expires_at < utcnow()
        )

    def opponent_id(self, user_id: int) -> int | None:
        if self.player_a_id == user_id:
            return self.player_b_id
        if self.player_b_id == user_id:
            return self.player_a_id
        return None

    def is_participant(self, user_id: int) -> bool:
        return user_id in (self.player_a_id, self.player_b_id)


class DuelKick(Base):
    """Як лагг: тирифтари (aim+power) + дарвозабон (dive) + натиҷаи сервер."""

    __tablename__ = "duel_kicks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    duel_id: Mapped[int] = mapped_column(
        ForeignKey("duels.id", ondelete="CASCADE"), index=True
    )
    # 1..10 оддӣ; 11+ = sudden death
    round_num: Mapped[int] = mapped_column(Integer, nullable=False)
    shooter_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    defender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    aim_x: Mapped[float] = mapped_column(Float, nullable=False)   # 0..1
    aim_y: Mapped[float] = mapped_column(Float, nullable=False)   # 0..1
    power: Mapped[int] = mapped_column(Integer, nullable=False)    # 1..5
    defender_dive_x: Mapped[float] = mapped_column(Float, nullable=False)
    defender_dive_y: Mapped[float] = mapped_column(Float, nullable=False)
    # goal / saved / wide / over / post / bar
    result: Mapped[str] = mapped_column(String(8), nullable=False)
    decided_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    duel: Mapped["Duel"] = relationship(back_populates="kicks")

    __table_args__ = (
        UniqueConstraint("duel_id", "round_num", name="uq_duel_kick_round"),
    )


class DuelStateSnapshot(Base):
    """Пинҳонии интихобҳо: ҳар раунд як сатр, то он ки ҳарду ворид кунанд."""

    __tablename__ = "duel_state_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    duel_id: Mapped[int] = mapped_column(
        ForeignKey("duels.id", ondelete="CASCADE"), index=True
    )
    round_num: Mapped[int] = mapped_column(Integer, nullable=False)
    shooter_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    defender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)

    # интихоби тирифтари (холӣ = ҳанӯз ворид накардааст)
    shooter_aim_x: Mapped[float | None] = mapped_column(Float)
    shooter_aim_y: Mapped[float | None] = mapped_column(Float)
    shooter_power: Mapped[int | None] = mapped_column(Integer)
    shooter_submitted_at: Mapped[datetime | None] = mapped_column(DateTime)
    shooter_idem: Mapped[str | None] = mapped_column(String(64))

    # интихоби дарвозабон (холӣ = ҳанӯз ворид накардаст)
    defender_dive_x: Mapped[float | None] = mapped_column(Float)
    defender_dive_y: Mapped[float | None] = mapped_column(Float)
    defender_submitted_at: Mapped[datetime | None] = mapped_column(DateTime)
    defender_idem: Mapped[str | None] = mapped_column(String(64))

    # pending = мунтазири ҳарду; resolved = ҳал шуд, интихобҳо ошкор
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    sudden_death: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("duel_id", "round_num", name="uq_duel_state_round"),
    )
