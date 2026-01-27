"""
Database session dependency for FastAPI
Provides database sessions to route handlers with proper lifecycle management
"""
from typing import Generator
from sqlalchemy.orm import Session

from app.database.database import SessionLocal


def get_db() -> Generator[Session, None, None]:
    """
    FastAPI dependency that provides a database session
    
    Yields:
        Session: SQLAlchemy database session
        
    Usage in routes:
        @app.get("/users")
        def get_users(db: Session = Depends(get_db)):
            return db.query(User).all()
    
    Session lifecycle:
        1. Creates new session from SessionLocal
        2. Yields session to route handler
        3. Automatically closes session after request completes
        4. Closes even if exception occurs (finally block)
    
    This ensures:
        - No connection leaks
        - Proper transaction handling
        - Thread-safe session management
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        # Always close the session, even if an exception occurred
        db.close()