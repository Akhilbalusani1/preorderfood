from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional
from datetime import datetime
from app.models.user import UserRole


class UserBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    mobile: str = Field(..., min_length=10, max_length=15)


class UserCreate(UserBase):
    # SAFE DEFAULT + VALID ENUM
    role: Optional[UserRole] = UserRole.USER

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "name": "John Doe",
                "email": "john@example.com",
                "mobile": "+919876543210",
                "role": "user"
            }
        }
    )


UserRegisterRequest = UserCreate


class UserRegisterResponse(BaseModel):
    message: str
    user_id: int
    email: EmailStr


class UserLogin(BaseModel):
    email: EmailStr
    mobile: str = Field(..., min_length=10, max_length=15)


UserLoginRequest = UserLogin


class UserResponse(UserBase):
    id: int
    role: UserRole
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class UserProfileResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    mobile: str
    role: UserRole
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
