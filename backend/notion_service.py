"""
EduTrack Pro — Notion Service
Handles Notion API operations: database creation, entry CRUD, deduplication
Includes retry logic with exponential backoff for rate limits
"""

import asyncio
import logging
from typing import List, Dict, Optional, Any
from datetime import datetime

import httpx

logger = logging.getLogger(__name__)

# ─── Constants ───

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"
DATABASE_NAME = "Assessments — Aurora Engineering College"

MAX_RETRIES = 5
INITIAL_RETRY_DELAY = 1.0  # seconds
BACKOFF_MULTIPLIER = 2.0
REQUEST_TIMEOUT = 30.0


class NotionService:
    """Handles all Notion API interactions with retry logic."""

    def __init__(self, api_key: str, parent_page_id: str):
        self.api_key = api_key
        self.parent_page_id = self._normalize_page_id(parent_page_id)
        self.database_id: Optional[str] = None
        self.headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Notion-Version": NOTION_VERSION
        }

    @staticmethod
    def _normalize_page_id(page_id: str) -> str:
        """Normalize page ID (remove dashes, extract from URL if needed)."""
        page_id = page_id.strip()

        # Extract from URL if full URL provided
        if "notion.so" in page_id or "notion.site" in page_id:
            parts = page_id.rstrip("/").split("-")
            page_id = parts[-1] if parts else page_id
            # Also check for ?v= or other query params
            page_id = page_id.split("?")[0]

        # Remove dashes for consistency
        page_id = page_id.replace("-", "")

        # Re-insert dashes in standard format (8-4-4-4-12)
        if len(page_id) == 32:
            return f"{page_id[:8]}-{page_id[8:12]}-{page_id[12:16]}-{page_id[16:20]}-{page_id[20:]}"

        return page_id

    # ─── Retry Logic ───

    async def _request(self, method: str, url: str, **kwargs) -> dict:
        """Make an API request with exponential backoff retry."""
        retry_delay = INITIAL_RETRY_DELAY

        for attempt in range(1, MAX_RETRIES + 1):
            try:
                async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
                    response = await client.request(
                        method, url, headers=self.headers, **kwargs
                    )

                    if response.status_code == 200 or response.status_code == 201:
                        return response.json()

                    if response.status_code == 429:
                        # Rate limited — get Retry-After header
                        retry_after = float(response.headers.get("Retry-After", retry_delay))
                        logger.warning(
                            f"Rate limited (attempt {attempt}/{MAX_RETRIES}). "
                            f"Retrying after {retry_after}s"
                        )
                        await asyncio.sleep(retry_after)
                        retry_delay *= BACKOFF_MULTIPLIER
                        continue

                    if response.status_code >= 500:
                        logger.warning(
                            f"Server error {response.status_code} (attempt {attempt}/{MAX_RETRIES})"
                        )
                        await asyncio.sleep(retry_delay)
                        retry_delay *= BACKOFF_MULTIPLIER
                        continue

                    # Client error — don't retry
                    error_body = response.text
                    logger.error(f"Notion API error {response.status_code}: {error_body}")
                    raise Exception(f"Notion API error {response.status_code}: {error_body}")

            except httpx.TimeoutException:
                logger.warning(f"Request timeout (attempt {attempt}/{MAX_RETRIES})")
                if attempt == MAX_RETRIES:
                    raise Exception("Notion API request timed out after all retries")
                await asyncio.sleep(retry_delay)
                retry_delay *= BACKOFF_MULTIPLIER

            except httpx.RequestError as e:
                logger.warning(f"Request error (attempt {attempt}/{MAX_RETRIES}): {e}")
                if attempt == MAX_RETRIES:
                    raise Exception(f"Notion API request failed: {e}")
                await asyncio.sleep(retry_delay)
                retry_delay *= BACKOFF_MULTIPLIER

        raise Exception("Max retries exceeded for Notion API request")

    # ─── Database Operations ───

    async def ensure_database(self) -> str:
        """Find or create the assessments database."""
        if self.database_id:
            return self.database_id

        # Search for existing database
        logger.info("Searching for existing assessment database...")
        existing = await self._find_database()

        if existing:
            self.database_id = existing
            logger.info(f"Found existing database: {existing}")
            return existing

        # Create new database
        logger.info("Creating new assessment database...")
        self.database_id = await self._create_database()
        logger.info(f"Created database: {self.database_id}")
        return self.database_id

    async def _find_database(self) -> Optional[str]:
        """Search for the assessment database under the parent page."""
        try:
            result = await self._request(
                "POST",
                f"{NOTION_API_BASE}/search",
                json={
                    "query": DATABASE_NAME,
                    "filter": {"property": "object", "value": "database"},
                    "page_size": 10
                }
            )

            for db in result.get("results", []):
                title_parts = db.get("title", [])
                title = "".join(t.get("plain_text", "") for t in title_parts)
                if title == DATABASE_NAME:
                    return db["id"]

            return None
        except Exception as e:
            logger.warning(f"Database search error: {e}")
            return None

    async def _create_database(self) -> str:
        """Create the assessment database with all properties."""
        result = await self._request(
            "POST",
            f"{NOTION_API_BASE}/databases",
            json={
                "parent": {"type": "page_id", "page_id": self.parent_page_id},
                "title": [{"type": "text", "text": {"content": DATABASE_NAME}}],
                "properties": {
                    "Name": {"title": {}},
                    "Subject": {"select": {}},
                    "Type": {
                        "select": {
                            "options": [
                                {"name": "QUIZ", "color": "purple"},
                                {"name": "ASSIGNMENT", "color": "blue"},
                                {"name": "LAB", "color": "green"},
                                {"name": "EXAM", "color": "red"},
                                {"name": "PROJECT", "color": "orange"},
                                {"name": "PRESENTATION", "color": "yellow"},
                                {"name": "MIDTERM", "color": "pink"},
                                {"name": "FINAL", "color": "red"},
                                {"name": "OTHER", "color": "gray"}
                            ]
                        }
                    },
                    "Status": {
                        "status": {}
                    },
                    "DueDate": {"date": {}},
                    "StartDate": {"date": {}},
                    "PortalLink": {"url": {}},
                    "ReminderSet": {"checkbox": {}},
                    "SyncedOn": {"date": {}},
                    "EduTrackID": {"rich_text": {}},
                    "SubmitStatus": {"rich_text": {}},
                    "PublishStatus": {"rich_text": {}}
                }
            }
        )

        return result["id"]

    # ─── Entry Operations ───

    async def get_existing_entries(self, database_id: str) -> List[Dict]:
        """Get all existing entries from the database for deduplication."""
        entries = []
        has_more = True
        start_cursor = None

        while has_more:
            query_payload: Dict[str, Any] = {"page_size": 100}
            if start_cursor:
                query_payload["start_cursor"] = start_cursor

            result = await self._request(
                "POST",
                f"{NOTION_API_BASE}/databases/{database_id}/query",
                json=query_payload
            )

            for page in result.get("results", []):
                edutrack_id = self._extract_rich_text(page, "EduTrackID")
                if edutrack_id:
                    entries.append({
                        "page_id": page["id"],
                        "edutrack_id": edutrack_id
                    })

            has_more = result.get("has_more", False)
            start_cursor = result.get("next_cursor")

        return entries

    async def create_entry(self, database_id: str, assessment) -> str:
        """Create a new page in the database for an assessment."""
        properties = self._build_properties(assessment)

        result = await self._request(
            "POST",
            f"{NOTION_API_BASE}/pages",
            json={
                "parent": {"database_id": database_id},
                "properties": properties
            }
        )

        logger.info(f"Created Notion entry: {assessment.name}")
        return result["id"]

    async def update_entry(self, page_id: str, assessment) -> None:
        """Update an existing page with new assessment data."""
        properties = self._build_properties(assessment)

        await self._request(
            "PATCH",
            f"{NOTION_API_BASE}/pages/{page_id}",
            json={"properties": properties}
        )

        logger.info(f"Updated Notion entry: {assessment.name}")

    # ─── Property Builders ───

    def _build_properties(self, assessment) -> dict:
        """Build Notion properties from an assessment object."""
        properties: Dict[str, Any] = {
            "Name": {
                "title": [{"text": {"content": assessment.name[:2000]}}]
            },
            "Subject": {
                "select": {"name": assessment.course or "Unknown"} if assessment.course else None
            },
            "Type": {
                "select": {"name": assessment.type or "OTHER"}
            },
            "EduTrackID": {
                "rich_text": [{"text": {"content": assessment.id}}]
            },
            "ReminderSet": {
                "checkbox": assessment.reminderSet
            },
            "SyncedOn": {
                "date": {"start": datetime.utcnow().isoformat()}
            }
        }

        # Optional fields
        if assessment.dueDate:
            try:
                due = datetime.fromisoformat(assessment.dueDate.replace("Z", "+00:00"))
                properties["DueDate"] = {
                    "date": {"start": due.isoformat()}
                }
            except (ValueError, AttributeError):
                pass

        if assessment.startDate:
            try:
                start = datetime.fromisoformat(assessment.startDate.replace("Z", "+00:00"))
                properties["StartDate"] = {
                    "date": {"start": start.isoformat()}
                }
            except (ValueError, AttributeError):
                pass

        if assessment.actionLink:
            properties["PortalLink"] = {"url": assessment.actionLink}

        if assessment.submitStatus:
            properties["SubmitStatus"] = {
                "rich_text": [{"text": {"content": assessment.submitStatus[:2000]}}]
            }

        if assessment.publishStatus:
            properties["PublishStatus"] = {
                "rich_text": [{"text": {"content": assessment.publishStatus[:2000]}}]
            }

        # Set status based on markedDone
        if assessment.markedDone:
            properties["Status"] = {"status": {"name": "Done"}}

        # Remove None values
        properties = {k: v for k, v in properties.items() if v is not None}

        return properties

    @staticmethod
    def _extract_rich_text(page: dict, property_name: str) -> Optional[str]:
        """Extract rich text content from a Notion page property."""
        try:
            prop = page.get("properties", {}).get(property_name, {})
            rich_text = prop.get("rich_text", [])
            if rich_text:
                return rich_text[0].get("text", {}).get("content", "")
            return None
        except (KeyError, IndexError):
            return None
