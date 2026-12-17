"""Run locally: python -m uvicorn main:app --reload."""
import json
from fastapi import FastAPI, Request, HTTPException
from fastapi.staticfiles import StaticFiles
from backend import collector, config

app = FastAPI(title="AmpliFruit first-party tracking", version="1.0")
MAX_BYTES = 64 * 1024

@app.post("/api/events", status_code=200)
async def collect(request: Request):
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(415, "application/json required")
    buf = bytearray()
    async for chunk in request.stream():
        if len(buf) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "event exceeds 64 KiB")
        buf.extend(chunk)
    try:
        event = json.loads(buf, parse_constant=lambda _: (_ for _ in ()).throw(ValueError("non-finite number")))
    except (ValueError, UnicodeError):
        raise HTTPException(400, "Invalid JSON")
    if not isinstance(event, dict):
        raise HTTPException(422, "Expected an event object")
    error = collector.validate(event)
    if error:
        raise HTTPException(422, error)
    try:
        return collector.collect(event)
    except collector.Conflict as e:
        raise HTTPException(409, str(e))

@app.get("/health")
@app.get("/api/health")
def health():
    return {"status": "ok", "schema_version": "1.0", "enabled_destinations": config.destinations()}

@app.get("/api/stats")
def stats():
    return collector.stats()

@app.get("/api/tracking-plan")
def plan():
    return json.loads((config.ROOT / "schemas/tracking-plan.json").read_text())

app.mount("/", StaticFiles(directory=config.ROOT / "frontend", html=True), name="shop")
