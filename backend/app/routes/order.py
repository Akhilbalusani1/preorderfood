from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from datetime import datetime, timezone
from collections import defaultdict

from app.database.session import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.restaurant import Restaurant
from app.models.menu_item import MenuItem
from app.models.order import Order
from app.models.order_item import OrderItem
from app.schemas.order import (
    OrderCreate,
    OrderResponse,
    UserOrderResponse,
    RestaurantOrderResponse,
    RestaurantOrderItemDetail,
    PaymentResponse
)

router = APIRouter(prefix="/orders", tags=["Orders"])


# -------------------------
# Helpers
# -------------------------

def require_user(user: User):
    if user.role != "user":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only users can place orders"
        )


def require_restaurant(user: User):
    if user.role != "restaurant":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only restaurant users allowed"
        )


# -------------------------
# Create Order
# -------------------------

@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    data: OrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_user(current_user)

    restaurant = db.query(Restaurant).filter(
        Restaurant.id == data.restaurant_id
    ).first()

    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    # timezone-safe comparison
    if data.arrival_time <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=400,
            detail="Arrival time must be in the future"
        )

    total_amount = 0.0
    menu_cache = {}

    # validate menu items + compute total
    for item in data.items:
        menu_item = db.query(MenuItem).filter(
            MenuItem.id == item.menu_item_id,
            MenuItem.restaurant_id == data.restaurant_id
        ).first()

        if not menu_item:
            raise HTTPException(
                status_code=404,
                detail=f"Menu item {item.menu_item_id} not found"
            )

        menu_cache[item.menu_item_id] = menu_item
        total_amount += menu_item.price * item.quantity

    advance_amount = round(total_amount * 0.30, 2)

    order = Order(
        user_id=current_user.id,
        restaurant_id=data.restaurant_id,
        total_amount=round(total_amount, 2),
        advance_amount=advance_amount,
        arrival_time=data.arrival_time,
        status="pending",
        advance_paid=False
    )

    db.add(order)
    db.flush()  # get order.id safely

    # 🔴 CRITICAL FIX: merge duplicate menu items
    item_quantities = defaultdict(int)
    for item in data.items:
        item_quantities[item.menu_item_id] += item.quantity

    for menu_item_id, quantity in item_quantities.items():
        db.add(
            OrderItem(
                order_id=order.id,
                menu_item_id=menu_item_id,
                quantity=quantity,
                price_per_item=menu_cache[item.menu_item_id].price

            )
        )

    db.commit()
    db.refresh(order)

    return OrderResponse(
        order_id=order.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        total_amount=order.total_amount,
        advance_amount=order.advance_amount,
        arrival_time=order.arrival_time,
        status=order.status,
        advance_paid=order.advance_paid,
        created_at=order.created_at
    )


# -------------------------
# Pay Advance (Mock)
# -------------------------

@router.post("/{order_id}/pay", response_model=PaymentResponse)
def pay_advance(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_user(current_user)

    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not your order")

    if order.advance_paid:
        raise HTTPException(status_code=400, detail="Payment already completed")

    order.advance_paid = True
    order.status = "confirmed"

    db.commit()
    db.refresh(order)

    return PaymentResponse(
        order_id=order.id,
        total_amount=order.total_amount,
        advance_amount=order.advance_amount,
        payment_status="success",
        order_status=order.status,
        message="Advance payment successful"
    )


# -------------------------
# User Orders
# -------------------------

@router.get("/my", response_model=List[UserOrderResponse])
def get_my_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_user(current_user)

    orders = db.query(Order).filter(
        Order.user_id == current_user.id
    ).order_by(Order.created_at.desc()).all()

    response = []

    for order in orders:
        restaurant = db.query(Restaurant).filter(
            Restaurant.id == order.restaurant_id
        ).first()

        response.append(
            UserOrderResponse(
                order_id=order.id,
                restaurant_name=restaurant.name if restaurant else "Unknown",
                total_amount=order.total_amount,
                advance_amount=order.advance_amount,
                arrival_time=order.arrival_time,
                status=order.status,
                advance_paid=order.advance_paid,
                created_at=order.created_at
            )
        )

    return response


# -------------------------
# Restaurant Orders
# -------------------------

@router.get("/restaurant", response_model=List[RestaurantOrderResponse])
def get_restaurant_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_restaurant(current_user)

    restaurant = db.query(Restaurant).filter(
        Restaurant.owner_id == current_user.id
    ).first()

    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    orders = db.query(Order).filter(
        Order.restaurant_id == restaurant.id
    ).order_by(Order.arrival_time.asc()).all()

    response = []

    for order in orders:
        user = db.query(User).filter(User.id == order.user_id).first()

        order_items = db.query(OrderItem).filter(
            OrderItem.order_id == order.id
        ).all()

        items = []
        for oi in order_items:
            menu_item = db.query(MenuItem).filter(
                MenuItem.id == oi.menu_item_id
            ).first()

            items.append(
                RestaurantOrderItemDetail(
                    name=menu_item.name if menu_item else "Unknown",
                    quantity=oi.quantity
                )
            )

        response.append(
            RestaurantOrderResponse(
                order_id=order.id,
                user_name=user.name if user else "Unknown",
                user_mobile=user.mobile if user else "N/A",
                items=items,
                total_amount=order.total_amount,
                advance_amount=order.advance_amount,
                arrival_time=order.arrival_time,
                status=order.status,
                advance_paid=order.advance_paid,
                created_at=order.created_at
            )
        )

    return response
