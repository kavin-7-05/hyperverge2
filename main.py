from query_engine import ask_question
from extractor import extract_contract_data
from utils import extract_text_from_pdf
from fastapi import FastAPI, UploadFile, File, Request, HTTPException
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
import shutil
import os
import logging
import traceback
from datetime import datetime

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("hyperverge")

app = FastAPI()

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure directories exist
UPLOAD_FOLDER = "uploads"
STATIC_FOLDER = "static"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(STATIC_FOLDER, exist_ok=True)

# Mount static files
app.mount("/static", StaticFiles(directory=STATIC_FOLDER), name="static")

# Multi-document store: { contract_id: { text, data, filename, uploaded_at } }
CONTRACT_STORE: dict = {}
ACTIVE_CONTRACT_ID: str | None = None


# 🏠 Root Page
@app.get("/", response_class=HTMLResponse)
async def read_root():
    logger.info(">>> GET / - Serving root index page")
    index_path = os.path.join(STATIC_FOLDER, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return HTMLResponse("<h1>Error: static/index.html not found.</h1>", status_code=404)


# 📋 List all uploaded contracts
@app.get("/contracts/")
async def list_contracts(q: str | None = None):
    contracts = []
    q_lower = q.lower() if q else None

    for cid, c in CONTRACT_STORE.items():
        if q_lower:
            # Check filename, text, and extracted data
            if (q_lower not in c["filename"].lower() and 
                q_lower not in c["text"].lower() and 
                q_lower not in str(c["data"]).lower()):
                continue

        contracts.append({
            "id": cid,
            "filename": c["filename"],
            "contract_type": c["data"].get("contract_type", "Unknown"),
            "uploaded_at": c["uploaded_at"],
            "is_active": cid == ACTIVE_CONTRACT_ID,
        })
    # Most recent first
    contracts.sort(key=lambda x: x["uploaded_at"], reverse=True)
    return {"contracts": contracts, "active_id": ACTIVE_CONTRACT_ID}


# 🔀 Switch active contract
@app.post("/contracts/{contract_id}/select")
async def select_contract(contract_id: str):
    global ACTIVE_CONTRACT_ID
    if contract_id == "all":
        ACTIVE_CONTRACT_ID = "all"
        logger.info(">>> Active contract switched to: ALL")
        return {
            "active_id": "all",
            "structured_data": None
        }
    
    if contract_id not in CONTRACT_STORE:
        raise HTTPException(status_code=404, detail="Contract not found.")
    ACTIVE_CONTRACT_ID = contract_id
    logger.info(f">>> Active contract switched to: {contract_id}")
    return {
        "active_id": ACTIVE_CONTRACT_ID,
        "structured_data": CONTRACT_STORE[contract_id]["data"]
    }


# 🗑️ Delete a contract
@app.delete("/contracts/{contract_id}")
async def delete_contract(contract_id: str):
    global ACTIVE_CONTRACT_ID
    if contract_id not in CONTRACT_STORE:
        raise HTTPException(status_code=404, detail="Contract not found.")
    filename = CONTRACT_STORE[contract_id]["filename"]
    file_path = os.path.join(UPLOAD_FOLDER, filename)
    if os.path.exists(file_path):
        os.remove(file_path)
    del CONTRACT_STORE[contract_id]
    if ACTIVE_CONTRACT_ID == contract_id:
        ACTIVE_CONTRACT_ID = next(iter(CONTRACT_STORE), None)
    structured_data = None
    if ACTIVE_CONTRACT_ID and ACTIVE_CONTRACT_ID != "all" and ACTIVE_CONTRACT_ID in CONTRACT_STORE:
        structured_data = CONTRACT_STORE[ACTIVE_CONTRACT_ID]["data"]

    return {
        "deleted_id": contract_id,
        "active_id": ACTIVE_CONTRACT_ID,
        "structured_data": structured_data
    }


# 🚀 Upload & Extract
@app.post("/upload/")
async def upload_contract(file: UploadFile = File(...)):
    global ACTIVE_CONTRACT_ID
    logger.info(f">>> POST /upload/ - File: {file.filename}")

    file_path = os.path.join(UPLOAD_FOLDER, file.filename)

    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        logger.info("Extracting text from PDF...")
        text = extract_text_from_pdf(file_path)
        if not text.strip():
            raise HTTPException(status_code=400, detail="PDF is empty or could not be read.")

        logger.info("Starting LLM extraction...")
        data = extract_contract_data(text)

        # Use filename (without ext) as contract ID, deduplicate
        contract_id = os.path.splitext(file.filename)[0]
        base_id = contract_id
        counter = 1
        while contract_id in CONTRACT_STORE:
            contract_id = f"{base_id}_{counter}"
            counter += 1

        CONTRACT_STORE[contract_id] = {
            "filename": file.filename,
            "text": text,
            "data": data,
            "uploaded_at": datetime.utcnow().isoformat(),
        }
        ACTIVE_CONTRACT_ID = contract_id

        logger.info(f"Document '{contract_id}' processed successfully. Total: {len(CONTRACT_STORE)}")
        return {
            "message": "Contract processed successfully",
            "contract_id": contract_id,
            "structured_data": data,
        }
    except Exception as e:
        error_trace = traceback.format_exc()
        logger.error(f"!!! Exception during /upload/:\n{error_trace}")
        raise HTTPException(status_code=500, detail=str(e))


# 🔍 Ask Question (against active or specified contract)
@app.post("/query/")
async def query_contract(request: Request):
    try:
        body = await request.json()
        question = body.get("question")
        contract_id = body.get("contract_id") or ACTIVE_CONTRACT_ID
        logger.info(f">>> POST /query/ - contract_id={contract_id} question={question}")

        if not contract_id and not CONTRACT_STORE:
            return JSONResponse({"error": "No contract selected. Please upload or select a document first."}, status_code=400)

        if contract_id == "all" or not contract_id:
            contracts_to_query = list(CONTRACT_STORE.values())
            if not contracts_to_query:
                 return JSONResponse({"error": "No documents available to query."}, status_code=400)
        else:
            if contract_id not in CONTRACT_STORE:
                return JSONResponse({"error": "Selected contract not found."}, status_code=404)
            contracts_to_query = [CONTRACT_STORE[contract_id]]

        answer = ask_question(question, contracts_to_query)

        logger.info("Query answered successfully")
        return {"question": question, "response": answer, "contract_id": contract_id}
    except Exception as e:
        logger.error(f"!!! Exception during /query/: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
