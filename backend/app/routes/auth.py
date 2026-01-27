from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.database.session import get_db
from app.models.user import User, UserRole
from app.schemas.user import (
    UserCreate,
    UserLogin,
    UserResponse,
    TokenResponse,
    UserRegisterResponse,
    UserProfileResponse
)
from app.core.security import create_access_token, get_token_payload
from app.dependencies import get_current_user


router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=UserRegisterResponse, status_code=201)
def register(user_data: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == user_data.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    if db.query(User).filter(User.mobile == user_data.mobile).first():
        raise HTTPException(status_code=400, detail="Mobile number already registered")

    try:
        new_user = User(
            name=user_data.name,
            email=user_data.email,
            mobile=user_data.mobile,
            role=user_data.role or UserRole.USER
        )

        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        return UserRegisterResponse(
            message="User registered successfully",
            user_id=new_user.id,
            email=new_user.email
        )

    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="User already exists")

    except Exception as e:
        db.rollback()
        # IMPORTANT: expose real error during development
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/login", response_model=TokenResponse)
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == credentials.email).first()

    if not user or user.mobile != credentials.mobile:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    payload = get_token_payload(user_id=user.id, role=user.role.value)
    token = create_access_token(data=payload)

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user)
    )


@router.get("/me", response_model=UserProfileResponse)
def get_profile(current_user: User = Depends(get_current_user)):
    return UserProfileResponse.model_validate(current_user)
