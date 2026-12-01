"""Моделии давлатии Дуэл 1v1."""

from __future__ import annotations

from datetime import datetime, timedelta, date
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
    Float,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Duel(Base):
    """Давлатии 1v1 Penalty penalty duel."""

    __tablename__ = "duels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    player_a_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    player_b_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=True
    )
    stake_tjs: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False
    )  # 5/10/50/100/500
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="created"
    )  # created/accepted/active/finished/expired
    invite_code: Mapped[str] = mapped_column(
        String(16), unique=True, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False
    )

    player_a: Mapped["User"] = relationship(
        foreign_keys=[player_a_id], back_populates="duels_as_a"
    )
    player_b: Mapped["User | None"] = relationship(
        foreign_keys=[player_b_id], back_populates="duels_as_b"
    )

    kicks: Mapped[list["DuelKick"]] = relationship(
        back_populates="duel", cascade="all, delete-orphan"
    )

    __table_args__ = (
        UniqueConstraint("player_a_id", "status", "invite_code", name="uq_duel_a_status_code"),
    )

    @property
    def is_active(self) -> bool:
        return self.status in ("created", "accepted", "active")

    @property
    def is_expired(self) -> bool:
        return self.status == "expired" or (self.expires_at and self.expires_at < datetime.utcnow())

    @property
    def opponent_id(self) -> int | None:
        if self.player_a_id is None:
            return None
        return self.player_b_id if self.player_b_id != self.player_a_id else None


class DuelKick(Base):
    """Давр дуэли: Aim + Power shooter, Dive defender, Result."""

    __tablename__ = "duel_kicks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    duel_id: Mapped[int] = mapped_column(
        ForeignKey("duels.id", ondelete="CASCADE"), index=True
    )
    round_num: Mapped[int] = mapped_column(Integer, nullable=False)  # 1..10 or -1 sudden death
    shooter_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    defender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    aim_x: Mapped[float] = mapped_column(Float, nullable=False)  # shooter aim 0..1
    aim_y: Mapped[float] = mapped_column(Float, nullable=False)  # shooter aim 0..1
    power: Mapped[int] = mapped_column(Integer, nullable=False)  # 1..5
    defender_dive: Mapped[float] = mapped_column(Float, nullable=False)  # defender dive zone 0..1
    result: Mapped[str] = mapped_column(String(8), nullable=False)  # goal / save
    decided_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )

    duel: Mapped["Duel"] = relationship(back_populates="kicks")

    __table_args__ = (
        UniqueConstraint("duel_id", "round_num", name="uq_duel_kick_round"),
        # shooter and defender must be the two duel players
        # (enforced in service logic, not DB constraint for SQLite compat)
    )


class DuelStateSnapshot(Base):
    """Текущее состояние дуэли для фронтента."""

    __tablename__ = "duel_state_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    duel_id: Mapped[int] = mapped_column(
        ForeignKey("duels.id", ondelete="CASCADE"), index=True
    )
    round_num: Mapped[int] = mapped_column(Integer, nullable=False)
    # Choices that are waiting or already submitted
    shooter_aim_x: Mapped[float | None] = mapped_column(Float)
    shooter_aim_y: Mapped[float | None] = mapped_column(Float)
    shooter_power: Mapped[int | None] = mapped_column(Integer)
    defender_dive: Mapped[float | None] = mapped_column(Float)
    # Results: 'pending', 'revealed', 'goal', 'save'
    status: Mapped[str] = mapped_column(String, nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )

    duel: Mapped["Duel"] = relationship(back_populates="state_snapshots")

    __table_args__ = (
        UniqueConstraint("duel_id", "round_num", name="uq_duel_state_round"),
    )
