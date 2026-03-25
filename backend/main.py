"""
EduTrack Pro — FastAPI Backend
Handles Notion API communication with retry logic and rate limiting
"""

import os
import logging
from typing import List, Optional
from datetime import datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from notion_service import NotionService

# Load environment variables
load_dotenv()

# Logging
logging.basicConfig(
    level=logging.INFO,
    format="[EduTrack Backend] %(asctime)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

# ─── App Setup ───

app = FastAPI(
    title="EduTrack Pro Backend",
    description="Handles Notion API sync for EduTrack Pro Chrome Extension",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "chrome-extension://*",   # Chrome extensions
        "http://localhost:*",      # Local development
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# ─── Models ───

class Assessment(BaseModel):
    id: str
    name: str
    type: str = "OTHER"
    course: str = ""
    startDate: Optional[str] = None
    dueDate: Optional[str] = None
    publishStatus: str = ""
    submitStatus: str = ""
    actionLink: str = ""
    source: str = "unknown"
    syncedToNotion: bool = False
    notionPageId: Optional[str] = None
    reminderSet: bool = False
    markedDone: bool = False
    lastUpdated: Optional[str] = None


class SyncRequest(BaseModel):
    assessments: List[Assessment]
    notionApiKey: str
    parentPageId: str


class SyncResponse(BaseModel):
    success: bool
    synced: int = 0
    created: int = 0
    updated: int = 0
    errors: List[str] = Field(default_factory=list)
    message: str = ""


class HealthResponse(BaseModel):
    status: str
    version: str
    timestamp: str


# ─── Routes ───

@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="ok",
        version="2.0.0",
        timestamp=datetime.utcnow().isoformat()
    )


@app.post("/sync", response_model=SyncResponse)
async def sync_to_notion(request: SyncRequest):
    """
    Sync assessments to Notion database.
    Creates database if it doesn't exist.
    Deduplicates entries on sync.
    """
    logger.info(f"Sync request received: {len(request.assessments)} assessments")

    if not request.notionApiKey or not request.parentPageId:
        raise HTTPException(status_code=400, detail="Notion API key and parent page ID required")

    if not request.assessments:
        return SyncResponse(
            success=True,
            synced=0,
            message="No assessments to sync"
        )

    try:
        notion = NotionService(
            api_key=request.notionApiKey,
            parent_page_id=request.parentPageId
        )

        # Step 1: Ensure database exists
        db_id = await notion.ensure_database()
        logger.info(f"Using Notion database: {db_id}")

        # Step 2: Get existing entries for deduplication
        existing = await notion.get_existing_entries(db_id)
        existing_ids = {entry["edutrack_id"] for entry in existing}
        logger.info(f"Found {len(existing_ids)} existing entries in Notion")

        # Step 3: Sync each assessment
        created = 0
        updated = 0
        errors = []

        for assessment in request.assessments:
            try:
                if assessment.id in existing_ids:
                    # Update existing entry
                    existing_entry = next(
                        e for e in existing if e["edutrack_id"] == assessment.id
                    )
                    await notion.update_entry(existing_entry["page_id"], assessment)
                    updated += 1
                else:
                    # Create new entry
                    await notion.create_entry(db_id, assessment)
                    created += 1
            except Exception as e:
                error_msg = f"Failed to sync '{assessment.name}': {str(e)}"
                logger.error(error_msg)
                errors.append(error_msg)

        total_synced = created + updated
        logger.info(f"Sync complete: {created} created, {updated} updated, {len(errors)} errors")

        return SyncResponse(
            success=len(errors) == 0,
            synced=total_synced,
            created=created,
            updated=updated,
            errors=errors,
            message=f"Synced {total_synced} assessments ({created} new, {updated} updated)"
        )

    except Exception as e:
        logger.error(f"Sync error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


# ─── Run ───

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
