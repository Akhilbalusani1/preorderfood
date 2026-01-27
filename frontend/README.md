# Restaurant Pre-Order Frontend

A clean, functional React frontend for the restaurant pre-order system. This MVP covers the complete user flow from login to payment.

## Tech Stack

- **React** 18.2.0 (Functional components)
- **React Router** 6.20.0 (Routing)
- **Axios** 1.6.2 (HTTP client)
- **Plain CSS** (No frameworks)
- **Context API** (State management)

## Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- Backend API running on `http://localhost:8000`

## Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure API URL:**
   - Open `src/api/apiClient.js`
   - Update `API_BASE_URL` if your backend runs on a different port

3. **Start the development server:**
   ```bash
   npm start
   ```

4. **Access the application:**
   - Open [http://localhost:3000](http://localhost:3000)

## Project Structure

```
frontend/
├── src/
│   ├── api/
│   │   └── apiClient.js          # Axios instance with JWT interceptors
│   ├── auth/
│   │   └── AuthContext.js        # Authentication context provider
│   ├── pages/
│   │   ├── Login.js              # Login page
│   │   ├── Register.js           # Registration page
│   │   ├── RestaurantList.js     # Browse restaurants
│   │   ├── Menu.js               # View menu & add to cart
│   │   ├── Cart.js               # Review cart & place order
│   │   └── OrderConfirmation.js  # Order confirmation & payment
│   ├── components/
│   │   └── ProtectedRoute.js     # Route protection component
│   ├── App.js                    # Main app with routing
│   └── index.js                  # React entry point
├── package.json
└── README.md
```

## User Flow

### 1. Authentication
- **Register:** Create account with name, email, mobile, password
- **Login:** Authenticate with email and mobile
- JWT token stored in localStorage

### 2. Browse Restaurants
- View list of available restaurants
- Click restaurant to view menu

### 3. Select Menu Items
- Browse menu items with prices
- Select quantity for each item
- Add items to cart
- Cart persists across pages

### 4. Review Cart
- View all selected items
- Modify quantities
- Remove items
- See total amount and advance amount (20%)
- Select arrival time (must be in future)

### 5. Place Order
- Submit order to backend
- Receive order confirmation
- View order details

### 6. Mock Payment
- Pay 20% advance amount
- Order status changes to "confirmed"
- View payment confirmation

## Features

### Authentication
- JWT-based authentication
- Token stored in localStorage
- Automatic token attachment to API requests
- 401 error handling with auto-redirect

### Cart Management
- Add items from menu
- Update quantities
- Remove items
- Prevents mixing items from different restaurants
- Cart persists in localStorage
- Clears after successful payment

### Order Processing
- Validates arrival time is in future
- Calculates total and advance amounts
- Creates order with pending status
- Mock payment updates order to confirmed

### Error Handling
- Clear error messages for API failures
- Form validation
- Prevents invalid operations
- No application crashes

## API Integration

All API calls are made through `apiClient.js`:

### Endpoints Used
- `POST /auth/register` - User registration
- `POST /auth/login` - User login
- `GET /restaurants` - Fetch all restaurants
- `GET /restaurants/:id/menu` - Fetch menu for restaurant
- `POST /orders` - Create new order
- `POST /orders/:id/pay` - Mock payment

### Request Headers
```javascript
{
  'Content-Type': 'application/json',
  'Authorization': 'Bearer <jwt_token>'  // Auto-attached if logged in
}
```

## State Management

### AuthContext
- Manages user authentication state
- Stores JWT token and user info
- Provides login/logout functions
- Used by ProtectedRoute component

### CartContext
- Manages shopping cart state
- Persists cart in localStorage
- Provides add/remove/update functions
- Validates restaurant consistency

## Protected Routes

All pages except Login and Register require authentication:
- `/restaurants` - Restaurant list
- `/menu/:restaurantId` - Menu page
- `/cart` - Cart page
- `/order-confirmation` - Order confirmation

Unauthenticated users are redirected to `/login`.

## Testing the Application

### Complete Flow Test

1. **Register a new user:**
   - Go to `/register`
   - Fill in all fields
   - Submit registration

2. **Login:**
   - Use registered credentials
   - Verify redirect to restaurants

3. **Select restaurant:**
   - Click on any restaurant
   - Verify navigation to menu

4. **Add items to cart:**
   - Select quantities
   - Add multiple items
   - Click "Go to Cart"

5. **Review cart:**
   - Verify items and amounts
   - Modify quantities if needed
   - Select future arrival time
   - Place order

6. **Make payment:**
   - View order details
   - Click "Pay Advance"
   - Verify payment success
   - Check order status is "confirmed"

### Error Scenarios to Test

- Login with wrong credentials
- Try to access protected routes without login
- Add items from different restaurants
- Try to select past arrival time
- Try to pay for already paid order

## Configuration

### Backend URL
Update in `src/api/apiClient.js`:
```javascript
const API_BASE_URL = 'http://localhost:8000';
```

### Date/Time Format
Arrival time uses browser's datetime-local input with minimum set to current time + 30 minutes.

## Production Deployment

1. **Build the application:**
   ```bash
   npm run build
   ```

2. **Serve the build folder:**
   ```bash
   npm install -g serve
   serve -s build
   ```

3. **Update API URL:**
   - Change `API_BASE_URL` to production backend URL
   - Rebuild the application

## Troubleshooting

### CORS Errors
- Ensure backend has CORS enabled
- Check backend accepts requests from frontend origin

### 401 Errors
- Clear localStorage: `localStorage.clear()`
- Register and login again
- Check token expiration on backend

### Cart Not Persisting
- Check browser localStorage is enabled
- Clear localStorage and try again

### Payment Not Working
- Verify backend `/orders/:id/pay` endpoint is working
- Check order is not already paid
- Ensure order belongs to logged-in user

## Future Enhancements (Not Implemented)

- Real payment gateway integration
- Order history page
- Restaurant dashboard for restaurant users
- Admin panel
- Order status updates
- Order cancellation
- Search and filtering
- Responsive mobile design improvements
- Image uploads for menu items

## Notes

- This is an MVP implementation focused on core functionality
- No animations or fancy UI effects
- Plain CSS only (no frameworks)
- Mock payment (no real transactions)
- Cart limited to single restaurant per order
- All routes except login/register are protected

## Support

For issues or questions:
1. Check backend is running on correct port
2. Verify API endpoints match backend implementation
3. Clear browser cache and localStorage
4. Check browser console for errors