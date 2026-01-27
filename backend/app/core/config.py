"""
Application configuration
Loads environment variables and provides settings
"""
from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    """Application settings from environment variables"""
    
    # Database
    DATABASE_URL: str = "sqlite:///./restaurant_preorder.db"
    
    # JWT Authentication
    SECRET_KEY: str  # Must be set in .env
    ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    
    # Application
    PROJECT_NAME: str = "Restaurant Pre-ordering System"
    DEBUG: bool = True
    
    class Config:
        env_file = ".env"
        case_sensitive = True


@lru_cache()
def get_settings() -> Settings:
    """
    Returns cached settings instance
    Using lru_cache ensures we only load env vars once
    """
    return Settings()