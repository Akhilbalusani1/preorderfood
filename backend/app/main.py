from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes import auth, restaurant, menu, order

app = FastAPI(
    title="Restaurant Pre-Order API",
    description="Read-only APIs for restaurants and menus",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(restaurant.router)
app.include_router(menu.router)
app.include_router(order.router)

@app.get("/")
def root():
    return {
        "message": "Restaurant Pre-Order API",
        "docs": "/docs",
        "status": "running"
    }

@app.get("/health")
def health_check():
    return {"status": "healthy"}
