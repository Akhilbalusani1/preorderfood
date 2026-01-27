"""
Security utilities for JWT token management.

MVP Authentication Strategy:
- This is a simplified auth system for rapid development
- Uses email + mobile as identity (no password yet)
- Perfect for internal testing or closed beta
- Production-ready features to add later:
  * Password hashing (bcrypt/argon2)
  * OTP verification for mobile
  * Refresh tokens
  * Token blacklisting
"""

from datetime import datetime, timedelta
from typing import Optional, Dict, Any
import os
from jose import JWTError, jwt
from fastapi import HTTPException, status
from dotenv import load_dotenv

load_dotenv()

# JWT Configuration
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    raise ValueError("SECRET_KEY must be set in .env file")

JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
ALGORITHM = "HS256"


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """
    Generate a JWT access token.
    
    Args:
        data: Payload data to encode (should include user_id, role)
        expires_delta: Optional custom expiration time
        
    Returns:
        Encoded JWT token string
        
    MVP Note:
        - Currently creates tokens with user_id and role
        - Later: add refresh tokens, token families, rotation logic
    """
    to_encode = data.copy()
    
    # Set expiration
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=JWT_EXPIRE_MINUTES)
    
    to_encode.update({"exp": expire})
    
    # Create token
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def verify_token(token: str) -> Dict[str, Any]:
    """
    Verify and decode a JWT token.
    
    Args:
        token: JWT token string
        
    Returns:
        Decoded token payload
        
    Raises:
        HTTPException: If token is invalid, expired, or malformed
        
    MVP Note:
        - Basic validation only
        - Later: add token blacklist check, revocation logic
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        
        # Verify required fields exist
        user_id: Optional[int] = payload.get("user_id")
        if user_id is None:
            raise credentials_exception
            
        return payload
        
    except JWTError as e:
        # Token expired, invalid signature, or malformed
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_token_payload(user_id: int, role: str) -> Dict[str, Any]:
    """
    Create standardized token payload.
    
    Args:
        user_id: User's database ID
        role: User's role (user/restaurant)
        
    Returns:
        Dictionary with token claims
        
    MVP Note:
        - Minimal claims for now
        - Later: add permissions, scopes, custom claims
    """
    return {
        "user_id": user_id,
        "role": role,
    }