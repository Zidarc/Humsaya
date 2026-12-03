"""Cases and conversation logs. Firestore when USE_FIRESTORE=1 (on Cloud Run with the
credits project), otherwise in memory so the app runs locally with no setup."""
import os
from datetime import datetime, timezone


class MemoryStore:
    def __init__(self) -> None:
        self.cases: dict[str, dict] = {}
        self.conversations: list[dict] = []

    def get_case(self, token: str) -> dict | None:
        return self.cases.get(token)

    def put_case(self, case: dict) -> None:
        self.cases[case["token"]] = case

    def add_conversation(self, row: dict) -> None:
        self.conversations.append(row)

    def recent_conversations(self, limit: int = 200) -> list[dict]:
        return sorted(self.conversations, key=lambda r: r["at"], reverse=True)[:limit]


class FirestoreStore:
    def __init__(self) -> None:
        from google.cloud import firestore  # only needed on Cloud Run

        self.db = firestore.Client()

    def get_case(self, token: str) -> dict | None:
        snap = self.db.collection("cases").document(token).get()
        return snap.to_dict() if snap.exists else None

    def put_case(self, case: dict) -> None:
        self.db.collection("cases").document(case["token"]).set(case)

    def add_conversation(self, row: dict) -> None:
        self.db.collection("conversations").document(row["id"]).set(row)

    def recent_conversations(self, limit: int = 200) -> list[dict]:
        q = self.db.collection("conversations").order_by("at", direction="DESCENDING").limit(limit)
        return [d.to_dict() for d in q.stream()]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def make_store():
    return FirestoreStore() if os.getenv("USE_FIRESTORE") == "1" else MemoryStore()
