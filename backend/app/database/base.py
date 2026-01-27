"""
SQLAlchemy declarative base
Central registry for all ORM models
"""
from sqlalchemy.ext.declarative import declarative_base

# Create declarative base class
# All models inherit from this base
Base = declarative_base()

# Import all models here to register them with Base.metadata
# This ensures tables are created when Base.metadata.create_all() is called
# Import order doesn't matter - SQLAlchemy handles dependencies via foreign keys

# Note: Models are imported in main.py to avoid circular imports
# Base is defined here and models import it
# main.py imports both Base and models to create tables