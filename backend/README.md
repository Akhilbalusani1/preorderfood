# Restaurant Pre-ordering System - Backend

A production-ready FastAPI backend skeleton for an MVP restaurant pre-ordering system.

## Features

- 🔐 JWT-based authentication
- 🍽️ Restaurant management
- 📋 Menu item management
- 🛒 Order creation and tracking
- 📊 SQLAlchemy ORM with SQLite
- 📝 Comprehensive API documentation (Swagger UI)

## Tech Stack

- **Language:** Python 3.10+
- **Framework:** FastAPI
- **ORM:** SQLAlchemy
- **Database:** SQLite (development)
- **Authentication:** JWT tokens
- **Validation:** Pydantic

## Project Structure

```
backend/
├── app/
│   ├── main.py                 # Application entry point
│   ├── core/
│   │   ├── config.py           # Configuration management
│   │   ├── security.py         # JWT utilities
│   ├── database/
│   │   ├── database.py         # Database engine
│   │   ├── base.py             # SQLAlchemy base
│   │   ├── session.py          # Session dependency
│   ├── models/                 # SQLAlchemy models
│   │   ├── user.py
│   │   ├── restaurant.py
│   │   ├── menu_item.py
│   │   ├── order.py
│   │   ├── order_item.py
│   ├── schemas/                # Pydantic schemas
│   │   ├── user.py
│   │   ├── restaurant.py
│   │   ├── menu_item.py
│   │   ├── order.py
│   │   ├── order_item.py
│   ├── routes/                 # API endpoints
│   │   ├── auth.py
│   │   ├── restaurant.py
│   │   ├── menu.py
│   │   ├── order.py
│   ├── dependencies.py         # Reusable dependencies
├── .env.example                # Environment variables template
├── requirements.txt            # Python dependencies
└── README.md                   # This file
```

## Setup Instructions

### 1. Clone and Navigate

```bash
cd backend
```

### 2. Create Virtual Environment

```bash
python -m venv venv

# Activate on Windows
venv\Scripts\activate

# Activate on macOS/Linux
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment

```bash
# Copy example env file
cp .env.example .env

# Edit .env and set your SECRET_KEY
# Generate a secure key using: openssl rand -hex 32
```

### 5. Run the Application

```bash
uvicorn app.main:app --reload
```

The application will start at `http://localhost:8000`

## API Documentation

Once running, access:

- **Swagger UI:** http://localhost:8000/docs
- **ReDoc:** http://localhost:8000/redoc
- **Health Check:** http://localhost:8000/health

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user

### Restaurants

- `GET /api/restaurants/` - Get all restaurants
- `POST /api/restaurants/` - Create restaurant (restaurant role only)
- `GET /api/restaurants/{id}` - Get restaurant by ID

### Menu

- `GET /api/menu/restaurant/{restaurant_id}` - Get menu for restaurant
- `POST /api/menu/` - Create menu item (restaurant owner only)
- `GET /api/menu/{id}` - Get menu item by ID

### Orders

- `POST /api/orders/` - Create new order
- `GET /api/orders/my-orders` - Get current user's orders
- `GET /api/orders/restaurant/{restaurant_id}` - Get restaurant orders (owner only)
- `GET /api/orders/{id}` - Get order by ID

## Database Models

### User
- Supports two roles: `user` and `restaurant`
- Contains name, email, mobile
- TODO: Add password hashing

### Restaurant
- Owned by user with `restaurant` role
- Contains name and contact number

### MenuItem
- Belongs to a restaurant
- Contains name and price

### Order
- Created by user for a restaurant
- Contains total amount, advance payment status, arrival time
- Tracks order status

### OrderItem
- Line items in an order
- Links order to menu items with quantity

## Authentication Flow

1. Register or login to get JWT token
2. Include token in Authorization header: `Bearer <token>`
3. Token expires after 24 hours (configurable)

## Development Notes

### MVP Limitations

- No password hashing (uses email + mobile for login)
- No payment gateway integration
- No email/SMS notifications
- No advanced validation
- SQLite database (not production-ready)

### TODO for Production

1. **Security:**
   - Add password hashing (passlib + bcrypt)
   - Add rate limiting
   - Implement refresh tokens
   - Add CORS restrictions

2. **Database:**
   - Migrate to PostgreSQL/MySQL
   - Add Alembic for migrations
   - Add database indexes

3. **Features:**
   - Payment gateway integration
   - Email/SMS notifications
   - Image upload for restaurants/menu items
   - Order status webhooks
   - Admin panel

4. **Infrastructure:**
   - Add logging
   - Add monitoring
   - Add tests (pytest)
   - Add CI/CD pipeline
   - Docker containerization

## Testing the API

### Register a User

```bash
curl -X POST "http://localhost:8000/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "email": "john@example.com",
    "mobile": "1234567890",
    "role": "user"
  }'
```

### Login

```bash
curl -X POST "http://localhost:8000/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "mobile": "1234567890"
  }'
```

### Access Protected Endpoint

```bash
curl -X GET "http://localhost:8000/api/orders/my-orders" \
  -H "Authorization: Bearer <your-token-here>"
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| DATABASE_URL | Database connection string | sqlite:///./restaurant_preorder.db |
| SECRET_KEY | JWT secret key | Required |
| ALGORITHM | JWT algorithm | HS256 |
| JWT_EXPIRE_MINUTES | Token expiration time | 1440 (24 hours) |
| DEBUG | Debug mode | True |

## Contributing

This is an MVP skeleton. Feel free to extend with:

- Additional validation
- More comprehensive error handling
- Advanced filtering and pagination
- Caching layer
- Background tasks
- File uploads

## License

This project is provided as-is for educational and development purposes.