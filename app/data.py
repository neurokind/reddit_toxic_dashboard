from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

import pandas as pd

_env_parquet = (os.environ.get("REDDIT_PARQUET_PATH") or "").strip()
if _env_parquet:
    DATA_PATH = Path(_env_parquet).expanduser().resolve()
else:
    DATA_PATH = (Path(__file__).resolve().parent.parent / "reddit_context_predictions.parquet").resolve()

SORTABLE_COLUMNS = [
    "fullname",
    "type",
    "subreddit_prefixed",
    "ner_primary_entity",
    "absa_pred_label",
    "absa_pred_three",
    "bert_toxic_prob",
    "xgb_toxic_prob",
    "created_sort",
]


@lru_cache(maxsize=1)
def get_df() -> pd.DataFrame:
    if not DATA_PATH.is_file():
        raise FileNotFoundError(f"Parquet not found: {DATA_PATH}")
    df = pd.read_parquet(DATA_PATH)
    # Stable ordering for pagination when values tie
    df = df.reset_index(drop=True)
    df["_row_id"] = df.index.astype("int64")
    # created_sort: use fullname suffix as proxy if no timestamp column
    if "created_utc" in df.columns:
        df["created_sort"] = pd.to_numeric(df["created_utc"], errors="coerce").fillna(0)
    else:
        df["created_sort"] = 0
    df["ner_primary_entity"] = df["ner_primary_entity"].fillna("").astype(str)
    return df


def records_page(
    *,
    page: int,
    page_size: int,
    sort_by: str,
    sort_desc: bool,
    q: str,
    subreddit: str,
    ner_entity: str,
    record_type: str,
    toxic_only: bool | None,
    absa_label: str,
    min_xgb: float | None,
    max_xgb: float | None,
) -> tuple[list[dict], int]:
    df = get_df().copy()
    if q:
        mask = df["context_text"].str.contains(q, case=False, na=False, regex=False)
        df = df[mask]
    if ner_entity.strip():
        ne = ner_entity.strip()
        mask = df["ner_primary_entity"].str.contains(ne, case=False, na=False, regex=False)
        df = df[mask]
    if subreddit:
        sub = subreddit.strip().lower()
        if not sub.startswith("r/"):
            sub = "r/" + sub.lstrip("/")
        df = df[df["subreddit_prefixed"].str.lower() == sub.lower()]
    if record_type and record_type in ("comment", "submission"):
        df = df[df["type"] == record_type]
    if toxic_only is True:
        df = df[df["xgb_pred_binary"] == 1]
    elif toxic_only is False:
        df = df[df["xgb_pred_binary"] == 0]
    if absa_label and absa_label.lower() != "all":
        df = df[df["absa_pred_label"].str.lower() == absa_label.lower()]
    if min_xgb is not None:
        df = df[df["xgb_toxic_prob"] >= min_xgb]
    if max_xgb is not None:
        df = df[df["xgb_toxic_prob"] <= max_xgb]

    col = sort_by if sort_by in SORTABLE_COLUMNS else "fullname"
    ascending = not sort_desc
    df = df.sort_values(by=[col, "_row_id"], ascending=[ascending, True], kind="mergesort")
    total = int(len(df))
    start = max(0, (page - 1) * page_size)
    chunk = df.iloc[start : start + page_size]
    out = []
    for _, row in chunk.iterrows():
        out.append(row_to_api(row))
    return out, total


def row_to_api(row: pd.Series) -> dict:
    def num(v):
        if v is None or (isinstance(v, float) and pd.isna(v)):
            return None
        if hasattr(v, "item"):
            try:
                return v.item()
            except Exception:
                pass
        return v

    return {
        "fullname": str(row.get("fullname", "") or ""),
        "type": str(row.get("type", "") or ""),
        "subreddit_prefixed": str(row.get("subreddit_prefixed", "") or ""),
        "context_text": str(row.get("context_text", "") or ""),
        "ner_primary_entity": str(row.get("ner_primary_entity", "") or ""),
        "absa_aspect": str(row.get("absa_aspect", "") or ""),
        "absa_pred_label": str(row.get("absa_pred_label", "") or ""),
        "absa_pred_three": str(row.get("absa_pred_three", "") or ""),
        "bert_toxic_prob": num(row.get("bert_toxic_prob")),
        "bert_pred_binary": int(row["bert_pred_binary"]) if pd.notna(row.get("bert_pred_binary")) else None,
        "xgb_toxic_prob": num(row.get("xgb_toxic_prob")),
        "xgb_pred_binary": int(row["xgb_pred_binary"]) if pd.notna(row.get("xgb_pred_binary")) else None,
        "is_toxic": bool(row["is_toxic"]) if pd.notna(row.get("is_toxic")) else None,
        "has_positive": bool(row["has_positive"]) if pd.notna(row.get("has_positive")) else None,
    }


