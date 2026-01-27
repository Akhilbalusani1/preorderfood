"""
Menu routes for restaurant menu management.

Endpoints:
- GET  /restaurants/{restaurant_id}/menu   -> View menu items
- POST /restaurants/{restaurant_id}/menu   -> Add menu item (admin / owner)

All endpoints require authentication.
"""

from fastapi import APIRouter, Depends, HTTPException, status, Path
from sqlalchemy.orm import Session
from typing import List

from app.database.session import get_db
from app.dependencies import get_current_user
from app.models.menu_item import MenuItem
from app.models.restaurant import Restaurant
from app.models.user import User, UserRole
from app.schemas.menu_item import MenuItemCreate, MenuItemResponse


router = APIRouter(prefix="/restaurants", tags=["Menu"])


@router.get(
    "/{restaurant_id}/menu",
    response_model=List[MenuItemResponse],
    summary="Get restaurant menu"
)
def get_restaurant_menu(
    restaurant_id: int = Path(..., gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Validate restaurant exists
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not restaurant:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Restaurant with id {restaurant_id} not found"
        )

    # Fetch menu items
    return (
        db.query(MenuItem)
        .filter(MenuItem.restaurant_id == restaurant_id)
        .order_by(MenuItem.name.asc())
        .all()
    )


@router.post(
    "/{restaurant_id}/menu",
    response_model=MenuItemResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add menu item"
)
def add_menu_item(
    restaurant_id: int,
    data: MenuItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    # Authorization
    if current_user.role not in [UserRole.ADMIN, UserRole.RESTAURANT]:
        raise HTTPException(status_code=403, detail="Not allowed")

    if (
        current_user.role == UserRole.RESTAURANT
        and restaurant.owner_id != current_user.id
    ):
        raise HTTPException(status_code=403, detail="Not your restaurant")

    menu_item = MenuItem(
        name=data.name,
        price=data.price,
        restaurant_id=restaurant_id
    )

    db.add(menu_item)
    db.commit()
    db.refresh(menu_item)

    return menu_item
