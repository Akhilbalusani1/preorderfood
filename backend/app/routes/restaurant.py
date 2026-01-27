"""
Restaurant routes.

Endpoints:
- GET /restaurants  -> List all restaurants (authenticated users)
- POST /restaurants -> Create restaurant (admin / restaurant role)
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database.session import get_db
from app.dependencies import get_current_user
from app.models.restaurant import Restaurant
from app.models.user import User, UserRole
from app.schemas.restaurant import (
    RestaurantListResponse,
    RestaurantCreate,
)

router = APIRouter(prefix="/restaurants", tags=["Restaurants"])


@router.get(
    "",
    response_model=List[RestaurantListResponse],
    summary="Get all restaurants",
)
def get_all_restaurants(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    restaurants = (
        db.query(Restaurant)
        .order_by(Restaurant.name.asc())
        .all()
    )
    return restaurants


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
)
def create_restaurant(
    data: RestaurantCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in [UserRole.ADMIN, UserRole.RESTAURANT]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not allowed to create restaurant",
        )

    restaurant = Restaurant(
        name=data.name,
        address=data.address,
        contact_number=data.phone,  # ✅ FIXED
        owner_id=current_user.id,
    )

    db.add(restaurant)
    db.commit()
    db.refresh(restaurant)

    return restaurant
