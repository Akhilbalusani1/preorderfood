from pydantic import BaseModel, field_validator
from typing import List
from datetime import datetime, timezone


# ---------- REQUEST SCHEMAS ----------

class OrderItemCreate(BaseModel):
    menu_item_id: int
    quantity: int


class OrderCreate(BaseModel):
    restaurant_id: int
    arrival_time: datetime
    items: List[OrderItemCreate]

    @field_validator("arrival_time")
    @classmethod
    def validate_arrival_time(cls, v: datetime):
        if v.tzinfo is None:
            raise ValueError("arrival_time must include timezone")

        if v <= datetime.now(timezone.utc):
            raise ValueError("Arrival time must be in the future")

        return v


# ---------- RESPONSE SCHEMAS ----------

class OrderItemResponse(BaseModel):
    menu_item_id: int
    menu_item_name: str
    quantity: int
    price_per_item: float
    subtotal: float

    class Config:
        from_attributes = True


class OrderResponse(BaseModel):
    order_id: int
    restaurant_id: int
    restaurant_name: str
    total_amount: float
    advance_amount: float
    arrival_time: datetime
    status: str
    advance_paid: bool
    created_at: datetime

    class Config:
        from_attributes = True


class UserOrderResponse(BaseModel):
    order_id: int
    restaurant_name: str
    total_amount: float
    advance_amount: float
    arrival_time: datetime
    status: str
    advance_paid: bool
    created_at: datetime

    class Config:
        from_attributes = True


class RestaurantOrderItemDetail(BaseModel):
    name: str
    quantity: int


class RestaurantOrderResponse(BaseModel):
    order_id: int
    user_name: str
    user_mobile: str
    items: List[RestaurantOrderItemDetail]
    total_amount: float
    advance_amount: float
    arrival_time: datetime
    status: str
    advance_paid: bool
    created_at: datetime

    class Config:
        from_attributes = True


class RestaurantDashboardOrderItem(BaseModel):
    menu_item_name: str
    quantity: int


class RestaurantDashboardOrder(BaseModel):
    order_id: int
    user_name: str
    user_mobile: str
    arrival_time: datetime
    status: str
    items: List[RestaurantDashboardOrderItem]

    class Config:
        from_attributes = True


class RestaurantOrderDetail(BaseModel):
    order_id: int
    user_name: str
    user_mobile: str
    total_amount: float
    advance_amount: float
    advance_paid: bool
    arrival_time: datetime
    status: str
    created_at: datetime
    items: List[RestaurantDashboardOrderItem]

    class Config:
        from_attributes = True


class PaymentResponse(BaseModel):
    order_id: int
    total_amount: float
    advance_amount: float
    payment_status: str
    order_status: str
    message: str

    class Config:
        from_attributes = True
