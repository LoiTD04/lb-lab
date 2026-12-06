"""Quản lý các phiên tương tác đang mở và trạng thái gần nhất (cho Dashboard)."""
import itertools
import threading
import time
from dataclasses import asdict

from app.session.session import Session, SessionConfig

MAX_SESSIONS = 8


class TooManySessions(RuntimeError):
    pass


class SessionManager:
    def __init__(self, limit: int = MAX_SESSIONS):
        self.limit = limit
        self._sessions: dict[int, Session] = {}
        self._ids = itertools.count(1)
        self._lock = threading.Lock()
        self.latest: dict | None = None

    def open(self, cfg: SessionConfig) -> tuple[int, Session]:
        with self._lock:
            if len(self._sessions) >= self.limit:
                raise TooManySessions(f"Đã đủ {self.limit} phiên đang mở, hãy đóng bớt tab mô phỏng")
        s = Session(cfg)  # nạp dữ liệu ngoài khóa
        with self._lock:
            sid = next(self._ids)
            self._sessions[sid] = s
        return sid, s

    def replace(self, sid: int, cfg: SessionConfig) -> Session:
        s = Session(cfg)
        with self._lock:
            self._sessions[sid] = s
        return s

    def close(self, sid: int) -> None:
        with self._lock:
            self._sessions.pop(sid, None)

    @property
    def active(self) -> int:
        return len(self._sessions)

    def publish(self, sid: int, s: Session, snapshot: dict) -> None:
        """Ghi lại trạng thái của phiên vừa cập nhật để trang Tổng quan hiển thị."""
        self.latest = {"session_id": sid, "config": asdict(s.cfg), "group": s.group, "snapshot": snapshot,
                       "updated_at": time.time(), "live": sid in self._sessions}


manager = SessionManager()
