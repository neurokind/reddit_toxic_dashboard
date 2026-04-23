from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import data

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    data.get_df()
    yield


app = FastAPI(title="Reddit context predictions",
              version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health():
    df = data.get_df()
    return {"status": "ok", "rows": int(len(df)), "path": str(data.DATA_PATH)}


@app.get("/api/records")
def api_records(
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    sort_by: str = Query("xgb_toxic_prob"),
    sort_desc: bool = Query(True),
    q: str = Query("", description="Substring search in context_text"),
    ner_entity: str = Query(
        "", description="Substring match in ner_primary_entity"),
    subreddit: str = Query(
        "", description='e.g. "ANormalDayInRussia" or r/ANormalDayInRussia'),
    record_type: str = Query("all", description="all | comment | submission"),
    toxic_filter: str = Query(
        "all",
        description="all | toxic | non_toxic (uses xgboost binary prediction)",
    ),
    absa_label: str = Query(
        "all", description="all | Positive | Neutral | Negative"),
    min_xgb: float | None = Query(None),
    max_xgb: float | None = Query(None),
):
    toxic_only: bool | None
    if toxic_filter == "toxic":
        toxic_only = True
    elif toxic_filter == "non_toxic":
        toxic_only = False
    else:
        toxic_only = None

    rt = record_type if record_type in (
        "all", "comment", "submission") else "all"
    if rt == "all":
        record_type_arg = ""  # handled in data layer as no filter
    else:
        record_type_arg = rt

    items, total = data.records_page(
        page=page,
        page_size=page_size,
        sort_by=sort_by,
        sort_desc=sort_desc,
        q=q.strip(),
        ner_entity=ner_entity.strip(),
        subreddit=subreddit.strip(),
        record_type=record_type_arg if rt != "all" else "",
        toxic_only=toxic_only,
        absa_label=absa_label.strip(),
        min_xgb=min_xgb,
        max_xgb=max_xgb,
    )
    total_pages = max(1, (total + page_size - 1) // page_size)
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@app.get("/api/entity-stats")
def api_entity_stats(name: str = Query(..., min_length=1, description="NER entity name, e.g. Russia")):
    stats = data.entity_stats(name)
    if stats is None:
        raise HTTPException(
            status_code=404,
            detail={
                "message": "Сущность не найдена среди непустых значений ner_primary_entity (проверьте написание).",
                "query": name.strip(),
            },
        )
    return stats


@app.get("/api/top-entities")
def api_top_entities(
    sentiment: str = Query(..., description="positive | negative"),
    limit: int = Query(20, ge=1, le=100),
    min_mentions: int = Query(5, ge=1, le=500),
):
    s = sentiment.lower().strip()
    if s not in ("positive", "negative"):
        raise HTTPException(
            status_code=400, detail="sentiment must be positive or negative")
    return {
        "sentiment": s,
        "limit": limit,
        "items": data.top_entities_by_sentiment(sentiment=s, limit=limit, min_mentions=min_mentions),
    }


@app.get("/api/top-entities-xgb-toxicity")
def api_top_entities_xgb_toxicity(
    limit: int = Query(20, ge=1, le=100),
    min_mentions: int = Query(5, ge=1, le=500),
):
    items = data.top_entities_by_xgb_toxicity(
        limit=limit, min_mentions=min_mentions)
    return {"limit": limit, "items": items}


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def index():
    index_path = STATIC_DIR / "index.html"
    if not index_path.is_file():
        return {"error": "static/index.html missing"}
    return FileResponse(index_path)