def entity_stats(name: str) -> dict | None:
    name = (name or "").strip()
    if not name:
        return None
    df = get_df()
    # Case-insensitive exact match on trimmed entity string
    norm = df["ner_primary_entity"].str.strip().str.lower()
    sub = df[norm == name.lower()]
    if sub.empty:
        return None
    n = len(sub)
    pos = int((sub["absa_pred_label"].str.lower() == "positive").sum())
    neg = int((sub["absa_pred_label"].str.lower() == "negative").sum())
    neu = int((sub["absa_pred_label"].str.lower() == "neutral").sum())
    xgb_mean = float(sub["xgb_toxic_prob"].mean())
    xgb_toxic_rows = int((sub["xgb_pred_binary"] == 1).sum())
    by_sub = (
        sub.groupby("subreddit_prefixed", dropna=False)
        .size()
        .sort_values(ascending=False)
        .head(15)
    )
    subreddit_counts = [{"subreddit": str(k), "count": int(v)} for k, v in by_sub.items()]
    return {
        "query": name,
        "matched_entity_display": str(sub["ner_primary_entity"].iloc[0]),
        "mentions": n,
        "absa_positive": pos,
        "absa_negative": neg,
        "absa_neutral": neu,
        "share_positive": round(pos / n, 4) if n else 0,
        "share_negative": round(neg / n, 4) if n else 0,
        "share_neutral": round(neu / n, 4) if n else 0,
        "xgb_toxic_prob_mean": round(xgb_mean, 6),
        "xgb_predicted_toxic_count": xgb_toxic_rows,
        "share_xgb_toxic": round(xgb_toxic_rows / n, 4) if n else 0,
        "top_subreddits": subreddit_counts,
    }


def top_entities_by_sentiment(*, sentiment: str, limit: int, min_mentions: int) -> list[dict]:
    """sentiment: 'positive' or 'negative' — rank NER entities by share of that ABSA label."""
    df = get_df()
    e = df["ner_primary_entity"].str.strip()
    df = df[e != ""].copy()
    if df.empty:
        return []
    label_col = df["absa_pred_label"].str.lower()
    if sentiment == "positive":
        mask = label_col == "positive"
        metric_name = "positive_count"
    else:
        mask = label_col == "negative"
        metric_name = "negative_count"
    tagged = df[mask]
    counts = tagged.groupby("ner_primary_entity", dropna=False).size()
    totals = df.groupby("ner_primary_entity", dropna=False).size()
    rows = []
    for ent, c in counts.items():
        tot = int(totals.get(ent, 0))
        if tot < min_mentions:
            continue
        rows.append(
            {
                "entity": str(ent),
                "total_mentions": tot,
                metric_name: int(c),
                "share": round(float(c) / tot, 4) if tot else 0.0,
            }
        )
    rows.sort(
        key=lambda x: (x["share"], x[metric_name], x["total_mentions"]),
        reverse=True,
    )
    cap = max(0, min(int(limit), 100))
    return rows[:cap]


def top_entities_by_xgb_toxicity(*, limit: int, min_mentions: int) -> list[dict]:
    """Rank NER entities by share of XGB binary toxic predictions (and ties by counts)."""
    df = get_df()
    e = df["ner_primary_entity"].str.strip()
    df = df[e != ""].copy()
    if df.empty:
        return []
    rows = []
    for ent, g in df.groupby("ner_primary_entity", dropna=False):
        tot = int(len(g))
        if tot < min_mentions:
            continue
        toxic = int((g["xgb_pred_binary"] == 1).sum())
        mean_prob = float(g["xgb_toxic_prob"].mean()) if "xgb_toxic_prob" in g.columns else 0.0
        share = toxic / tot if tot else 0.0
        rows.append(
            {
                "entity": str(ent),
                "total_mentions": tot,
                "xgb_toxic_count": toxic,
                "share_xgb_toxic": round(share, 4),
                "xgb_toxic_prob_mean": round(mean_prob, 4),
            }
        )
    rows.sort(
        key=lambda x: (x["share_xgb_toxic"], x["xgb_toxic_count"], x["total_mentions"]),
        reverse=True,
    )
    cap = max(0, min(int(limit), 100))
    return rows[:cap]
