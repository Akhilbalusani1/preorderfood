"""
Database engine and session configuration
Handles SQLAlchemy engine creation and session management
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import os
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Get database URL from environment or use SQLite default
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./restaurant_preorder.db")

# Engine configuration
# For SQLite: use StaticPool and disable same-thread check for FastAPI async compatibility
if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},  # Required for SQLite with FastAPI
        poolclass=StaticPool,  # Use static pool for SQLite
        echo=False  # Set to True for SQL query logging during development
    )
else:
    # For production databases (PostgreSQL, MySQL, etc.)
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,  # Verify connections before using them
        pool_size=10,  # Connection pool size
        max_overflow=20,  # Max connections beyond pool_size
        echo=False
    )

# Session factory
# autocommit=False: Transactions must be explicitly committed
# autoflush=False: Don't automatically flush changes before queries
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)