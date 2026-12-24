import logging
from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from src.controllers.auth import router as auth_router
from src.controllers.orders import router as orders_router
from src.controllers.products import router as products_router

logger = logging.getLogger(__name__)

app = FastAPI(
    title="Shoe Store API",
    description="API системы учёта и продажи обуви",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(products_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(orders_router, prefix="/api")

images_dir = Path(__file__).resolve().parent / "images"
images_dir.mkdir(exist_ok=True)
app.mount("/api/images", StaticFiles(directory=str(images_dir)), name="images")


@app.get("/api/health")
async def health_check():
    return {"message": "Сервис работает"}


def main():
    logger.info("Started")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)


if __name__ == "__main__":
    main()
